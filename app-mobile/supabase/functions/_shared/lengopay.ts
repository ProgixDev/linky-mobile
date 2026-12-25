// Lengopay v1 Payments HTTP client — rewritten 2026-07-07 against the REAL
// production API (verified live with the merchant licence; see
// lengopay-types.ts header for the probe results). The pre-rewrite client was
// built on assumed shapes and had 4 wire bugs: Bearer instead of Basic auth,
// wrong base URL, snake_case field guesses, GET status instead of POST.
//
// Flow: init creates a hosted payment page (payment_url) where the buyer
// picks Orange Money / MTN MoMo and approves; cron-poll-intents polls
// transaction/status until SUCCESS/FAILED, the 15-min TTL sweep cancels
// abandoned links.
//
// v2 added 2026-09-05 (initPaymentV2/getPaymentStatusV2, below): in-app
// Orange Money / MTN, no hosted page — the buyer's number is sent directly
// and Linky's own screens poll for the outcome instead of a WebView. v1
// stays as-is for now (nothing still calls it after this change, but it's
// not deleted — Card/Kulu/Soutra Money would extend the v2 client, not
// resurrect v1).
//
// Env:
//   LINKY_LENGOPAY_BASE_URL     — default https://portal.lengopay.com
//                                 (point at the mock fn base only for tests)
//   LINKY_LENGOPAY_LICENSE_KEY  — raw licence, sent as `Authorization: Basic {key}`
//   LINKY_LENGOPAY_WEBSITE_ID   — merchant site id ('websiteid' on the wire)
//
// ── API v3 (Lengopay désactive v1 et v2 fin janvier 2027) ──────────────────
//   LINKY_LENGOPAY_API_VERSION    — '3' bascule TOUS les appels authentifiés
//                                   vers v3 ; absent = v1/v2 comme avant.
//   LINKY_LENGOPAY_V3_KEY         — clé v3, envoyée en `Authorization: Bearer`.
//                                   Sans elle, on reste en v1/v2 même si la
//                                   version vaut '3' (jamais de bascule à vide).
//   LINKY_LENGOPAY_WEBHOOK_SECRET — secret des rappels signés (voir
//                                   verifyLengopaySignature, plus bas).
// Doc v3 relevée dans le tableau de bord le 2026-12-23 : les CORPS de requête
// sont identiques à v1/v2 (websiteid compris) ; seuls l'en-tête et les chemins
// changent. Un seul point de traduction, apiUrl() : chaque appel garde son
// chemin historique, traduit ici quand v3 est actif — la bascule et le retour
// arrière se font sans redéploiement, par les deux secrets ci-dessus.

import {
  normalizeLengopayStatus,
  type LengopayCurrency,
  type LengopayInitRequest,
  type LengopayInitResponse,
  type LengopayNextStep,
  type LengopayStatusResponse,
  type LengopayV2InitRequest,
  type LengopayV2InitResponse,
  type LengopayV2TypeAccount,
  type PaycardContext,
} from '@shared/lengopay-types.ts';

// B (resilience): hard-cap rail HTTP calls. Status should be sub-second; if
// it hangs beyond TIMEOUT_MS we fail fast and classify as RAIL_TRANSIENT.
const TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  // Un appel qui part par le relais porte son secret — et SEULEMENT celui-là :
  // le secret ne doit jamais atteindre Lengopay directement.
  const relay = relayBase();
  const headers = relay && url.startsWith(relay)
    ? { ...(init.headers as Record<string, string> | undefined), 'X-Linky-Relay-Secret': relaySecret() }
    : init.headers;
  try {
    return await fetch(url, { ...init, headers, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ── LE RELAIS À IP FIXE (2026-12-23) ────────────────────────────────────────
// En v3, Lengopay REFUSE tout versement qui ne vient pas d'une IP déclarée
// dans son tableau de bord (403 « Payouts require an IP whitelist »), et une
// fois une IP déclarée, SEULES ces adresses peuvent utiliser la clé. Les
// fonctions Supabase n'ont pas d'IP de sortie fixe : TOUS les appels à clé
// passent donc par un petit serveur à IP fixe (infra/lengopay-relay), dont
// l'IP est déclarée chez Lengopay. Les pages internes de leur portail (sans
// clé) restent en direct. Sans LINKY_LENGOPAY_RELAY_URL, rien ne change.
function relayBase(): string {
  return (Deno.env.get('LINKY_LENGOPAY_RELAY_URL') ?? '').replace(/\/+$/, '');
}

function relaySecret(): string {
  return Deno.env.get('LINKY_LENGOPAY_RELAY_SECRET') ?? '';
}

/** Le relais répond-il (GET /health, sans secret ni clé) ? `null` quand aucun
 *  relais n'est configuré. Sert à la veille (cron-relay-watch) pour distinguer
 *  « serveur à terre » de « Lengopay refuse la clé ou l'IP ». */
export async function relayHealth(): Promise<{ ok: boolean; reason?: string } | null> {
  const relay = relayBase();
  if (!relay) return null;
  try {
    const res = await fetchWithTimeout(`${relay}/health`, { method: 'GET' });
    await res.body?.cancel().catch(() => {});
    return res.ok ? { ok: true } : { ok: false, reason: `HTTP_${res.status}` };
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' };
  }
}

function baseUrl(): string {
  return Deno.env.get('LINKY_LENGOPAY_BASE_URL') || 'https://portal.lengopay.com';
}

function websiteId(): string {
  return Deno.env.get('LINKY_LENGOPAY_WEBSITE_ID') ?? '';
}

function v3Key(): string {
  return Deno.env.get('LINKY_LENGOPAY_V3_KEY') ?? '';
}

/** Vrai quand les appels partent en v3 : version '3' ET clé v3 posée. */
export function lengopayUsesV3(): boolean {
  return Deno.env.get('LINKY_LENGOPAY_API_VERSION') === '3' && !!v3Key();
}

/** Chemin historique → chemin v3 (tableau « Endpoint v3 / Remplace » de leur doc). */
const V3_PATHS: Record<string, string> = {
  '/api/v1/payments': '/api/v3/checkout',
  '/api/v1/transaction/status': '/api/v3/checkout/status',
  '/api/v1/transactions': '/api/v3/checkout/transactions',
  '/api/v2/payments': '/api/v3/payments',
  '/api/v2/payment/finalize': '/api/v3/payments/finalize',
  '/api/v2/authenticate': '/api/v3/payments/authenticate',
  '/api/v2/transaction/status': '/api/v3/payments/status',
  '/api/v2/payout/request': '/api/v3/payouts',
  '/api/v2/payout/transactions': '/api/v3/payouts/status',
  '/api/v1/payout/all-transactions': '/api/v3/payouts/transactions',
};

/** L'URL d'un appel AUTHENTIFIÉ. Les pages internes de leur portail
 *  (/api/payment/page, /card, /wallet…) ne passent pas par ici : elles n'ont ni
 *  clé ni version, ce sont les coulisses de leur page de paiement. */
function apiUrl(path: string): string {
  if (lengopayUsesV3()) {
    // TOUS les appels à clé passent par le relais à IP fixe quand il est
    // configuré — pas seulement les versements. Leur tableau de bord le dit
    // (« IP autorisées ») : « Seules ces adresses pourront utiliser votre clé ».
    // Déclarer l'IP du relais en laissant les encaissements partir de Supabase
    // (IP variable) les ferait TOUS refuser.
    const root = relayBase() && relaySecret() ? relayBase() : baseUrl();
    if (path.startsWith('/api/getbalance/')) {
      return `${root}/api/v3/balance/${path.slice('/api/getbalance/'.length)}`;
    }
    const v3 = V3_PATHS[path];
    if (!v3) throw new Error(`Lengopay v3 : pas d'équivalent connu pour ${path}`);
    return `${root}${v3}`;
  }
  return `${baseUrl()}${path}`;
}

function authHeaders(): Record<string, string> {
  const license = Deno.env.get('LINKY_LENGOPAY_LICENSE_KEY') ?? '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    // v3 : `Bearer {clé v3}`. v1/v2 : Lengopay's "Basic" is the raw licence
    // key — NOT base64(user:pass).
    'Authorization': lengopayUsesV3() ? `Bearer ${v3Key()}` : `Basic ${license}`,
  };
  // Only needed when BASE_URL points at a Supabase-hosted mock (gateway
  // routing); real Lengopay ignores it.
  if (anon) h['apikey'] = anon;
  return h;
}

/**
 * SOLDE INSUFFISANT CHEZ LE PAYEUR (2026-12-23). Lengopay refuse l'init avec
 * « Insufficient balance: the customer's Orange Money balance was too low… »,
 * et bloque une nouvelle tentative du même paiement pendant 60 s. L'app disait
 * « Échec de l'initialisation du paiement » : le client ne savait pas quoi
 * faire (constaté sur son propre essai). On lui dit la cause et le geste.
 */
export function payerInsufficientBalance(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? '');
  return /insufficient balance/i.test(m);
}

export const PAYER_INSUFFICIENT_MSG =
  'Solde insuffisant sur ce compte Mobile Money. Recharge-le, puis réessaie dans une minute.';

export function lengopayConfigured(): boolean {
  return (!!Deno.env.get('LINKY_LENGOPAY_LICENSE_KEY') || lengopayUsesV3()) && !!websiteId();
}

// ── RAPPELS SIGNÉS (v3) ─────────────────────────────────────────────────────
// Quand un secret webhook est configuré chez Lengopay, chaque rappel porte
// `X-Lengo-Timestamp` et `X-Lengo-Signature` = HMAC-SHA256 (hex) de
// `horodatage + "." + corps brut`, avec ce secret. Leur consigne : refuser si
// la signature ne correspond pas ou si l'horodatage a plus de 5 minutes.
//
// Rend 'ok', 'invalid' (à refuser), ou 'unsigned' quand AUCUN secret n'est
// configuré de notre côté (période de transition : comportement d'avant).
export async function verifyLengopaySignature(
  req: Request,
  rawBody: string,
): Promise<'ok' | 'invalid' | 'unsigned'> {
  const secret = Deno.env.get('LINKY_LENGOPAY_WEBHOOK_SECRET') ?? '';
  if (!secret) return 'unsigned';
  const ts = req.headers.get('x-lengo-timestamp') ?? '';
  const sig = (req.headers.get('x-lengo-signature') ?? '').trim().toLowerCase();
  if (!ts || !sig) return 'invalid';
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 300) return 'invalid';
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Comparaison en temps constant.
  if (expected.length !== sig.length) return 'invalid';
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? 'ok' : 'invalid';
}

