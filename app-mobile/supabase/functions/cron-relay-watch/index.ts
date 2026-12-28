// LA VEILLE DU RELAIS LENGOPAY (2026-12-25).
//
// Depuis le 2026-12-24, tout appel Lengopay à clé passe par UN serveur à IP
// fixe (infra/lengopay-relay) : encaissements ET versements. S'il tombe, ou si
// Lengopay refuse la clé ou l'IP, plus rien ne passe — sans que personne le
// sache avant les plaintes des acheteurs.
//
// Toutes les 5 min (pg_cron → kick_relay_watch → ici, défendu par
// x-cron-secret comme les autres crons) :
//   1. un appel RÉEL à clé par le relais : le solde (lecture seule, aucun
//      argent ne bouge) — il prouve d'un coup relais + IP déclarée + clé ;
//   2. en parallèle, GET /health sur le relais, pour dire dans l'alerte si
//      c'est le serveur qui est à terre ou Lengopay qui refuse ;
//   3. ops_watch_record tranche (2 échecs d'affilée, rappel toutes les 3 h,
//      retour à la normale) et on envoie l'e-mail qu'il demande.
// Même passage, mêmes règles d'alerte : retraits en attente (2), codes de
// connexion en rafale (3), paiements bloqués « en attente » (4).
//
// Destinataires : secret LINKY_OPS_ALERT_EMAIL (adresses séparées par des
// virgules). Envoi : voir sendEmail.
import { serviceClient } from '@shared/db.ts';
import { getAccountBalance, lengopayConfigured, relayHealth } from '@shared/lengopay.ts';

