// CODE DE SECOURS DU SUPPORT (2026-12-28).
//
// Quand le SMS n'arrive pas (Orange Guinée a refusé TOUS les SMS Prelude vers
// le numéro du client du 26 au 28/12), un livreur reste dehors : Dépose ne se
// connecte plus que par téléphone. Ce geste de support débloque UNE demande :
//
//   1. la personne appuie sur « Recevoir le code » dans l'app → une ligne
//      otp_codes est créée, l'app garde son otp_id ;
//   2. le support appelle cette fonction avec le numéro → la DERNIÈRE demande
//      non utilisée de ce numéro (moins de 15 min) reçoit l'empreinte d'un code
//      tiré ici, valable 10 min, tentatives remises à zéro ;
//   3. le support transmet le code (WhatsApp, appel) ; la personne le tape.
//
// La vérification n'est PAS touchée : otp-verify suit son chemin normal
// (empreinte HMAC locale, usage unique, expiration, plafond de tentatives).
// Défendue par x-cron-secret : se lance depuis SQL, jamais depuis une app.
//
// Corps : { "phone": "+224…" }
import { serviceClient } from '@shared/db.ts';
import { hmacHex } from '@shared/hmac.ts';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function sixDigits(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(100000 + (a[0] % 900000));
}

Deno.serve(async (req: Request): Promise<Response> => {
  const expected = Deno.env.get('LINKY_CRON_SECRET') ?? '';
  if (!expected || (req.headers.get('x-cron-secret') ?? '') !== expected) {
    return json(401, { error: 'unauthorized' });
  }
  const hmacSecret = Deno.env.get('LINKY_OTP_HMAC_SECRET');
  if (!hmacSecret) return json(500, { error: 'LINKY_OTP_HMAC_SECRET absent' });

  const b = (await req.json().catch(() => null)) as { phone?: unknown } | null;
  const phone = typeof b?.phone === 'string' ? b.phone.trim() : '';
  if (!/^\+\d{8,15}$/.test(phone)) return json(400, { error: 'phone E.164 requis' });

  const sb = serviceClient();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: row, error } = await sb
    .from('otp_codes')
    .select('id, created_at, purpose')
    .eq('channel', 'phone')
    .eq('target', phone)
    .is('consumed_at', null)
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return json(500, { error: 'lecture otp_codes', detail: error.message });
  if (!row) {
    return json(404, {
      error: 'aucune demande récente pour ce numéro : la personne doit d’abord appuyer sur « Recevoir le code »',
    });
  }

  const code = sixDigits();
  const expires_at = new Date(Date.now() + 10 * 60_000).toISOString();
  const { error: eUp } = await sb
    .from('otp_codes')
    .update({ code_hash: await hmacHex(hmacSecret, `${phone}:${code}`), expires_at, attempts: 0 })
    .eq('id', row.id)
    .is('consumed_at', null);
  if (eUp) return json(500, { error: 'mise à jour', detail: eUp.message });

  console.log('[ops-otp-override] code de secours posé', { otp_id: row.id, purpose: row.purpose });
  return json(200, { otp_id: row.id, requested_at: row.created_at, purpose: row.purpose, code, expires_at });
});