// ── LE SOLDE DU COMPTE LENGOPAY ────────────────────────────────────────────
//
// ┌─ POURQUOI ON EN A BESOIN ───────────────────────────────────────────────┐
// Les retraits des vendeurs sont payes DEPUIS ce solde : c'est l'argent que
// Lengopay detient pour Linky. La console des retraits affichait le solde du
// VENDEUR (ce qu'on lui doit) sans jamais dire s'il y avait de quoi le payer.
// Un administrateur pouvait donc valider une file de retraits qu'aucun virement
// ne pourra honorer, et ne le decouvrir qu'au moment de payer.
//
// Endpoint releve dans leur documentation officielle le 2026-09-28 (rubrique
// « Compte ») : GET /api/getbalance/{websiteid}.
//
// ⚠️ LEUR DOC MENT SUR LA FORME. Elle annonce :
//   { "status": "Success", "balance": "7792", "currency": "GNF" }
// La PRODUCTION rend, mesure le 2026-09-29 :
//   { "status":"Success", "balance":{"Pay In":64057.05,"Pay Out":0}, "currency":"GNF" }
//
// `balance` est un OBJET a deux entrees, pas une chaine. On accepte les DEUX
// formes : la documentee (au cas ou elle existe sur d'autres comptes ou
// reviendrait) et la reelle. C'est la garde « je refuse ce que je ne comprends
// pas » qui a revele l'ecart — elle a rendu BAD_PAYLOAD au lieu d'afficher un
// NaN sur un ecran d'argent.
//
// « Pay In » = ce qui a ete encaisse, l'argent que Lengopay detient pour Linky.
// « Pay Out » = une caisse de DECAISSEMENT distincte, a zero aujourd'hui. Sa
// simple existence dit que le versement est un produit de leur plateforme, ce
// que leur API B2B publique ne laissait pas voir.
//
// Les montants ont des DECIMALES (64057.05) alors que le GNF n'a pas de
// subdivision chez nous. On arrondit vers le BAS : sur un solde disponible, ne
// jamais annoncer plus d'argent qu'il n'y en a.
// └─────────────────────────────────────────────────────────────────────────┘

export interface LengopayBalance {
  /** Faux = on n'a PAS pu lire le solde. L'ecran doit alors dire qu'il ne sait
   *  pas, jamais afficher zero : « 0 GNF » et « je n'ai pas pu demander » se
   *  ressemblent a l'oeil et ne veulent pas du tout dire la meme chose. */
  available: boolean;
  /** « Pay In » : l'argent encaisse que Lengopay detient pour Linky. */
  amountGnf: number | null;
  /** « Pay Out » : leur caisse de decaissement, quand ils la rendent. Distincte
   *  de la precedente — ne pas les additionner. */
  payoutGnf?: number | null;
  currency: string | null;
  /** Renseigne quand `available` est faux : NOT_CONFIGURED, HTTP_4xx/5xx,
   *  BAD_PAYLOAD, NETWORK. Destine au journal et a l'infobulle admin. */
  reason?: string;
}

/** Chaine ou nombre -> nombre. NaN quand ce n'est ni l'un ni l'autre, ce qui
 *  est exactement le signal que l'appelant teste. */
function toAmount(x: unknown): number {
  if (typeof x === 'number') return x;
  if (typeof x === 'string') return Number(x.trim());
  return Number.NaN;
}

export async function getAccountBalance(): Promise<LengopayBalance> {
  if (!lengopayConfigured()) {
    return { available: false, amountGnf: null, currency: null, reason: 'NOT_CONFIGURED' };
  }
  try {
    const res = await fetchWithTimeout(apiUrl(`/api/getbalance/${websiteId()}`), {
      method: 'GET',
      headers: { ...authHeaders(), 'Accept': 'application/json' },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error('[lengopay] getbalance HTTP', res.status, body.slice(0, 300));
      return { available: false, amountGnf: null, currency: null, reason: `HTTP_${res.status}` };
    }
    const json = await res.json().catch(() => null) as
      {
        status?: string;
        balance?: string | number | Record<string, unknown>;
        currency?: string;
      } | null;

    const raw = json?.balance;
    let payIn: number;
    let payOut: number | null = null;

    if (raw !== null && typeof raw === 'object') {
      // La forme REELLE. Les cles sont lues sans tenir compte de la casse ni
      // des espaces : « Pay In » aujourd'hui, « payin » ou « pay_in » demain ne
      // doivent pas casser un ecran d'argent pour une question de typographie.
      const flat = new Map<string, unknown>();
      for (const [k, v] of Object.entries(raw)) {
        flat.set(k.toLowerCase().replace(/[^a-z]/g, ''), v);
      }
      payIn = toAmount(flat.get('payin'));
      const out = toAmount(flat.get('payout'));
      payOut = Number.isFinite(out) ? Math.floor(out) : null;
    } else {
      // La forme DOCUMENTEE : une chaine ou un nombre.
      payIn = toAmount(raw);
    }

    if (!json || !Number.isFinite(payIn)) {
      console.error('[lengopay] getbalance payload inattendu:', JSON.stringify(json).slice(0, 300));
      return { available: false, amountGnf: null, currency: null, reason: 'BAD_PAYLOAD' };
    }
    return {
      available: true,
      // VERS LE BAS : sur un solde disponible, ne jamais annoncer plus d'argent
      // qu'il n'y en a.
      amountGnf: Math.floor(payIn),
      payoutGnf: payOut,
      currency: json.currency ?? 'GNF',
    };
  } catch (e) {
    console.error('[lengopay] getbalance threw:', e);
    return { available: false, amountGnf: null, currency: null, reason: 'NETWORK' };
  }
}

// Plafond par transaction signale par le client (25/08 : reunion Lengopay) :
// Orange Money / MTN via Lengopay refuse au-dela de 15 000 000 GNF. Le
// decoupage automatique en plusieurs encaissements est une demande separee,
// non construite ici (cf. message client) — ce garde-fou empeche seulement
// une tentative vouee a l'echec cote Lengopay de partir sans prevenir
// l'acheteur pourquoi.
export const LENGOPAY_MAX_AMOUNT_MINOR = 15_000_000;

export async function initPayment(req: LengopayInitRequest): Promise<LengopayInitResponse> {
  const res = await fetchWithTimeout(apiUrl('/api/v1/payments'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      websiteid: websiteId(),
      amount: req.amount_minor,
      currency: req.currency,
    }),
  });
  if (!res.ok) throw new Error(`Lengopay init ${res.status}: ${await res.text()}`);
  const raw = await res.json() as { status?: string; pay_id?: string; payment_url?: string; message?: string };
  if (!raw.pay_id || !raw.payment_url) {
    throw new Error(`Lengopay init malformed response: ${JSON.stringify(raw).slice(0, 300)}`);
  }
  return { pay_id: raw.pay_id, payment_url: raw.payment_url, status: 'pending' };
}

