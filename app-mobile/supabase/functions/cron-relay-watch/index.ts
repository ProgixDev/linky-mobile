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
//
// Destinataires : secret LINKY_OPS_ALERT_EMAIL (adresses séparées par des
// virgules). Envoi par Resend (RESEND_API_KEY + RESEND_FROM, déjà en service
// pour les codes de connexion).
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

async function sendEmail(subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM');
  const to = (Deno.env.get('LINKY_OPS_ALERT_EMAIL') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!key || !from || to.length === 0) {
    console.error('[cron-relay-watch] alerte NON envoyée : RESEND_* ou LINKY_OPS_ALERT_EMAIL manquant');
    return false;
  }
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from,
        to,
        subject,
        html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
          <h2 style="color:#0A5240;margin:0 0 12px">Linky — veille</h2>${html}</div>`,
      }),
    });
    if (!r.ok) {
      console.error('[cron-relay-watch] resend', r.status, (await r.text().catch(() => '')).slice(0, 300));
      return false;
    }
    return true;
  } catch (e) {
    console.error('[cron-relay-watch] resend threw:', e);
    return false;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const expected = Deno.env.get('LINKY_CRON_SECRET') ?? '';
  const provided = req.headers.get('x-cron-secret') ?? '';
  if (!expected || provided !== expected) return json(401, { error: 'unauthorized' });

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
  const { data, error: rpcErr } = await sb.rpc('ops_watch_record', {
    p_name: WATCH,
    p_ok: ok,
    p_error: error,
  });
  if (rpcErr) {
    console.error('[cron-relay-watch] ops_watch_record:', rpcErr);
    return json(500, { error: 'record failed' });
  }
  const verdict = data as Verdict;

  let sent: boolean | null = null;
  if (verdict.alert) {
    const { subject, html } = emailFor(verdict);
    sent = await sendEmail(subject, html);
    if (!sent && verdict.alert !== 'recovered') {
      // Personne n'est prévenu : le passage suivant doit réessayer.
      const { error: e2 } = await sb.rpc('ops_watch_alert_failed', { p_name: WATCH });
      if (e2) console.error('[cron-relay-watch] ops_watch_alert_failed:', e2);
    }
  }
  if (!ok) console.error('[cron-relay-watch] KO', error, 'fail_count', verdict.fail_count);

  return json(200, { ok, relay: health, alert: verdict.alert, sent, fail_count: verdict.fail_count });
});
