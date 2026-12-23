import { makePost } from '@shared/wrap.ts';
import { throwApi } from '@shared/errors.ts';
import { requireUser } from '@shared/auth.ts';
import { payWithdrawal } from '@shared/withdrawal-payout-core.ts';
import { lengopayConfigured } from '@shared/lengopay.ts';

interface Body { currency: 'GNF' | 'EUR'; amount_minor: number; destination: string }

/**
 * OU ENVOYER L'ARGENT — desormais OBLIGATOIRE.
 *
 * ┌─ POURQUOI CE DURCISSEMENT ──────────────────────────────────────────────┐
 * Le paiement est MANUEL : un administrateur lit la demande, envoie le
 * transfert mobile money depuis son propre telephone, puis revient la marquer
 * payee. Une demande sans destination est donc litteralement impayable — elle
 * s'assoit dans la file et il faut retrouver le vendeur pour lui demander son
 * numero.
 *
 * `destination` etait OPTIONNELLE et non validee (chaine libre <= 128). L'app
 * en envoie une depuis le 2026-06-15 (`${operateur} — ${numero}`), donc tous
 * les binaires en circulation sont couverts ; seul un appel forge pouvait
 * creer une demande vide. On ferme la porte plutot que de compter dessus.
 *
 * ON NE VALIDE PAS LE FORMAT, on valide qu'un NUMERO est la : huit chiffres au
 * moins. Exiger « Orange Money — 6XX XX XX XX » au caractere pres casserait le
 * jour ou le libelle d'un operateur change, et n'apporterait rien de plus —
 * c'est le numero qui rend la demande payable, pas sa mise en forme.
 * └─────────────────────────────────────────────────────────────────────────┘
 */
function hasPayableDestination(x: unknown): boolean {
  if (typeof x !== 'string') return false;
  const d = x.trim();
  if (d.length < 6 || d.length > 128) return false;
  return (d.match(/\d/g) ?? []).length >= 8;
}

function valid(b: unknown): b is Body {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as Body;
  return (x.currency === 'GNF' || x.currency === 'EUR')
    && typeof x.amount_minor === 'number' && Number.isInteger(x.amount_minor) && x.amount_minor > 0
    && x.amount_minor <= 100_000_000_000
    && hasPayableDestination(x.destination);
}