export async function getPaymentStatus(payId: string): Promise<LengopayStatusResponse> {
  const res = await fetchWithTimeout(apiUrl('/api/v1/transaction/status'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ pay_id: payId, websiteid: websiteId() }),
  });
  if (!res.ok) throw new Error(`Lengopay status ${res.status}: ${await res.text()}`);
  const raw = await res.json() as { status?: unknown; pay_id?: string; message?: string };
  return {
    pay_id: raw.pay_id ?? payId,
    status: normalizeLengopayStatus(raw.status),
    message: typeof raw.message === 'string' ? raw.message : '',
  };
}

/** Hosted payment page for a pay_id — reconstructable client-side too. */
export function paymentUrlFor(payId: string): string {
  return `https://payment.lengopay.com/${payId}`;
}

// ─── v2 — in-app Orange Money / MTN (no hosted page) ────────────────────────
// See lengopay-types.ts header for the full wire shapes retrieved 2026-09-05.

/** Un numero utilisable comme compte Orange Money / MTN guineen. */
export function isGnE164(phone: string | null | undefined): boolean {
  return typeof phone === 'string' && /^\+224\d{9}$/.test(phone);
}

/** +224XXXXXXXXX (what this codebase stores) -> XXXXXXXXX (what v2's `account` wants).
 *  Les appelants doivent avoir filtre avec isGnE164 AVANT (et rendre alors une
 *  erreur comprehensible a l'acheteur) : ce throw-ci n'est qu'un dernier
 *  garde-fou, il produirait un « echec de l'initialisation » opaque. */
export function toLocalGnAccount(e164: string): string {
  const m = /^\+224(\d{9})$/.exec(e164);
  if (!m) throw new Error(`toLocalGnAccount: not a Guinea E.164 number: ${e164}`);
  return m[1];
}

// ─── Table des rails Lengopay Guinee ────────────────────────────────────────
// UNE seule source de verite pour « quelle methode Linky -> quel type_account
// Lengopay, et faut-il un numero ». Elle remplace les quatre ternaires binaires
// (mtn ? lp-momo-gn : lp-om-gn) semes dans place-order, place-orders-batch,
// booking-sign-pay et create-boost : ajouter un rail se faisait a quatre
// endroits, et en oublier un donnait un paiement route vers le mauvais
// operateur — de l'argent au mauvais endroit, pas une erreur d'affichage.
//
// needsAccount : Orange, MTN et Kulu encaissent SUR un numero guineen (envoye
// dans `account`). Soutra Money et la carte n'en veulent pas — l'acheteur
// s'identifie sur la page que Lengopay renvoie.
//
// hostedPage : ce rail passe par la PAGE HEBERGEE (API v1), pas par l'API v2.
//
// POURQUOI LA CARTE NE PEUT PAS PASSER PAR LA v2 — constate en production le
// 2026-09-07, apres six echecs d'Abdoulaye sur le bouton « Carte bancaire ».
// La v2 lie la passerelle cote serveur (type_account) et clot le paiement dans
// la foulee : nos quatre paiements v2 du jour, tous rails confondus, ressortent
// avec is_finish=true sur /api/payment/page/<pay_id>. Pour Orange, MTN, Kulu et
// Soutra ce n'est pas genant — la demande part vers l'operateur, ou une page
// nous est rendue. Pour la CARTE il faut au contraire un formulaire securise, et
// c'est /api/payment/card qui le delivre : appele sur un pay_id v2, il repond
// « Ce paiement est deja termine ! ». La v2 n'a donc AUCUN chemin vers le
// formulaire — ce n'etait pas une mauvaise configuration de notre cote, le rail
// carte v2 est inexploitable tel quel.
//
// La page hebergee, elle, fonctionne : c'est celle que Lengopay sert a tous ses
// marchands. Verifie le meme jour sur notre compte (structure « Linky ») —
// passerelles activees et disponibles (status=0) : Orange Money (1), MTN (2),
// PayCard (3), Carte bancaire (5), Crypto (6), Kulu (15), Soutra Money (16).
// L'acheteur y choisit son moyen et Lengopay gere le formulaire et le 3-D
// Secure. Bonus : PayCard — la carte prepayee guineenne a 9 chiffres que le
// client nommait sans qu'on sache a quoi elle correspondait — y est offerte.
// PAYCARD — la troisieme mecanique, ni v2 ni page hebergee.
//
// PayCard est la carte prepayee guineenne (passerelle 3) que le client nommait
// depuis des semaines. Sur la page hebergee elle est enterree sous l'onglet
// « Wallet » puis un menu « Type de portefeuille ». Demande d'Abdoulaye du
// 2026-09-07 : la sortir au meme niveau que Kulu et Soutra Money.
//
// Elle n'a AUCUN type_account v2 — les cinq documentes sont lp-om-gn,
// lp-momo-gn, lp-card-gn, lp-kulu-gn, lp-soutramoney-gn. Le seul chemin est
// celui de leur page hebergee, en deux temps :
//   POST /api/payment/wallet           numero de carte + telephone
//   POST /api/payment/wallet/finalize  code de verification
// Meme forme que Kulu, donc le meme ecran de saisie de code cote Linky.
export type LengopayMethod =
  | 'orange-money' | 'mtn-money' | 'kulu' | 'soutramoney' | 'lengopay-card' | 'paycard';

export const LENGOPAY_RAILS: Record<
  LengopayMethod,
  {
    typeAccount: LengopayV2TypeAccount | null;
    needsAccount: boolean;
    hostedPage: boolean;
    /** Passerelle « portefeuille » de la page hebergee (PayCard = 3). Presente
     *  = ce rail passe par /api/payment/wallet, pas par la v2 ni par la page. */
    walletGateway?: number;
    /** Ce rail exige un numero de carte en plus du telephone. */
    needsCard?: boolean;
    label: string;
  }
> = {
  'orange-money':  { typeAccount: 'lp-om-gn',          needsAccount: true,  hostedPage: false, label: 'Orange Money' },
  'mtn-money':     { typeAccount: 'lp-momo-gn',        needsAccount: true,  hostedPage: false, label: 'MTN MoMo' },
  'kulu':          { typeAccount: 'lp-kulu-gn',        needsAccount: true,  hostedPage: false, label: 'Kulu' },
  'soutramoney':   { typeAccount: 'lp-soutramoney-gn', needsAccount: false, hostedPage: false, label: 'Soutra Money' },
  'lengopay-card': { typeAccount: 'lp-card-gn',        needsAccount: false, hostedPage: true,  label: 'Carte bancaire' },
  'paycard':       { typeAccount: null,                needsAccount: true,  hostedPage: true,
                     walletGateway: 3, needsCard: true, label: 'PayCard' },
};

