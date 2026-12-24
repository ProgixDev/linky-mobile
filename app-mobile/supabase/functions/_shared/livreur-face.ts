// Courier face photos (livreur_applications.id_photo_url) live in the PRIVATE
// bucket `livreur-faces`, never in the public `avatars` bucket: the photo is
// given to Linky for vetting, not chosen to be shown, and next to the name +
// phone in the console it is identity data. storage.objects carries no policy,
// so only the service role reaches the bucket.
//
// Stored value: the bucket's NON-public object URL
//   <SUPABASE_URL>/storage/v1/object/livreur-faces/faces/<user_id>/<file>
// It opens nothing on its own (that endpoint wants the service key). Every
// endpoint that hands the field to a client swaps it for a short-lived signed
// URL (signFaceUrl / signFaceUrls). Kept URL-shaped so the column, the console's
// https-only link guard and old Dépose builds keep working unchanged.
//
// Legacy: before 2026-12-24 Dépose uploaded the face to the public `avatars`
// bucket and sent its public URL. livreur-apply still accepts such a URL from
// an old build, but only for the caller's OWN folder, and moves the file into
// the private bucket before storing anything (adoptLegacyFace).
import type { SupabaseClient } from '@shared/db.ts';

export const FACE_BUCKET = 'livreur-faces';
export const FACE_FOLDER = 'faces';
export const FACE_SIGN_TTL_S = 3600;

const FILE_RE = '[A-Za-z0-9][A-Za-z0-9._-]{0,119}';
const UUID_RE = '[0-9a-fA-F-]{36}';

function baseUrl(): string {
  const u = Deno.env.get('SUPABASE_URL');
  if (!u) throw new Error('SUPABASE_URL missing');
  return u.replace(/\/+$/, '');
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Stored reference for an object path inside the private bucket. */
export function faceRef(path: string): string {
  return `${baseUrl()}/storage/v1/object/${FACE_BUCKET}/${path}`;
}

/** Object path (faces/<uid>/<file>) if `stored` is one of our private refs, else null. */
export function facePathOf(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const re = new RegExp(
    `^${escapeRe(baseUrl())}/storage/v1/object/${FACE_BUCKET}/(${FACE_FOLDER}/${UUID_RE}/${FILE_RE})$`,
  );
  return re.exec(stored)?.[1] ?? null;
}

/** Path inside `avatars` if `url` is a legacy public face upload in `userId`'s own folder. */
export function legacyAvatarPathOf(url: string, userId: string): string | null {
  const re = new RegExp(
    `^${escapeRe(baseUrl())}/storage/v1/object/public/avatars/(avatars/${escapeRe(userId)}/${FILE_RE})$`,
  );
  return re.exec(url)?.[1] ?? null;
}

/**
 * Value a client may see for a stored id_photo_url: a signed URL valid
 * FACE_SIGN_TTL_S for a private ref, null if signing fails (the photo is then
 * just not shown), anything else unchanged (a not-yet-migrated legacy URL).
 */
export async function signFaceUrl(sb: SupabaseClient, stored: string | null | undefined): Promise<string | null> {
  if (!stored) return null;
  const path = facePathOf(stored);
  if (!path) return stored;
  const { data, error } = await sb.storage.from(FACE_BUCKET).createSignedUrl(path, FACE_SIGN_TTL_S);
  if (error || !data?.signedUrl) {
    console.error('[livreur-face] sign failed:', error);
    return null;
  }
  return data.signedUrl;
}

/** Batch form for list pages: one storage round trip for every private ref. */
export async function signFaceUrls(
  sb: SupabaseClient,
  stored: (string | null | undefined)[],
): Promise<(string | null)[]> {
  const paths = stored.map((s) => facePathOf(s));
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  const signed = new Map<string, string>();
  if (wanted.length > 0) {
    const { data, error } = await sb.storage.from(FACE_BUCKET).createSignedUrls(wanted, FACE_SIGN_TTL_S);
    if (error) console.error('[livreur-face] batch sign failed:', error);
    for (const d of data ?? []) {
      if (d.path && d.signedUrl && !d.error) signed.set(d.path, d.signedUrl);
    }
  }
  return stored.map((s, i) => {
    if (!s) return null;
    const p = paths[i];
    return p ? signed.get(p) ?? null : s;
  });
}

/**
 * Move a legacy public face upload (avatars/<uid>/<file>) into the private
 * bucket and return the new stored ref. The public copy is deleted, except when
 * it is also the user's profile avatar (users.avatar_url), which they chose to
 * show. Throws on a failed copy, so nothing public is ever stored by mistake.
 */
export async function adoptLegacyFace(sb: SupabaseClient, userId: string, legacyUrl: string): Promise<string> {
  const src = legacyAvatarPathOf(legacyUrl, userId);
  if (!src) throw new Error('not a legacy face url of this user');
  const file = src.split('/').pop()!;
  const dest = `${FACE_FOLDER}/${userId}/${file}`;

  const { data: blob, error: dlErr } = await sb.storage.from('avatars').download(src);
  if (dlErr || !blob) throw new Error(`legacy face download failed: ${dlErr?.message ?? 'empty'}`);
  const { error: upErr } = await sb.storage.from(FACE_BUCKET).upload(dest, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: true,
  });
  if (upErr) throw new Error(`private face upload failed: ${upErr.message}`);

  const { data: u } = await sb.from('users').select('avatar_url').eq('id', userId).maybeSingle();
  if ((u as { avatar_url?: string | null } | null)?.avatar_url !== legacyUrl) {
    const { error: rmErr } = await sb.storage.from('avatars').remove([src]);
    if (rmErr) console.error('[livreur-face] legacy public copy not removed:', rmErr);
  }
  return faceRef(dest);
}
