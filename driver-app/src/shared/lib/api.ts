// Thin fetch client for Linky edge functions — this app's ONLY way to call the
// backend. The Linky backend uses a SELF-ROLLED JWT (verify_jwt=false), so we do
// NOT use `supabase.functions.invoke` (that attaches a Supabase Auth token the
// Linky backend can't verify). Instead every call speaks the backend convention:
//   - apikey: <anon> + authorization: Bearer <Linky access token> (or anon when unauthed)
//   - a unique Idempotency-Key per POST (the backend's wrap REQUIRES it)
//   - on a 401 with a token: one silent /session-refresh, then retry once
//   - parse { error: { code, message_fr } } into ApiError on any non-2xx
// Mirrors linky-mobile/driver-app/src/shared/lib/api.ts so both apps stay in lockstep.
import { env } from './env';
import { makeId } from './id';
import { logger } from './logger';
import { session } from './session';

const FN_BASE = `${env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1`;
const ANON_KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export interface ApiErrorBody {
  code: string;
  message_fr: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  message_fr: string;
  constructor(status: number, body: ApiErrorBody) {
    super(body.message_fr || body.code);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code;
    this.message_fr = body.message_fr;
    // Hermes/Babel subclass-of-Error footgun: re-pin the prototype so
    // `instanceof ApiError` and the instance fields survive transpilation.
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

// The backend returns { error: { code, message_fr } }; some layers send it flat.
function parseErrorBody(raw: string): ApiErrorBody | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as { error?: ApiErrorBody; code?: string; message_fr?: string };
    if (j?.error?.code) return j.error;
    if (j?.code) return { code: j.code, message_fr: j.message_fr ?? '' };
    return null;
  } catch {
    return null;
  }
}

/** Pull a user-facing (French) message out of anything thrown by apiPost. */
export function toToastMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.message_fr || fallback;
  if (e && typeof e === 'object') {
    const o = e as { message_fr?: unknown; message?: unknown };
    if (typeof o.message_fr === 'string' && o.message_fr) return o.message_fr;
    if (typeof o.message === 'string' && o.message) return o.message;
  }
  return fallback;
}

interface RefreshResponse {
  access_token: string;
  refresh_token: string;
}

async function callRefresh(refreshToken: string): Promise<RefreshResponse> {
  let res: Response;
  try {
    res = await fetch(`${FN_BASE}/session-refresh`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: ANON_KEY,
        authorization: `Bearer ${ANON_KEY}`,
        'idempotency-key': makeId(),
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    throw new ApiError(0, { code: 'NETWORK_ERROR', message_fr: 'Connexion impossible' });
  }
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    throw new ApiError(
      res.status,
      parseErrorBody(raw) ?? { code: 'REFRESH_FAILED', message_fr: 'Session expirée' },
    );
  }
  return (await res.json()) as RefreshResponse;
}

// Rafraîchissement SÉRIALISÉ — le même que l'app Linky (corrigé là-bas le
// 2026-08-11, jamais reporté ici avant le 2026-12-26).
//
// Le serveur fait TOURNER le jeton de rafraîchissement à chaque usage, et voit
// dans tout jeton déjà tourné qui revient un VOL : il révoque alors TOUTES les
// sessions du compte (Dépose ET Linky). Avant : le jeton était lu par chaque
// appelant AVANT le verrou et écrit APRÈS, donc une requête un peu en retard
// pouvait rejouer l'ancien — d'où des reconnexions par OTP à répétition (client
// 2026-12-26 : « il faut à chaque fois que je me connecte avec le code OTP »).
//   1. le jeton est lu DANS le verrou, au moment de l'envoi ;
//   2. les nouveaux jetons sont écrits DANS le verrou ;
//   3. un rafraîchissement tout juste fait n'est pas refait (les 401 qui
//      arrivent juste après rejouent avec le nouveau jeton d'accès).
let refreshInFlight: Promise<RefreshResponse | null> | null = null;
let lastRefreshAt = 0;
const REFRESH_COOLDOWN_MS = 10_000;

/** Pour les tests seulement : oublie le dernier rafraîchissement. */
export function resetRefreshStateForTests(): void {
  refreshInFlight = null;
  lastRefreshAt = 0;
}

/** Appelé UNIQUEMENT quand le serveur déclare le jeton de rafraîchissement
 *  mort (401). Enregistré par le magasin d'auth, qui repasse à l'écran de
 *  connexion. Un rappel plutôt qu'un import : le magasin importe déjà ce
 *  module. */
let onSessionLost: (() => void) | null = null;
export function setOnSessionLost(cb: (() => void) | null): void {
  onSessionLost = cb;
}

/** `null` : un rafraîchissement vient d'aboutir, le jeton d'accès est neuf. */
export async function refreshTokens(): Promise<RefreshResponse | null> {
  if (!refreshInFlight && Date.now() - lastRefreshAt < REFRESH_COOLDOWN_MS) return null;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const token = await session.getRefreshToken();
      if (!token) {
        throw new ApiError(401, { code: 'NO_REFRESH_TOKEN', message_fr: 'Session expirée' });
      }
      const next = await callRefresh(token);
      await session.set(next);
      lastRefreshAt = Date.now();
      return next;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export interface ApiCallOptions {
  /** Function path, e.g. '/list-livreur-deliveries', '/otp-request'. */
  path: string;
  body?: unknown;
  /** Include the user Bearer token (default true; false for the auth endpoints). */
  authed?: boolean;
  /** Stable key to replay a write idempotently; a fresh uuid is minted otherwise. */
  idempotencyKey?: string;
}

export async function apiPost<T>({
  path,
  body,
  authed = true,
  idempotencyKey,
}: ApiCallOptions): Promise<T> {
  const buildHeaders = async (): Promise<Record<string, string>> => {
    const access = authed ? await session.getAccessToken() : null;
    return {
      'content-type': 'application/json',
      apikey: ANON_KEY,
      authorization: `Bearer ${access ?? ANON_KEY}`,
      'idempotency-key': idempotencyKey ?? makeId(),
    };
  };

  const send = async (headers: Record<string, string>): Promise<Response> => {
    try {
      return await fetch(`${FN_BASE}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body ?? {}),
      });
    } catch {
      // A fetch rejection is a transport failure (no connection / DNS / TLS).
      throw new ApiError(0, { code: 'NETWORK_ERROR', message_fr: 'Connexion impossible' });
    }
  };

  let res = await send(await buildHeaders());

  // 401 avec une session → un rafraîchissement silencieux, puis un seul nouvel
  // essai. La session n'est effacée QUE si le serveur rejette le jeton de
  // rafraîchissement (401) : une coupure réseau ou un 5xx pendant le
  // rafraîchissement ne déconnecte plus le livreur — la requête échoue, la
  // session reste, le prochain appel réessaie.
  if (res.status === 401 && authed && (await session.getRefreshToken())) {
    try {
      await refreshTokens();
      res = await send(await buildHeaders());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await session.clear();
        onSessionLost?.();
      }
    }
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    // Never log the response body verbatim (it can carry tokens); logger redacts,
    // and we only emit the status + path for diagnosis.
    logger.error('[api] non-2xx', path, res.status);
    throw new ApiError(
      res.status,
      parseErrorBody(raw) ?? { code: 'UNKNOWN', message_fr: 'Erreur réseau' },
    );
  }
  return (await res.json()) as T;
}