/**
 * Le message a montrer quand le numero de telephone est absent ou invalide.
 *
 * POURQUOI CE N'EST PAS UNE SEULE PHRASE. Pour Orange, MTN et Kulu, le
 * telephone EST le compte qui paie — « Indique le numéro Orange Money qui
 * paie » est exact. Pour PayCard il ne l'est pas : le compte est le numero de
 * la carte, deja saisi dans un AUTRE champ juste au-dessus. Reprendre le
 * libelle du rail donnerait « Indique le numéro PayCard qui paie », et
 * l'acheteur y retaperait son numero de carte — deux champs de chiffres cote a
 * cote, c'est exactement comme ca qu'on se trompe.
 *
 * Ecrit ICI et pas dans les quatre points d'entree, pour la meme raison que la
 * table des rails existe : une phrase dupliquee quatre fois finit par diverger
 * sur un seul des quatre.
 */
export function railPhoneMessage(method: LengopayMethod): string {
  const rail = LENGOPAY_RAILS[method];
  return rail.needsCard
    ? `Indique le numéro de téléphone lié à ta carte ${rail.label} (9 chiffres, commence par 6).`
    : `Indique le numéro ${rail.label} qui paie (9 chiffres, commence par 6).`;
}

/** Le rail exige-t-il un numero de carte a la saisie ? */
export function railNeedsCard(method: string): boolean {
  const rail = (LENGOPAY_RAILS as Record<string, { needsCard?: boolean } | undefined>)[method];
  return rail?.needsCard === true;
}

/**
 * Refus METIER de Lengopay, a montrer a l'acheteur tel quel.
 *
 * Distinguer ce cas d'une panne est tout l'interet : « Le numero de compte
 * [ 123 456 789 ] est invalide » est une phrase que l'acheteur peut corriger,
 * alors qu'un repli silencieux vers la page hebergee lui ferait ressaisir sa
 * carte pour rien et sans jamais lui dire ce qui cloche.
 */
export class LengopayRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LengopayRefused';
  }
}