// LA DEMANDE EST VALIDEE ET LES FONDS SONT RETENUS, EN UN SEUL GESTE.
//
// ┌─ POURQUOI CETTE FONCTION NE FAIT PLUS RIEN ELLE-MEME ───────────────────┐
// Elle lisait le solde, le comparait, puis inserait la ligne — trois gestes
// separes, sans verrou. Deux demandes simultanees lisaient donc le MEME solde
// et passaient toutes les deux. Et rien n'etait retenu : le debit n'avait lieu
// que lorsque l'administrateur cochait " paye ", c'est-a-dire APRES avoir
// envoye l'argent pour de vrai. Entre les deux, le vendeur pouvait depenser
// son solde, et la perte etait pour Linky.
//
// `request_withdrawal` fait les trois sous un `for update` sur le portefeuille,
// pose la demande en `approved` et ecrit la retenue dans le meme mouvement.
// C'est ce qui permet au back-office de n'etre plus qu'un tableau de suivi
// (demande du client, 2026-09-28) : il n'a plus a decider, seulement a envoyer
// l'argent et a le confirmer.
//
// ⚠️ Le VIREMENT reste manuel, et ce n'est pas un oubli : il faudrait une API
// de decaissement, et Lengopay n'expose que de l'encaissement (mesure du
// 2026-09-28, dix-sept routes, toutes entrantes).
// └─────────────────────────────────────────────────────────────────────────┘
Deno.serve(makePost<Body>(
  '/v1/wallet/withdraw-request',
  valid,
  async ({ sb, body, req }) => {
    const userId = await requireUser(req);
    // LES DEUX CAISSES (2026-10-28). Appeler `request_withdrawal` avec 'seller'
    // en dur ignorait la caisse Immo : le client voyait 57 400 au Portefeuille
    // et ne pouvait retirer que 18 400, et un agent sans caisse Vendeur ne
    // pouvait rien retirer du tout. `request_withdrawal_total` prend le Vendeur
    // d'abord, l'Immo complete, et pose UNE demande par caisse dans la meme
    // transaction — la retenue, le rejet, l'annulation et le versement restent
    // ceux d'une demande ordinaire.
    const { data, error } = await sb.rpc('request_withdrawal_total', {
      p_user_id:      userId,
      p_currency:     body.currency,
      p_amount_minor: body.amount_minor,
      p_destination:  body.destination.trim(),
    });
    if (error) {
      const msg = (error as { message?: string } | null)?.message ?? '';
      console.error('[wallet-withdraw-request] rpc error:', error);
      if (msg.includes('insufficient_funds')) {
        throwApi('INSUFFICIENT_FUNDS', 400, 'Solde insuffisant pour ce retrait.');
      }
      if (msg.includes('destination_required')) {
        throwApi('DESTINATION_REQUIRED', 400, 'Indique le numéro qui doit recevoir l\'argent.');
      }
      if (msg.includes('invalid_amount')) {
        throwApi('INVALID_AMOUNT', 400, 'Montant invalide.');
      }
      if (msg.includes('invalid_currency') || msg.includes('invalid_wallet_kind')) {
        throwApi('INVALID_BODY', 400, 'Corps invalide');
      }
      throwApi('INTERNAL_ERROR', 500, 'Erreur base de données');
    }
    const rows = (Array.isArray(data) ? data : data ? [data] : []) as Record<string, unknown>[];
    if (rows.length === 0) {
      console.error('[wallet-withdraw-request] rpc returned no row');
      throwApi('INTERNAL_ERROR', 500, 'Erreur base de données');
    }
    const shape = (row: Record<string, unknown>) => ({
      id: row.id,
      currency: row.currency,
      amount_minor: row.amount_minor,
      status: row.status,
      destination: row.destination,
      wallet_kind: row.wallet_kind,
      created_at: row.created_at,
    });
    // `withdrawal` garde la forme d'avant (les binaires deja installes la
    // lisent) ; `withdrawals` porte une ligne par caisse touchee.

    // ── VERSEMENT AUTOMATIQUE (client 2026-12-23) ─────────────────────────
    // La demande est validée et les fonds sont RETENUS. Si l'automatisme est
    // allumé et que le montant reste sous les plafonds, on verse tout de suite
    // par Lengopay — même cœur que le bouton « Verser » de la console. Tout
    // refus (plafond, destination illisible, caisse Pay Out vide, Lengopay qui
    // dit non) laisse simplement la demande dans la file de la console :
    // l'argent reste retenu, rien n'est perdu, un humain reprend.
    const auto: Record<string, string> = {};
    if (await autoPayoutAllowed(sb, userId, body)) {
      for (const r of rows) {
        const id = String(r.id);
        try {
          const res = await payWithdrawal(sb, id, 'wallet-withdraw-request:auto');
          auto[id] = res.ok ? 'sent' : res.code;
        } catch (e) {
          console.error('[wallet-withdraw-request] auto payout threw:', e);
          auto[id] = 'ERROR';
        }
      }
    }

    return {
      body: {
        withdrawal: shape(rows[0]),
        withdrawals: rows.map(shape),
        auto_payout: auto,
      },
    };
  },
));

/**
 * L'AUTOMATISME ET SES PLAFONDS. Éteint par défaut : il ne s'allume qu'avec
 * LINKY_AUTO_PAYOUT=1, une fois le relais à IP fixe en place (sans lui Lengopay
 * refuse tout versement v3). Les plafonds bornent ce qu'un compte volé pourrait
 * vider sans regard humain ; au-delà, la demande attend la console.
 *   LINKY_AUTO_PAYOUT_MAX_GNF    par demande         (défaut 2 000 000)
 *   LINKY_AUTO_PAYOUT_DAILY_GNF  par vendeur, 24 h   (défaut 5 000 000)
 */
async function autoPayoutAllowed(
  sb: Parameters<typeof payWithdrawal>[0],
  userId: string,
  body: Body,
): Promise<boolean> {
  if (Deno.env.get('LINKY_AUTO_PAYOUT') !== '1') return false;
  if (body.currency !== 'GNF' || !lengopayConfigured()) return false;
  const maxOne = Number(Deno.env.get('LINKY_AUTO_PAYOUT_MAX_GNF') ?? 2_000_000);
  const maxDay = Number(Deno.env.get('LINKY_AUTO_PAYOUT_DAILY_GNF') ?? 5_000_000);
  if (!(body.amount_minor <= maxOne)) return false;
  // Ce qui est DÉJÀ parti (ou réservé) pour ce vendeur depuis 24 h.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await sb
    .from('withdrawal_requests')
    .select('amount_minor')
    .eq('user_id', userId)
    .gte('payout_claimed_at', since);
  if (error) {
    console.error('[wallet-withdraw-request] daily cap read failed — pas d’automatisme:', error);
    return false;
  }
  const already = ((data as { amount_minor: number | string }[] | null) ?? [])
    .reduce((n, r) => n + Number(r.amount_minor), 0);
  return already + body.amount_minor <= maxDay;
}