const WATCH = 'lengopay_relay';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function fmtUtc(iso: string | null): string {
  if (!iso) return '?';
  const d = new Date(iso);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

interface Verdict {
  alert: 'down' | 'still_down' | 'recovered' | null;
  fail_count: number;
  failing_since: string | null;
  last_error: string | null;
}

function diagnosis(error: string | null): string {
  if (!error) return '';
  if (error.startsWith('relay:')) {
    return 'Le serveur relais ne répond pas (Hetzner « linky-relay », 178.104.204.250). '
      + 'Vérifier qu’il est allumé dans la console Hetzner, puis les services '
      + '« lengopay-relay » et « caddy » (systemctl status).';
  }
  if (/HTTP_40[13]/.test(error)) {
    return 'Le relais répond, mais Lengopay refuse l’appel (clé v3 ou IP autorisée). '
      + 'Vérifier dans le tableau de bord Lengo Pay → Mode développeur : la clé v3 '
      + 'et l’IP 178.104.204.250 dans « IP autorisées ».';
  }
  return 'Le relais répond, mais l’appel à Lengopay échoue (panne ou lenteur chez Lengopay ?).';
}

function emailFor(v: Verdict): { subject: string; html: string } {
  const since = fmtUtc(v.failing_since);
  if (v.alert === 'recovered') {
    return {
      subject: 'Linky — paiements Lengopay rétablis',
      html: `<p>Le relais Lengopay répond de nouveau normalement : encaissements et versements repassent.</p>
        <p style="color:#666">Les paiements lancés pendant la panne ont échoué côté acheteur ; les retraits approuvés repartiront au prochain passage.</p>`,
    };
  }
  const prefix = v.alert === 'still_down' ? 'TOUJOURS EN PANNE — ' : '';
  return {
    subject: `${prefix}Linky — paiements Lengopay en panne depuis ${since}`,
    html: `<p><strong>Les paiements Orange Money / MTN / Kulu / PayCard et les versements aux vendeurs et livreurs ne passent plus.</strong></p>
      <p>Depuis : ${escapeHtml(since)} (${v.fail_count} contrôles ratés d’affilée, toutes les 5 min).<br>
      Erreur : <code>${escapeHtml(v.last_error ?? '?')}</code></p>
      <p>${escapeHtml(diagnosis(v.last_error))}</p>
      <p style="color:#666">Dernier recours (contourne le relais, mais les versements seront refusés par Lengopay tant que l’IP est exigée) : retirer le secret LINKY_LENGOPAY_RELAY_URL, PUIS l’IP chez Lengopay. Un rappel part toutes les 3 h tant que la panne dure, et un e-mail au retour à la normale.</p>`,
  };
}

// Même chemin que export-my-data : Resend quand RESEND_API_KEY ET RESEND_FROM
// sont posés (RESEND_FROM ne l'est pas au 2026-12-25), sinon le relais e-mail
// de la page d'accueil (Vercel → Gmail), déjà prouvé pour les codes de
// connexion. Il ne prend qu'un destinataire par appel. L'alerte compte comme
// partie dès qu'UNE adresse l'a reçue : réessayer renverrait un doublon aux
// autres.
async function sendEmail(subject: string, html: string): Promise<boolean> {
  const to = (Deno.env.get('LINKY_OPS_ALERT_EMAIL') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (to.length === 0) {
    console.error('[cron-relay-watch] alerte NON envoyée : LINKY_OPS_ALERT_EMAIL manquant');
    return false;
  }
  const body = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
    <h2 style="color:#0A5240;margin:0 0 12px">Linky — veille</h2>${html}</div>`;

  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM');
  if (key && from) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ from, to, subject, html: body }),
      });
      if (r.ok) return true;
      console.error('[cron-relay-watch] resend', r.status, (await r.text().catch(() => '')).slice(0, 300));
    } catch (e) {
      console.error('[cron-relay-watch] resend threw:', e);
    }
    // On retombe sur le relais e-mail : une alerte vaut bien un second chemin.
  }

  const landing = Deno.env.get('LANDING_OTP_URL');
  const secret = Deno.env.get('OTP_EMAIL_SECRET');
  if (!landing || !secret) {
    console.error('[cron-relay-watch] alerte NON envoyée : ni Resend ni LANDING_OTP_URL/OTP_EMAIL_SECRET');
    return false;
  }
  let delivered = 0;
  for (const addr of to) {
    try {
      const r = await fetch(`${landing.replace(/\/+$/, '')}/api/send-mail`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-otp-secret': secret },
        body: JSON.stringify({ to: addr, subject, html: body }),
      });
      if (r.ok) delivered++;
      else console.error('[cron-relay-watch] send-mail', r.status, (await r.text().catch(() => '')).slice(0, 200));
    } catch (e) {
      console.error('[cron-relay-watch] send-mail threw:', e);
    }
  }
  return delivered > 0;
}


// ── 3. CODES DE CONNEXION EN RAFALE ─────────────────────────────────────────
// Client 2026-12-28 : « si quelqu'un envoie beaucoup de demandes, envoie une
// alerte ». Le cas d'Abdoul (10 codes en 2 jours, aucun reçu, puis Prelude qui
// bloque le numéro) n'a été connu que par sa plainte. Un numéro qui demande au
// moins OTP_BURST codes en OTP_WINDOW_H heures sans JAMAIS se connecter, c'est
// soit un livreur bloqué (SMS non livré), soit un abus (pompage de SMS).
const OTP_WATCH = 'otp_burst';
const OTP_BURST = 4;
const OTP_WINDOW_H = 2;

interface OtpBurst {
  target: string;
  n: number;
  first: string;
  last: string;
  who: string | null;
}

/** null si la lecture échoue : on ne conclut rien d'une erreur. */
async function otpBursts(sb: ReturnType<typeof serviceClient>): Promise<OtpBurst[] | null> {
  const since = new Date(Date.now() - OTP_WINDOW_H * 3_600_000).toISOString();
  const { data, error } = await sb
    .from('otp_codes')
    .select('target, created_at, consumed_at')
    .eq('channel', 'phone')
    .gt('created_at', since)
    .limit(1000);
  if (error) {
    console.error('[cron-relay-watch] otp_codes:', error);
    return null;
  }
  const by = new Map<string, { n: number; used: boolean; first: string; last: string }>();
  for (const r of (data ?? []) as { target: string; created_at: string; consumed_at: string | null }[]) {
    const g = by.get(r.target) ?? { n: 0, used: false, first: r.created_at, last: r.created_at };
    g.n++;
    g.used ||= !!r.consumed_at;
    if (r.created_at < g.first) g.first = r.created_at;
    if (r.created_at > g.last) g.last = r.created_at;
    by.set(r.target, g);
  }
  const out: OtpBurst[] = [];
  for (const [target, g] of by) {
    if (g.n < OTP_BURST || g.used) continue;
    // À qui appartient ce numéro ? Un compte connu = sans doute bloqué ; un
    // inconnu qui insiste = peut-être un abus.
    const { data: ph } = await sb.from('phones').select('user_id').eq('e164', target).limit(1).maybeSingle();
    let who: string | null = null;
    if (ph?.user_id) {
      const { data: u } = await sb.from('users').select('display_name, roles').eq('id', ph.user_id).maybeSingle();
      const roles = Array.isArray(u?.roles) ? (u!.roles as string[]).join(', ') : '';
      who = `${(u?.display_name as string | null) ?? 'compte sans nom'}${roles ? ` (${roles})` : ''}`;
    }
    out.push({ target, n: g.n, first: g.first, last: g.last, who });
  }
  return out;
}

function maskPhone(e164: string): string {
  return e164.length > 7 ? `${e164.slice(0, 7)}…${e164.slice(-2)}` : '…';
}

function otpEmail(v: Verdict, rows: OtpBurst[]): { subject: string; html: string } {
  if (v.alert === 'recovered') {
    return {
      subject: 'Linky — plus de rafale de codes de connexion',
      html: '<p>Plus aucun numéro ne demande de codes en boucle sans se connecter.</p>',
    };
  }
  const lines = rows.slice(0, 10).map((r) =>
    `<li><strong>${escapeHtml(maskPhone(r.target))}</strong> — ${r.n} codes entre ${escapeHtml(fmtUtc(r.first))} et ${escapeHtml(fmtUtc(r.last))}, aucune connexion — ${escapeHtml(r.who ?? 'numéro inconnu (aucun compte)')}</li>`,
  ).join('');
  const prefix = v.alert === 'still_down' ? 'TOUJOURS — ' : '';
  return {
    subject: `${prefix}Linky — ${rows.length} numéro(s) demandent des codes en boucle`,
    html: `<p><strong>Ces numéros ont demandé au moins ${OTP_BURST} codes en ${OTP_WINDOW_H} h sans réussir à se connecter :</strong></p>
      <ul>${lines}</ul>
      <p><strong>Compte connu</strong> (livreur, client) : le code n'arrive sans doute pas. Regarder le tableau de bord Prelude (Logs) ; si le numéro est bloqué pour « repeated_attempts », l'ajouter à la liste blanche (Verify → Configure → Numbers) et lui demander de n'essayer qu'une fois.</p>
      <p><strong>Numéro inconnu</strong> qui insiste : possible abus (pompage de SMS) — le laisser bloqué.</p>
      <p style="color:#666">Rappel toutes les 3 h tant que ça dure, et un e-mail quand c'est fini.</p>`,
  };
}

const WITHDRAWALS_WATCH = 'withdrawals_waiting';
const WAIT_MINUTES = 60;

interface WaitingRow {
  id: string;
  amount_minor: number;
  currency: string;
  created_at: string;
  payout_status: string | null;
  payout_error: string | null;
}

/** Les retraits approuvés depuis plus d'une heure et toujours pas payés.
 *  `null` si la lecture échoue : on ne conclut rien d'une erreur. */
async function waitingWithdrawals(sb: ReturnType<typeof serviceClient>): Promise<WaitingRow[] | null> {
  const before = new Date(Date.now() - WAIT_MINUTES * 60_000).toISOString();
  const { data, error } = await sb
    .from('withdrawal_requests')
    .select('id, amount_minor, currency, created_at, payout_status, payout_error')
    .eq('status', 'approved')
    .lt('created_at', before)
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) {
    console.error('[cron-relay-watch] withdrawal_requests:', error);
    return null;
  }
  return (data ?? []) as WaitingRow[];
}