// Hotes ou une page de paiement Lengopay a le droit de vivre. MIROIR EXACT de
// l'allowlist de app/checkout/pay.tsx, qui refuse de charger toute autre page
// (sans quoi un attaquant pourrait afficher un faux formulaire dans le chrome
// « Paiement » de Linky et hameçonner un code).
//
// La verifier ICI, cote serveur, et pas seulement a l'ecran : une URL que le
// telephone refusera de charger laisse l'acheteur dans une boucle fermee —
// « Lien de paiement introuvable », retour, bouton « Ouvrir la page », refus a
// nouveau, et 15 minutes d'attente pour rien. Vu du serveur, c'est la meme
// chose qu'une absence de page, et ca se traite pareil (voir railNextStep).
const TRUSTED_ACTION_HOST =
  /^https:\/\/([a-z0-9-]+\.)*(lengopay\.com|soutramoney\.com|ngenius-payments\.com)(\/|$|\?|#)/i;

export function isLengopayMethod(m: string): m is LengopayMethod {
  return Object.prototype.hasOwnProperty.call(LENGOPAY_RAILS, m);
}

// Ce que la doc annonce pour chaque rail. lp-card-gn n'a AUCUNE section : son
// entree est 'unknown', ce qui veut dire « n'importe quelle forme est
// acceptable, ne crie pas ». Les trois autres sont documentes, donc une forme
// differente de l'attendue est un signal a voir dans les journaux.
const EXPECTED_STEP: Record<LengopayMethod, LengopayNextStep['kind'] | 'unknown'> = {
  'orange-money':  'poll',
  'mtn-money':     'poll',
  'kulu':          'otp',
  'soutramoney':   'webview',
  // Depuis le 2026-09-07 la carte passe par la page hebergee (hostedPage), donc
  // elle ne traverse plus railNextStep : son etape est construite directement
  // dans initForRail et vaut toujours 'webview'. L'entree reste par coherence.
  'lengopay-card': 'webview',
  // PayCard passe par la passerelle « portefeuille » (walletGateway 3), pas par
  // la v2 : son etape est construite dans initForRail et ne traverse jamais
  // railNextStep. L'entree existe uniquement pour que le Record soit complet —
  // sans elle, `deno check` refuse le fichier au prochain deploiement, alors que
  // tsc ne voit rien puisqu'il ne couvre pas les fichiers Deno.
  'paycard':       'otp',
};

/** Ce que l'acheteur doit encore faire apres l'init. Une etape inattendue est
 *  journalisee, JAMAIS transformee en echec : Lengopay a deja la demande, et
 *  echouer ici annulerait la commande alors que l'acheteur peut encore
 *  confirmer sur son telephone (argent preleve, commande annulee — exactement
 *  ce que l'ordre S2 existe pour eviter). */
export function railNextStep(
  method: LengopayMethod,
  resp: LengopayV2InitResponse,
): LengopayNextStep {
  // Une page sur un hote qu'on ne charge pas equivaut a pas de page du tout :
  // le telephone la refuserait. On la laisse tomber ICI plutot que de la
  // stocker et de renvoyer l'acheteur dans une boucle. Journalise en dur avec
  // l'hote, parce que la seule reparation est de l'ajouter aux deux allowlists
  // une fois qu'on l'a vu passer une fois.
  let webviewUrl = resp.webview_url;
  if (webviewUrl && !TRUSTED_ACTION_HOST.test(webviewUrl)) {
    console.error('[lengopay] v2 init: webview_url sur un hote NON autorise — page ignoree', {
      method, pay_id: resp.pay_id, url: webviewUrl.slice(0, 200),
    });
    webviewUrl = undefined;
  }

  const expected = EXPECTED_STEP[method];

  // UNE PAGE SUR UN RAIL QUI N'EN ATTEND PAS NE DETOURNE PLUS L'ACHETEUR.
  // Sur Orange et MTN, ce qui conclut le paiement est la demande qui arrive sur
  // le telephone. Envoyer quand meme vers une page — et lui afficher « ouvre la
  // page de paiement » au lieu de « valide sur ton telephone » — le detournerait
  // du seul geste qui marche, pour une URL que la WebView pourrait meme refuser.
  // On garde donc l'URL en SECOND RECOURS et on laisse le parcours normal.
  if (webviewUrl && expected === 'poll') {
    console.warn('[lengopay] v2 init: page inattendue sur un rail telephone — gardee en second recours', {
      method, pay_id: resp.pay_id,
    });
    return { kind: 'poll', fallbackUrl: webviewUrl };
  }

  const step: LengopayNextStep = webviewUrl
    ? { kind: 'webview', url: webviewUrl }
    : resp.requires_otp
      ? { kind: 'otp', payId: resp.pay_id }
      : { kind: 'poll' };
  if (expected !== 'unknown' && expected !== step.kind) {
    console.warn('[lengopay] v2 init: etape inattendue', {
      method, pay_id: resp.pay_id, expected, got: step.kind,
    });
  }
  return step;
}

/** L'URL a enregistrer dans payment_intents.rail_action_url, quelle que soit la
 *  forme de l'etape. NULL quand il n'y a aucune page — et jamais l'URL d'une
 *  tentative precedente, puisqu'elle est toujours ecrite dans le meme UPDATE
 *  que le pay_id. */
export function railActionUrl(step: LengopayNextStep): string | null {
  if (step.kind === 'webview') return step.url;
  if (step.kind === 'poll') return step.fallbackUrl ?? null;
  return null;
}

/**
 * L'acheteur se retrouve-t-il SANS AUCUN MOYEN de payer ?
 *
 * Un rail qui n'encaisse pas sur un numero (Soutra Money, carte) ne declenche
 * RIEN cote acheteur : aucune demande sur son telephone, aucun code. Sa seule
 * porte est la page que Lengopay doit renvoyer. Si elle manque — ou si elle
 * pointe sur un hote qu'on ne charge pas — il n'y a plus rien a faire nulle
 * part, et l'ecran d'attente compterait 15 minutes pour rien avant d'annuler.
 *
 * ET ON PEUT FERMER SANS RISQUE, ce qui est l'exception a la regle « ne jamais
 * annuler ce que l'acheteur peut encore payer » : pour que de l'argent bouge il
 * faudrait qu'il ait saisi un code ou un numero de carte QUELQUE PART, et il
 * n'existe justement aucun endroit ou il aurait pu le faire — on n'a envoye
 * aucun `account`, et il n'a recu ni page ni code. Rien n'a pu etre preleve.
 *
 * Les rails a numero (Orange, MTN, Kulu) ne passent JAMAIS par ici : chez eux
 * la demande part sur le telephone, donc l'absence d'etape supplementaire est
 * le comportement normal, et fermer serait exactement la faute qu'on evite.
 */
export function railIsDeadEnd(method: LengopayMethod, step: LengopayNextStep): boolean {
  return !LENGOPAY_RAILS[method].needsAccount && step.kind === 'poll';
}

/**
 * Ouvre directement le formulaire de carte, en sautant le selecteur de moyen de
 * paiement de la page hebergee Lengopay.
 *
 * POURQUOI. L'acheteur choisit deja « Carte bancaire » dans Linky. La page
 * Lengopay lui reposait la meme question (Mobile Money / Wallet / Carte
 * Bancaire), et il fallait un clic de plus pour arriver au formulaire. Demande
 * d'Abdoulaye le 2026-09-07, capture a l'appui.
 *
 * COMMENT. Il n'existe AUCUN parametre d'URL pour presetectionner un moyen : leur
 * routeur ne connait que /:transactionId et le choix vit dans l'etat React. On
 * refait donc a leur place les deux appels que leur propre page enchaine quand
 * on clique sur « Carte Bancaire » :
 *   GET  /api/payment/page/{pay_id}   -> public, sans authentification
 *   POST /api/payment/card            -> { success, msg: <url du formulaire> }
 * Verifie en production le 2026-09-07 sur un pay_id vivant : le formulaire est
 * servi par Orabank Guinee via N-Genius (paypage.orabankgn.ngenius-payments.com).
 *
 * intl_fee vaut 0 : international_fees revient vide pour la Guinee, et la page
 * hebergee elle-meme initialise ce champ a 0 tant que l'acheteur ne change pas
 * de pays. Nos paiements carte sont guineens.
 *
 * CE QUE CA COUTE. Ces deux routes ne sont PAS documentees — elles viennent de
 * leur bundle JavaScript. Lengopay peut les changer sans prevenir. C'est
 * pourquoi cette fonction ne leve jamais : au moindre ecart — HTTP non-200,
 * success absent, msg vide, hote inattendu, reseau — elle rend null et
 * l'acheteur retrouve la page hebergee d'avant. Le pire cas est donc le clic en
 * trop, jamais un paiement casse.
 *
 * Effet de bord voulu : l'appel lie le paiement a la passerelle carte (gateway 5)
 * cote Lengopay. C'est exactement ce que l'acheteur a demande, et le suivi par
 * /api/v1/transaction/status ne change pas — meme pay_id.
 */
/**
 * Etat d'un paiement hebergé, lu sur la route PUBLIQUE /api/payment/page.
 * Aucune authentification : le pay_id est le secret. Utilisee par les deux
 * rails « page hebergee » (carte directe et PayCard), qui ont tous deux besoin
 * de l'identifiant NUMERIQUE interne — distinct du pay_id — que seule cette
 * route expose.
 */
interface HostedPayPage {
  pay_info?: { id?: number | string; montant?: number | string; currency?: string };
  intl_fee_charged_to?: string;
}

async function readHostedPayPage(payId: string, tag: string): Promise<HostedPayPage | null> {
  const res = await fetchWithTimeout(`${baseUrl()}/api/payment/page/${payId}`, { method: 'GET' });
  if (!res.ok) {
    console.error(`[lengopay] ${tag}: page HTTP`, res.status);
    return null;
  }
  return await res.json() as HostedPayPage;
}

export async function resolveCardFormUrl(payId: string): Promise<string | null> {
  try {
    const page = await readHostedPayPage(payId, 'carte directe');
    if (!page) {
      console.error('[lengopay] carte directe: page illisible — retour a la page hebergee');
      return null;
    }
    const info = page?.pay_info;
    if (!info?.id || info.montant == null || !info.currency) {
      console.error('[lengopay] carte directe: pay_info incomplet — retour a la page hebergee');
      return null;
    }

    // multipart/form-data, comme leur page : leur endpoint lit un FormData,
    // pas du JSON.
    const fd = new FormData();
    fd.append('amount', String(info.montant));
    fd.append('currency', String(info.currency));
    fd.append('id', String(info.id));
    fd.append('intl_fee', '0');
    fd.append('intl_fee_charged_to', String(page.intl_fee_charged_to ?? 'payer'));

    const cardRes = await fetchWithTimeout(`${baseUrl()}/api/payment/card`, { method: 'POST', body: fd });
    if (!cardRes.ok) {
      console.error('[lengopay] carte directe: card HTTP', cardRes.status, '— retour a la page hebergee');
      return null;
    }
    const card = await cardRes.json() as { success?: boolean; msg?: string };
    if (!card?.success || typeof card.msg !== 'string' || !card.msg) {
      console.error('[lengopay] carte directe: refus Lengopay —', String(card?.msg ?? '').slice(0, 200));
      return null;
    }
    if (!TRUSTED_ACTION_HOST.test(card.msg)) {
      // Un formulaire de carte sur un hote inconnu ne s'ouvre pas dans le
      // chrome « Paiement » de Linky : l'acheteur y saisirait son numero de
      // carte en croyant etre chez nous. Journalise en dur — c'est la seule
      // facon de savoir qu'il faut ajouter un hote aux deux allowlists.
      console.error('[lengopay] carte directe: formulaire sur un hote NON autorise —',
        card.msg.slice(0, 200));
      return null;
    }
    return card.msg;
  } catch (e) {
    console.error('[lengopay] carte directe: echec —', e instanceof Error ? e.message : String(e));
    return null;
  }
}

/**
 * PayCard, premiere etape : numero de carte + telephone.
 *
 * Rend le contexte a garder pour la finalisation, ou null si l'appel a echoue
 * pour une raison STRUCTURELLE (reseau, HTTP, forme inattendue) — l'appelant
 * repliera alors sur la page hebergee. Leve LengopayRefused quand c'est
 * Lengopay qui refuse pour une raison que l'acheteur peut corriger : carte
 * inconnue, solde insuffisant, telephone qui ne correspond pas.
 *
 * Verifie en production le 2026-09-07 : l'appel part bien depuis nos serveurs
 * et atteint le fournisseur PayCard, qui valide lui-meme le numero (« Le
 * numero de compte [ … ] est invalide » sur un faux numero).
 */
export async function initPaycard(
  payId: string,
  card: string,
  phone: string,
  gateway: number,
): Promise<PaycardContext | null> {
  let page: HostedPayPage | null;
  try {
    page = await readHostedPayPage(payId, 'paycard');
  } catch (e) {
    console.error('[lengopay] paycard: page illisible —', e instanceof Error ? e.message : String(e));
    return null;
  }
  const info = page?.pay_info;
  if (!info?.id || info.montant == null) {
    console.error('[lengopay] paycard: pay_info incomplet');
    return null;
  }

  const fd = new FormData();
  fd.append('telephone', phone);
  fd.append('numero_card', card);
  fd.append('select_gateway', String(gateway));
  fd.append('amount', String(info.montant));
  fd.append('id', String(info.id));

  let raw: {
    success?: boolean;
    msg?: string;
    info_payment?: {
      phone?: string; cardnumber?: string;
      paycardamount?: string | number; paycardoperationreference?: string;
    };
    transaction_infos?: {
      idgateway?: string | number; telephone?: string;
      forfait?: string | number; is_btob?: string | number; c?: string;
    };
  };
  try {
    const res = await fetchWithTimeout(`${baseUrl()}/api/payment/wallet`, { method: 'POST', body: fd });
    if (!res.ok) {
      console.error('[lengopay] paycard: wallet HTTP', res.status);
      return null;
    }
    raw = await res.json();
  } catch (e) {
    console.error('[lengopay] paycard: appel wallet echoue —', e instanceof Error ? e.message : String(e));
    return null;
  }

  if (!raw?.success) {
    // Refus metier : le message vient du fournisseur PayCard et nomme
    // precisement ce qui bloque. Le remonter tel quel vaut mieux que n'importe
    // quelle reformulation de notre part.
    const msg = String(raw?.msg ?? '').trim();
    throw new LengopayRefused(msg || 'PayCard a refusé ce paiement.');
  }

  const ip = raw.info_payment;
  const ti = raw.transaction_infos;
  if (!ip?.paycardoperationreference || !ti) {
    // Succes annonce mais sans de quoi finaliser : on ne garde pas un contexte
    // a moitie, il echouerait a l'etape suivante sans qu'on sache pourquoi.
    console.error('[lengopay] paycard: reponse success sans contexte exploitable');
    return null;
  }

  return {
    phone:                     String(ip.phone ?? phone),
    cardnumber:                String(ip.cardnumber ?? ''),
    paycardamount:             String(ip.paycardamount ?? info.montant),
    paycardoperationreference: String(ip.paycardoperationreference),
    // pay_info.id, PAS transaction_infos.id : leur propre page finalise avec
    // l'identifiant de la page, pas celui qu'elle vient de stocker.
    id:                        String(info.id),
    idgateway:                 String(ti.idgateway ?? gateway),
    telephone:                 String(ti.telephone ?? phone),
    forfait:                   String(ti.forfait ?? ''),
    is_btob:                   String(ti.is_btob ?? ''),
    c:                         String(ti.c ?? ''),
    intl_fee:                  '0',
    intl_fee_charged_to:       String(page?.intl_fee_charged_to ?? 'payer'),
  };
}

/**
 * PayCard, seconde etape : le code de verification.
 *
 * Renvoie TOUS les champs de la premiere etape, exactement comme leur page le
 * fait depuis son localStorage.
 *
 * La branche is_btob reproduit la leur au caractere pres : si is_btob vaut 1 on
 * envoie le jeton `c`, sinon access_code et api_key — que leur bundle ne
 * renseigne JAMAIS (jamais ecrits dans le localStorage, seulement lus). On
 * envoie donc du vide comme eux : notre comportement est identique au leur dans
 * les deux branches, ce qui est la seule garantie qu'on puisse se donner sur un
 * endpoint non documente.
 */
export async function confirmPaycard(
  ctx: PaycardContext,
  code: string,
): Promise<{ accepted: boolean; message: string }> {
  const fd = new FormData();
  fd.append('code', code);
  fd.append('is_btob', ctx.is_btob);
  fd.append('phone', ctx.phone);
  fd.append('cardnumber', ctx.cardnumber);
  fd.append('paycardamount', ctx.paycardamount);
  fd.append('paycardoperationreference', ctx.paycardoperationreference);
  fd.append('id', ctx.id);
  fd.append('idgateway', ctx.idgateway);
  fd.append('telephone', ctx.telephone);
  fd.append('forfait', ctx.forfait);
  fd.append('intl_fee', ctx.intl_fee);
  fd.append('intl_fee_charged_to', ctx.intl_fee_charged_to);
  if (ctx.is_btob === '1') {
    fd.append('c', ctx.c);
  } else {
    fd.append('access_code', '');
    fd.append('api_key', '');
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl()}/api/payment/wallet/finalize`, {
      method: 'POST', body: fd,
    });
    const raw = await res.json().catch(() => null) as
      { success?: boolean; msg?: string; message?: string } | null;
    if (!res.ok) {
      return { accepted: false, message: String(raw?.message ?? raw?.msg ?? 'Paiement refusé.') };
    }
    if (raw?.success) return { accepted: true, message: 'Paiement confirmé.' };
    return { accepted: false, message: String(raw?.msg ?? 'Code incorrect.') };
  } catch (e) {
    console.error('[lengopay] paycard: finalize echoue —', e instanceof Error ? e.message : String(e));
    // Reseau : surtout ne pas dire « refuse ». Le paiement a peut-etre abouti
    // cote Lengopay ; c'est le sondage de statut qui tranchera.
    return { accepted: false, message: 'Réseau indisponible. Vérifie dans un instant.' };
  }
}

/**
 * LE point d'entree unique pour ouvrir un paiement Lengopay, quel que soit le
 * rail. Il choisit l'API (v1 page hebergee pour la carte, v2 en direct pour les
 * autres) et rend deja l'etape suivante, pour que les quatre appelants
 * (place-order, place-orders-batch, booking-sign-pay, create-boost) n'aient
 * plus a connaitre cette distinction — c'est exactement le genre de branche
 * qui, dupliquee quatre fois, finit par diverger sur un seul des quatre.
 */
export interface RailInitResult {
  payId: string;
  step: LengopayNextStep;
  /** PayCard : etat a persister pour la finalisation (payment_intents.rail_context). */
  context?: PaycardContext;
}

export async function initForRail(
  method: LengopayMethod,
  req: { amount_minor: number; currency: LengopayCurrency; account?: string; card?: string },
): Promise<RailInitResult> {
  const rail = LENGOPAY_RAILS[method];

  if (rail.hostedPage) {
    // v1 : Lengopay rend TOUJOURS une page (payment_url), ou il refuse. Il n'y
    // a donc pas d'impasse possible ici, contrairement a la v2.
    const v1 = await initPayment({ amount_minor: req.amount_minor, currency: req.currency });
    if (!TRUSTED_ACTION_HOST.test(v1.payment_url)) {
      // Meme prudence que railNextStep : une page qu'on ne chargerait pas vaut
      // une absence de page. On ne la stocke pas, l'appelant traitera l'impasse.
      console.error('[lengopay] v1 payment_url sur un hote NON autorise — page ignoree', {
        method, pay_id: v1.pay_id, url: v1.payment_url.slice(0, 200),
      });
      return { payId: v1.pay_id, step: { kind: 'poll' } };
    }

    // PAYCARD — deux temps sur le meme paiement hebergé.
    //
    // On tente l'enchainement en-app. Un refus METIER (carte inconnue, solde
    // insuffisant) remonte tel quel a l'acheteur : c'est lui qui peut le
    // corriger. Une panne STRUCTURELLE, au contraire, replie sur la page
    // hebergee — ou PayCard reste joignable par l'onglet « Wallet ». L'acheteur
    // y perd deux clics, jamais son paiement.
    if (rail.walletGateway) {
      const ctx = await initPaycard(v1.pay_id, req.card ?? '', req.account ?? '', rail.walletGateway);
      if (ctx) {
        return { payId: v1.pay_id, step: { kind: 'otp', payId: v1.pay_id }, context: ctx };
      }
      console.error('[lengopay] paycard: init indisponible — repli sur la page hebergee', {
        pay_id: v1.pay_id,
      });
      return { payId: v1.pay_id, step: { kind: 'webview', url: v1.payment_url } };
    }

    // L'acheteur a DEJA choisi « Carte bancaire » chez nous : lui redemander
    // son moyen de paiement sur la page Lengopay est une question a laquelle il
    // a repondu (demande d'Abdoulaye, 2026-09-07). On saute donc son selecteur
    // et on ouvre directement le formulaire de carte. Best-effort, jamais
    // bloquant : le moindre imprevu et on rend la page hebergee, c'est-a-dire
    // le comportement d'avant.
    const direct = await resolveCardFormUrl(v1.pay_id);
    if (direct) return { payId: v1.pay_id, step: { kind: 'webview', url: direct } };

    return { payId: v1.pay_id, step: { kind: 'webview', url: v1.payment_url } };
  }

  // Seul PayCard n'a pas de type_account v2, et il passe toujours par la page
  // hebergee ci-dessus : ce cas ne peut pas arriver, on le dit au typage.
  if (!rail.typeAccount) throw new Error(`[lengopay] ${method} : aucun type_account v2`);
  const v2 = await initPaymentV2({
    amount_minor: req.amount_minor,
    currency: req.currency,
    type_account: rail.typeAccount,
    ...(req.account ? { account: req.account } : {}),
  });
  return { payId: v2.pay_id, step: railNextStep(method, v2) };
}

/**
 * Le statut d'un paiement, interroge sur la MEME API que celle qui l'a cree.
 * Un pay_id ne du cote page hebergee (v1) ne se lit pas forcement sur
 * /api/v2/transaction/status : router par le rail evite de decouvrir ca en
 * production, sur un paiement reel qu'on ne saurait plus confirmer.
 *
 * Une methode inconnue (ligne ancienne, ou 'card' Stripe qui n'arrive jamais
 * ici puisque rail='stripe') retombe sur la v2 : c'est l'API avec laquelle tout
 * le reste a ete cree.
 */
export function getStatusForRail(method: string, payId: string): Promise<LengopayStatusResponse> {
  const rail = (LENGOPAY_RAILS as Record<string, { hostedPage: boolean } | undefined>)[method];
  return rail?.hostedPage ? getPaymentStatus(payId) : getPaymentStatusV2(payId);
}

/** Message unique pour cette impasse — le meme sur les quatre surfaces.
 *  Il ne cite QUE des moyens acceptes PARTOUT ou il peut etre lance : le
 *  portefeuille en faisait partie, mais booking-sign-pay le refuse (payer une
 *  reservation au portefeuille crediterait le sequestre sans contrepartie), donc
 *  un locataire qui suivait le conseil recevait un INVALID_BODY. */
export const RAIL_NO_ACTION_MESSAGE =
  'Ce moyen de paiement est momentanément indisponible. Choisis Orange Money ou MTN.';

/**
 * Duree de vie d'une intention, telle que TOUT le reste du systeme l'applique
 * deja : expire_stale_intents, expire_stale_batch_intents,
 * expire_stale_booking_intents et expire_stale_boost_intents cancellent toutes
 * a `created_at < now() - interval '15 minutes'`, et pick_*_intents_to_poll
 * cessent de sonder au meme age.
 *
 * POURQUOI LES GARDES « UN SEUL PAIEMENT VIVANT » DOIVENT S'Y ALIGNER.
 * Ces balayages refusent d'expirer une intention dont le DERNIER sondage a
 * echoue — clause `(last_polled_at is null or last_error_code is null)`, la
 * meme dans les quatre. C'est deliberé et c'est juste : quand on n'a pas pu
 * joindre le rail, on ne sait pas si l'acheteur a paye, et annuler une commande
 * peut-etre payee serait pire que la laisser trainer.
 *
 * Consequence : une seule erreur passagere de Lengopay sur le dernier sondage
 * de la fenetre laisse l'intention 'pending' POUR TOUJOURS — plus sondee (trop
 * vieille), plus expirable (elle porte une erreur). Une garde sans borne d'age
 * verrait donc eternellement un « paiement en cours » et bloquerait la
 * reservation ou l'annonce a jamais. Avant ces gardes, cette ligne morte etait
 * inoffensive : l'utilisateur ouvrait simplement une nouvelle intention.
 *
 * On ne se montre donc pas plus strict que le reste du systeme : passe ce
 * delai, l'intention est morte pour tout le monde, y compris pour la garde.
 *
 * ⚠ 20 MINUTES, ET CE NOMBRE DOIT RESTER EGAL A CELUI DES FONCTIONS SQL
 * (pick_*_intents_to_poll et expire_stale_*_intents, migration 20261015_01).
 * Porte a 20 le 2026-10-15 : Lengopay a confirme que leur transaction dure au
 * plus 15 min, et notre fenetre valait 15 AUSSI — on raccrochait ~30 s avant
 * leur verdict, 88 fois de suite.
 *
 * S'il devenait PLUS COURT que les fonctions SQL, la garde declarerait
 * l'intention morte alors qu'elle est encore sondee : l'acheteur en ouvrirait
 * une seconde et DEUX paiements pourraient partir pour une seule reservation.
 */
export const INTENT_TTL_MS = 20 * 60 * 1000;

/** Vrai tant que l'intention est dans sa fenetre de vie. Voir INTENT_TTL_MS. */
export function intentIsLive(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false;
  const t = new Date(createdAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < INTENT_TTL_MS;
}

export async function initPaymentV2(req: LengopayV2InitRequest): Promise<LengopayV2InitResponse> {
  const res = await fetchWithTimeout(apiUrl('/api/v2/payments'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      amount: String(req.amount_minor),
      currency: req.currency,
      websiteid: websiteId(),
      type_account: req.type_account,
      // Omis pour Soutra Money / carte : envoyer account:undefined serait
      // serialise en champ absent, mais on l'ecrit explicitement pour que la
      // lecture du corps envoye ne laisse aucun doute.
      ...(req.account ? { account: req.account } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Lengopay v2 init ${res.status}: ${await res.text()}`);
  const raw = await res.json() as {
    success?: boolean; pay_id?: string; message?: string;
    requires_otp?: boolean; webview_url?: string;
    data?: { pay_id?: string; requires_otp?: boolean; webview_url?: string };
  };
  const payId = raw.pay_id ?? raw.data?.pay_id;
  if (!raw.success || !payId) {
    throw new Error(`Lengopay v2 init malformed/failed response: ${JSON.stringify(raw).slice(0, 300)}`);
  }
  // L'etape supplementaire est REMONTEE telle quelle (elle etait jetee avant le
  // 2026-09-07, quand seuls Orange/MTN etaient branches). C'est railNextStep()
  // qui juge si elle est attendue pour ce rail — et qui ne fait que journaliser
  // sinon : on ne transforme jamais une forme inattendue en echec, sans quoi on
  // annulerait une commande que l'acheteur peut encore payer.
  const requiresOtp = (raw.requires_otp ?? raw.data?.requires_otp) === true;
  const rawWebview = raw.webview_url ?? raw.data?.webview_url;
  const webviewUrl = typeof rawWebview === 'string' && rawWebview ? rawWebview : undefined;
  return {
    pay_id: payId,
    ...(requiresOtp ? { requires_otp: true } : {}),
    ...(webviewUrl ? { webview_url: webviewUrl } : {}),
  };
}

