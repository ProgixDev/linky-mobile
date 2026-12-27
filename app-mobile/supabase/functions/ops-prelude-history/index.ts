// DIAGNOSTIC DES CODES SMS (2026-12-28) — lecture seule.
//
// Le client ne recevait plus aucun code (7 demandes acceptées par Prelude, 0
// reçue, alors que sa puce reçoit les SMS de l'opérateur). Nos lignes
// otp_codes ne gardent pas l'identifiant Prelude : on interroge donc l'API
// d'historique de Prelude PAR NUMÉRO pour voir, envoi par envoi, le canal, le
// statut (sent / suspected_fraud / rate_limited / in_blocklist…), l'opérateur
// et les évènements de livraison (delivered / undeliverable…).
//
// Défendue par x-cron-secret (comme les crons) : se lance depuis SQL
// (net.http_post), jamais depuis une app. Le numéro complet n'apparaît pas
// dans la réponse (masqué), aucun code non plus (Prelude les masque).
//
// Corps : { "phone": "+224…", "days": 7 }

const PRELUDE = 'https://api.prelude.dev/v2/verification/phone/history';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mask(e164: string): string {
  return e164.length > 7 ? `${e164.slice(0, 7)}…${e164.slice(-2)}` : '…';
}

async function prelude(path: string, key: string): Promise<{ status: number; body: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetch(path, {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      signal: ctrl.signal,
    });
    const text = await r.text();
    let body: unknown = text.slice(0, 500);
    try {
      body = JSON.parse(text);
    } catch { /* garde le texte */ }
    return { status: r.status, body };
  } finally {
    clearTimeout(timer);
  }
}

type Rec = Record<string, unknown>;

Deno.serve(async (req: Request): Promise<Response> => {
  const expected = Deno.env.get('LINKY_CRON_SECRET') ?? '';
  if (!expected || (req.headers.get('x-cron-secret') ?? '') !== expected) {
    return json(401, { error: 'unauthorized' });
  }
  const key = Deno.env.get('PRELUDE_API_KEY');
  if (!key) return json(500, { error: 'PRELUDE_API_KEY absent' });

  const b = (await req.json().catch(() => null)) as { phone?: unknown; days?: unknown } | null;
  const phone = typeof b?.phone === 'string' ? b.phone.trim() : '';
  if (!/^\+\d{8,15}$/.test(phone)) return json(400, { error: 'phone E.164 requis' });
  const days = Math.min(Math.max(Number(b?.days) || 7, 1), 60);

  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const qs = new URLSearchParams({
    phone_number: phone,
    from: from.toISOString(),
    to: to.toISOString(),
    limit: '30',
  });
  const list = await prelude(`${PRELUDE}?${qs}`, key);
  if (list.status !== 200) return json(200, { phone: mask(phone), list_status: list.status, list_body: list.body });

  const items = ((list.body as Rec)?.verifications ?? []) as Rec[];
  const out: Rec[] = [];
  for (const v of items) {
    const id = String(v.id ?? '');
    const detail = id ? await prelude(`${PRELUDE}/${encodeURIComponent(id)}`, key) : null;
    const d = (detail?.status === 200 ? detail.body : null) as Rec | null;
    const events = (((d?.lifecycle as Rec)?.events ?? []) as Rec[]).map((e) => ({
      type: e.type,
      created_at: e.created_at,
      trigger: e.trigger,
      channel: e.channel,
      status: e.status,
      delivery_status: e.delivery_status,
      delivery_events: ((e.delivery_events ?? []) as Rec[]).map((x) => x.status),
      carrier: e.carrier,
    }));
    out.push({
      id,
      created_at: v.created_at,
      status: v.status,
      delivered: v.delivered,
      attempts: v.attempts,
      channels: v.channels,
      phone_number_condition: v.phone_number_condition,
      detail_status: detail?.status,
      carrier: d?.carrier,
      block_reasons: d?.block_reasons,
      undeliverable_route_count: (d?.lifecycle as Rec)?.undeliverable_route_count,
      events,
    });
  }
  return json(200, { phone: mask(phone), from: from.toISOString(), count: out.length, verifications: out });
});