function withdrawalsEmail(v: Verdict, rows: WaitingRow[]): { subject: string; html: string } {
  if (v.alert === 'recovered') {
    return {
      subject: 'Linky — plus aucun retrait en attente',
      html: '<p>Tous les retraits en attente sont partis (ou ont été traités dans la console).</p>',
    };
  }
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0) + Number(r.amount_minor));
  const total = [...totals].map(([c, n]) => `${n.toLocaleString('fr-FR')} ${c}`).join(' + ');
  const lines = rows.slice(0, 10).map((r) => {
    const why = r.payout_error ?? (r.payout_status ? `versement ${r.payout_status}` : 'pas encore versé');
    return `<li>${escapeHtml(fmtUtc(r.created_at))} — ${Number(r.amount_minor).toLocaleString('fr-FR')} ${escapeHtml(r.currency)} — <code>${escapeHtml(why.slice(0, 160))}</code></li>`;
  }).join('');
  const prefix = v.alert === 'still_down' ? 'TOUJOURS — ' : '';
  return {
    subject: `${prefix}Linky — ${rows.length} retrait(s) en attente depuis plus d’une heure`,
    html: `<p><strong>${rows.length} retrait(s) approuvé(s) n’ont pas été versés</strong> (total ${escapeHtml(total)}). Les vendeurs attendent leur argent, les fonds sont retenus.</p>
      <ul>${lines}</ul>
      <p>À faire : console admin → Retraits. Si le motif est « Caisse Pay Out insuffisante », alimenter la caisse de versement chez Lengo Pay puis cliquer « Verser » ; sinon « Virer à la main ».</p>
      <p style="color:#666">Rappel toutes les 3 h tant qu’il en reste, et un e-mail quand la file est vide.</p>`,
  };
}