/** Kulu : l'acheteur recoit un code par SMS et le saisit dans l'appli.
 *  POST /api/v2/authenticate { pay_id, code }.
 *
 *  NE REND PAS un « paye / pas paye ». La reponse dit seulement si Lengopay a
 *  ACCEPTE le code ; c'est le sondage habituel (getPaymentStatusV2, via le cron)
 *  qui tranche le sort de l'argent, exactement comme pour Orange et MTN. Traiter
 *  un 200 d'ici comme un paiement acquis crediterait le sequestre sur la foi
 *  d'un accuse de reception. */
export async function confirmPaymentV2(
  payId: string,
  code: string,
): Promise<{ accepted: boolean; message: string }> {
  const res = await fetchWithTimeout(apiUrl('/api/v2/authenticate'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ pay_id: payId, code, websiteid: websiteId() }),
  });
  const text = await res.text();
  let raw: { success?: boolean; status?: unknown; message?: string } = {};
  try { raw = JSON.parse(text) as typeof raw; } catch { /* corps non-JSON : traite comme un refus */ }
  const message = typeof raw.message === 'string' ? raw.message : '';
  // Un code faux est une reponse NORMALE du rail, pas une panne : l'acheteur
  // doit pouvoir retaper. On ne jette donc que sur un vrai incident HTTP (5xx),
  // qui lui merite un message different.
  if (res.status >= 500) {
    throw new Error(`Lengopay v2 authenticate ${res.status}: ${text.slice(0, 300)}`);
  }
  const accepted = res.ok && raw.success === true
    && normalizeLengopayStatus(raw.status) !== 'failed';
  return { accepted, message };
}

