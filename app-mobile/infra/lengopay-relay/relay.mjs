// Relais à IP fixe pour TOUS les appels à clé Lengopay v3 (2026-12-23/24).
//
// Lengopay refuse tout versement v3 qui ne vient pas d'une IP déclarée dans son
// tableau de bord. Les fonctions Supabase n'ont pas d'IP de sortie fixe ; ce
// serveur, lui, en a une. Il ne fait QU'UNE chose : relayer les appels de
// versement vers Lengopay, tels quels, pour qui connaît le secret.
//
// Garde-fous :
//   - secret partagé (en-tête X-Linky-Relay-Secret), comparaison à temps constant ;
//   - liste blanche de chemins : les points d'API v3 à clé (checkout, payments,
//     payouts, balance) — rien d'autre ne sort d'ici, même avec le secret ;
//   - destination FIGÉE (portal.lengopay.com) : impossible de s'en servir pour
//     joindre un autre hôte ;
//   - aucun corps ni en-tête Authorization n'est journalisé.
//
// Aucune dépendance : Node 18+ suffit. Écoute en local ; Caddy (Caddyfile) pose
// le HTTPS devant. Voir LISEZ-MOI.md.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import dns from 'node:dns';

// IPv4 D'ABORD, ET SEULEMENT LUI. Lengopay (derrière Cloudflare) répond aussi
// en IPv6, et le serveur en a une : Node sortait alors par l'IPv6 — que
// Lengopay ne connaît pas — au lieu de l'IPv4 déclarée (constaté au montage,
// 2026-12-24). Le serveur coupe aussi l'IPv6 (LISEZ-MOI) : deux verrous.
dns.setDefaultResultOrder('ipv4first');

const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.RELAY_SECRET || '';
const UPSTREAM = 'https://portal.lengopay.com';
// Tous les points d'API À CLÉ de la v3 (une fois une IP déclarée chez Lengopay,
// seule elle peut utiliser la clé) — et rien d'autre.
const ALLOWED = new RegExp(
  '^/api/v3/(' +
    'checkout(/status|/transactions)?' +
    '|payments(/finalize|/authenticate|/status)?' +
    '|payouts(/status|/transactions)?' +
    '|balance/[A-Za-z0-9_-]{1,64}' +
  ')$',
);
const MAX_BODY = 64 * 1024;
const TIMEOUT_MS = 15_000;

if (SECRET.length < 32) {
  console.error('RELAY_SECRET absent ou trop court (32 caractères minimum).');
  process.exit(1);
}

function secretOk(got) {
  const a = Buffer.from(String(got || ''));
  const b = Buffer.from(SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const path = (req.url || '').split('?')[0];
  const query = (req.url || '').includes('?') ? req.url.slice(req.url.indexOf('?')) : '';

  if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true });
  if (!secretOk(req.headers['x-linky-relay-secret'])) return send(res, 401, { error: 'relay_secret' });
  if (!ALLOWED.test(path)) return send(res, 404, { error: 'relay_path' });
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'relay_method' });

  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) return send(res, 413, { error: 'relay_body' });
    chunks.push(c);
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const upstream = await fetch(UPSTREAM + path + query, {
      method: req.method,
      headers: {
        'content-type': req.headers['content-type'] || 'application/json',
        accept: req.headers['accept'] || 'application/json',
        authorization: req.headers['authorization'] || '',
      },
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      signal: ctrl.signal,
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') || 'application/json',
    });
    res.end(body);
    console.log(`${new Date().toISOString()} ${req.method} ${path} -> ${upstream.status} ${Date.now() - started}ms`);
  } catch (e) {
    console.log(`${new Date().toISOString()} ${req.method} ${path} -> upstream_error ${e?.name || e}`);
    send(res, 502, { error: 'relay_upstream' });
  } finally {
    clearTimeout(timer);
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`lengopay-relay sur 127.0.0.1:${PORT}`));