// ── 4. PAIEMENTS BLOQUÉS « EN ATTENTE » (2026-12-28) ─────────────────────────
// La fenêtre de paiement Lengopay est de 20 min ; passé ce délai, les balayages
// expire_stale_*_intents ferment le paiement. SAUF quand le dernier contrôle de
// statut chez Lengopay a échoué (last_error_code posé) : on ne sait alors pas si
// l'argent est arrivé, et le balayage s'abstient — à raison, mais pour toujours,
// et sans prévenir personne. Trouvé le 2026-12-28 : deux paiements de réservation
// « pending » depuis le 2026-09-08. Une commande dans ce cas reste « placed »
// indéfiniment. On ne tranche rien ici (l'argent est peut-être arrivé) : on
// prévient.
const STUCK_WATCH = 'payments_stuck';
const STUCK_MINUTES = 60;

interface StuckRow {
  id: string;
  rail_intent_id: string | null;
  method: string | null;
  amount_minor: number;
  currency: string;
  created_at: string;
  last_error_code: string | null;
  order_id: string | null;
  batch_id: string | null;
  booking_id: string | null;
  boost_id: string | null;
}

/** null si la lecture échoue : on ne conclut rien d'une erreur. */
async function stuckPayments(sb: ReturnType<typeof serviceClient>): Promise<StuckRow[] | null> {
  const before = new Date(Date.now() - STUCK_MINUTES * 60_000).toISOString();
  const { data, error } = await sb
    .from('payment_intents')
    .select('id, rail_intent_id, method, amount_minor, currency, created_at, last_error_code, order_id, batch_id, booking_id, boost_id')
    .eq('rail', 'lengopay')
    .eq('status', 'pending')
    .lt('created_at', before)
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) {
    console.error('[cron-relay-watch] payment_intents:', error);
    return null;
  }
  return (data ?? []) as StuckRow[];
}

function stuckKind(r: StuckRow): string {
  if (r.booking_id) return 'réservation';
  if (r.boost_id) return 'boost';
  if (r.batch_id) return 'panier';
  return 'commande';
}

function stuckEmail(v: Verdict, rows: StuckRow[]): { subject: string; html: string } {
  if (v.alert === 'recovered') {
    return {
      subject: 'Linky — plus aucun paiement bloqué en attente',
      html: '<p>Tous les paiements Lengopay en attente ont été tranchés.</p>',
    };
  }
  const lines = rows.slice(0, 10).map((r) =>
    `<li>${escapeHtml(fmtUtc(r.created_at))} — ${escapeHtml(stuckKind(r))}, ${escapeHtml(r.method ?? '?')}, ${Number(r.amount_minor).toLocaleString('fr-FR')} ${escapeHtml(r.currency)} — Lengopay <code>${escapeHtml(r.rail_intent_id ?? '?')}</code>${r.last_error_code ? ` — dernier contrôle : <code>${escapeHtml(r.last_error_code)}</code>` : ''}</li>`,
  ).join('');
  const prefix = v.alert === 'still_down' ? 'TOUJOURS — ' : '';
  return {
    subject: `${prefix}Linky — ${rows.length} paiement(s) bloqué(s) « en attente »`,
    html: `<p><strong>${rows.length} paiement(s) Lengopay sont « en attente » depuis plus d’une heure</strong> (la fenêtre normale est de 20 min). Le dernier contrôle chez Lengopay a échoué : on ne sait pas si l’acheteur a été débité, donc rien n’est fermé automatiquement.</p>
      <ul>${lines}</ul>
      <p>À faire : chercher l’identifiant Lengopay dans le tableau de bord Lengo Pay (Transactions). <strong>Payé</strong> : la commande doit être confirmée à la main. <strong>Pas payé</strong> : le paiement peut être passé en expiré. Dans les deux cas, prévenir le développeur.</p>
      <p style="color:#666">Rappel toutes les 3 h tant qu’il en reste, et un e-mail quand c’est réglé.</p>`,
  };
}