/** Status body shape assumed identical to v1 ({pay_id, websiteid}) — the v2
 *  doc only mentioned this endpoint in passing, not verified. Safe either
 *  way: normalizeLengopayStatus() defaults anything unrecognized to
 *  'pending', so a wrong assumption here means a slower confirmation (until
 *  the 15-min TTL sweep), never a wrong SUCCESS/FAILED shown to the buyer. */
export async function getPaymentStatusV2(payId: string): Promise<LengopayStatusResponse> {
  const res = await fetchWithTimeout(apiUrl('/api/v2/transaction/status'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ pay_id: payId, websiteid: websiteId() }),
  });
  if (!res.ok) throw new Error(`Lengopay v2 status ${res.status}: ${await res.text()}`);
  const raw = await res.json() as { status?: unknown; pay_id?: string; message?: string };
  return {
    pay_id: raw.pay_id ?? payId,
    status: normalizeLengopayStatus(raw.status),
    message: typeof raw.message === 'string' ? raw.message : '',
  };
}

// ── VERSEMENT (PayOut) ─────────────────────────────────────────────────────
//
// Releve le 2026-10-14 dans le portail marchand, Mode developpeur ->
// « Make payments (Cash Out) ». Cette documentation n'est PAS publique : voir
// `_shared/lengopay-payout.md` pour la transcription complete.
//
// ⚠ NE PAS confondre avec « Cashout » de leur doc publique, qui est un
// ENCAISSEMENT. Le versement, c'est /api/v2/payout/request et rien d'autre.
//
// ⚠⚠ AUCUNE CLE D'IDEMPOTENCE n'existe chez eux. Rien dans la requete ne dit
// « c'est le meme versement que tout a l'heure ». Si cet appel part deux fois,
// RIEN NE LES EMPECHE DE PAYER DEUX FOIS. La protection vit entierement chez
// nous : un seul appel par demande de retrait, sous verrou, AVANT l'appel.
// Cette fonction ne protege de rien — c'est a l'appelant de le faire.

/** Les rails de SORTIE documentes. Plus restreint que l'encaissement. */
export type LengopayPayoutAccount = 'lp-om-gn' | 'lp-momo-gn';

export interface LengopayPayoutRequest {
  /** Montant en GNF. Leur API veut une CHAINE, la conversion est faite ici. */
  amount_minor: number;
  currency: string;
  /** Le numero QUI RECOIT l'argent. */
  account: string;
  type_account: LengopayPayoutAccount;
  /** Doit etre en HTTPS — ils le refusent sinon. */
  callback_url?: string;
}

export interface LengopayPayoutResponse {
  /** « INITIATED » en cas de succes. Le sort reel arrive par le rappel. */
  status: string;
  pay_id: string;
  message: string;
}

export async function requestPayout(
  req: LengopayPayoutRequest,
): Promise<LengopayPayoutResponse> {
  if (!lengopayConfigured()) throw new Error('Lengopay non configure');
  if (req.callback_url && !req.callback_url.startsWith('https://')) {
    // Leur doc l'exige explicitement ; autant echouer ici, clairement, plutot
    // que de recevoir un 400 opaque.
    throw new Error('callback_url doit etre en HTTPS');
  }

  const res = await fetchWithTimeout(apiUrl('/api/v2/payout/request'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      amount: String(req.amount_minor),
      currency: req.currency,
      websiteid: websiteId(),
      type_account: req.type_account,
      account: req.account,
      ...(req.callback_url ? { callback_url: req.callback_url } : {}),
    }),
  });

  // 400 = requete mal formee ou parametre manquant. 401 = jeton invalide.
  if (!res.ok) {
    throw new Error(`Lengopay payout ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const raw = await res.json() as { status?: unknown; pay_id?: string; message?: unknown };
  const payId = typeof raw.pay_id === 'string' ? raw.pay_id : '';
  // `pay_id` n'est present QU'EN CAS DE SUCCES. Sans lui, on ne saurait pas
  // rattacher le rappel a la demande — c'est donc un echec, meme en HTTP 200.
  if (!payId) {
    throw new Error(`Lengopay payout sans pay_id: ${JSON.stringify(raw).slice(0, 300)}`);
  }
  return {
    status: typeof raw.status === 'string' ? raw.status : 'INITIATED',
    pay_id: payId,
    message: typeof raw.message === 'string' ? raw.message : '',
  };
}

/** `toAmount` rend NaN quand il ne sait pas lire ; ici on veut `null`, parce
 *  qu'un montant absent et un montant illisible se traitent pareil : on ne
 *  s'en sert pas. */
function montantOuNull(x: unknown): number | null {
  if (x == null) return null;
  const n = toAmount(x);
  return Number.isFinite(n) ? n : null;
}

/** Statut REEL d'un versement, demande a Lengopay.
 *
 *  C'est la reponse au rappel non signe : leur `callback_url` n'a aucun
 *  en-tete de signature, donc qui connait l'URL peut poster un « SUCCESS ».
 *  On ne croit jamais le contenu du rappel — il sert de SIGNAL pour venir
 *  verifier ici, et c'est cette reponse-la qui fait foi.
 *
 *  POST /api/v2/payout/transactions   { pay_id, websiteid }
 *  -> { status, pay_id, amount, account, date }
 */
export interface LengopayPayoutStatus {
  status: string;        // SUCCESS | FAILED | INITIATED
  pay_id: string;
  amount: number | null;
  account: string | null;
  date: string | null;
}

/** ⚠ LE pay_id N'A PAS LA MEME FORME SELON L'ENDPOINT.
 *
 *  Dans leurs propres exemples, le MEME identifiant s'ecrit :
 *    reponse du versement   « …anUxUG8 »     (sans le = de bourrage base64)
 *    corps du statut        « …anUxUG8= »    (avec)
 *  On essaie donc les deux formes avant de conclure a l'absence. Sans ca, un
 *  versement parfaitement abouti resterait introuvable, et la demande de
 *  retrait bloquee indefiniment. */
function variantesPayId(payId: string): string[] {
  const nu = payId.replace(/=+$/, '');
  const formes = [payId, nu, nu + '='];
  return [...new Set(formes)];
}

export async function getPayoutStatus(payId: string): Promise<LengopayPayoutStatus | null> {
  if (!lengopayConfigured()) throw new Error('Lengopay non configure');

  for (const forme of variantesPayId(payId)) {
    const res = await fetchWithTimeout(apiUrl('/api/v2/payout/transactions'), {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ pay_id: forme, websiteid: websiteId() }),
    });
    // 404 = pas trouve SOUS CETTE FORME : on tente la suivante.
    if (res.status === 404) continue;
    if (!res.ok) {
      throw new Error(`Lengopay payout status ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const raw = await res.json() as Record<string, unknown>;
    const statut = typeof raw.status === 'string' ? raw.status : '';
    if (!statut) continue;
    return {
      status: statut,
      pay_id: typeof raw.pay_id === 'string' ? raw.pay_id : forme,
      amount: montantOuNull(raw.amount),
      // `account` arrive en NOMBRE dans leur exemple (620123456), pas en
      // chaine — un numero guineen tient dans un double, mais on le repasse
      // en texte tout de suite pour ne jamais perdre un zero de tete.
      account: raw.account == null ? null : String(raw.account),
      date: typeof raw.date === 'string' ? raw.date : null,
    };
  }
  return null;
}

/** L'historique des versements, pour le RATTRAPAGE.
 *
 *  Un rappel finit toujours par se perdre. Cette liste permet de comparer ce
 *  que Lengopay a execute a ce que notre base croit, et de recuperer les
 *  versements orphelins — un vendeur paye sans que le systeme le sache.
 *
 *  ⚠ Celui-ci est en v1, pas v2, alors que le statut est en v2. C'est chez eux
 *  que c'est incoherent : ne pas « corriger » l'URL en v2, elle n'existe pas.
 */
export interface LengopayPayoutRow {
  pay_id: string;
  date: string | null;
  amount: number | null;
  account: string | null;
  gateway: string | null;
  status: string;
}

export async function listPayoutTransactions(): Promise<LengopayPayoutRow[]> {
  if (!lengopayConfigured()) throw new Error('Lengopay non configure');
  const res = await fetchWithTimeout(apiUrl('/api/v1/payout/all-transactions'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ websiteid: websiteId() }),
  });
  if (!res.ok) {
    throw new Error(`Lengopay payout list ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const raw = await res.json();
  const lignes = Array.isArray(raw) ? raw : (Array.isArray((raw as { data?: unknown }).data) ? (raw as { data: unknown[] }).data : []);
  return (lignes as Record<string, unknown>[]).map((l) => ({
    pay_id: typeof l.pay_id === 'string' ? l.pay_id : '',
    date: typeof l.date === 'string' ? l.date : null,
    amount: montantOuNull(l.amount),
    account: l.account == null ? null : String(l.account),
    gateway: l.gateway == null ? null : String(l.gateway),
    status: typeof l.status === 'string' ? l.status : '',
  })).filter((l) => l.pay_id);
}