/** Note le contrôle et envoie l'e-mail qu'ops_watch_record demande. */
async function record(
  sb: ReturnType<typeof serviceClient>,
  name: string,
  ok: boolean,
  error: string | null,
  mail: (v: Verdict) => { subject: string; html: string },
): Promise<(Verdict & { sent: boolean | null }) | null> {
  const { data, error: rpcErr } = await sb.rpc('ops_watch_record', { p_name: name, p_ok: ok, p_error: error });
  if (rpcErr) {
    console.error('[cron-relay-watch] ops_watch_record', name, rpcErr);
    return null;
  }
  const v = data as Verdict;
  let sent: boolean | null = null;
  if (v.alert) {
    const { subject, html } = mail(v);
    sent = await sendEmail(subject, html);
    if (!sent && v.alert !== 'recovered') {
      // Personne n'est prévenu : le passage suivant doit réessayer.
      const { error: e2 } = await sb.rpc('ops_watch_alert_failed', { p_name: name });
      if (e2) console.error('[cron-relay-watch] ops_watch_alert_failed:', e2);
    }
  }
  return { ...v, sent };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const expected = Deno.env.get('LINKY_CRON_SECRET') ?? '';
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!expected || provided !== expected) return json(401, { error: 'unauthorized' });

  // Essai à blanc de la chaîne d'alerte : prouver qu'un e-mail ARRIVE sans
  // attendre une vraie panne. Même porte (x-cron-secret).
  const payload = await req.json().catch(() => null) as { test?: unknown } | null;
  if (payload?.test === true) {
    const sent = await sendEmail(
      'Linky — essai de la veille des paiements',
      '<p>Ceci est un essai : la veille du relais Lengopay est en service et ses alertes arrivent bien ici. Rien à faire.</p>',
    );
    return json(sent ? 200 : 502, { test: true, sent });
  }

  if (!lengopayConfigured()) return json(200, { skipped: 'lengopay not configured' });

  const [health, balance] = await Promise.all([relayHealth(), getAccountBalance()]);
  const ok = balance.available;
  // L'erreur la plus parlante d'abord : un relais muet explique tout le reste.
  const error = ok
    ? null
    : health && !health.ok
      ? `relay:${health.reason ?? 'DOWN'} / lengopay:${balance.reason ?? '?'}`
      : `lengopay:${balance.reason ?? '?'}`;

  const sb = serviceClient();
  const relay = await record(sb, WATCH, ok, error, emailFor);
  if (!ok) console.error('[cron-relay-watch] KO', error, 'fail_count', relay?.fail_count);

  // ── 2. RETRAITS EN ATTENTE ─────────────────────────────────────────────
  // Un retrait « approved » est censé partir tout seul (LINKY_AUTO_PAYOUT) ou
  // être versé depuis la console. Quand l'automatisme bute (caisse Pay Out
  // insuffisante, IP refusée, numéro inutilisable…), la demande attend en
  // silence, fonds retenus, et le vendeur ne voit rien venir. Déjà arrivé :
  // « Caisse Pay Out insuffisante » et « Payouts require an IP whitelist ».
  const waiting = await waitingWithdrawals(sb);
  const wd = waiting
    ? await record(
      sb,
      WITHDRAWALS_WATCH,
      waiting.length === 0,
      waiting.length ? `${waiting.length} retrait(s) en attente` : null,
      (v) => withdrawalsEmail(v, waiting),
    )
    : null;

  // ── 3. CODES EN RAFALE (client 2026-12-28) ─────────────────────────────
  const bursts = await otpBursts(sb);
  const ob = bursts
    ? await record(
      sb,
      OTP_WATCH,
      bursts.length === 0,
      bursts.length ? `${bursts.length} numéro(s) en rafale` : null,
      (v) => otpEmail(v, bursts),
    )
    : null;

  // ── 4. PAIEMENTS BLOQUÉS EN ATTENTE (2026-12-28) ───────────────────────
  const stuck = await stuckPayments(sb);
  const sp = stuck
    ? await record(
      sb,
      STUCK_WATCH,
      stuck.length === 0,
      stuck.length ? `${stuck.length} paiement(s) bloqué(s)` : null,
      (v) => stuckEmail(v, stuck),
    )
    : null;

  return json(200, {
    ok,
    relay: health,
    alert: relay?.alert ?? null,
    sent: relay?.sent ?? null,
    fail_count: relay?.fail_count ?? null,
    withdrawals_waiting: waiting?.length ?? null,
    withdrawals_alert: wd?.alert ?? null,
    otp_bursts: bursts?.length ?? null,
    otp_alert: ob?.alert ?? null,
    payments_stuck: stuck?.length ?? null,
    stuck_alert: sp?.alert ?? null,
  });
});
