import { makePost } from '@shared/wrap.ts';
import { throwApi } from '@shared/errors.ts';
import { tryGetUser } from '@shared/auth.ts';
import { loadBlockedIds, loadBlockedShopIds } from '@shared/blocks.ts';
import { mapProduct, type ProductRow } from '@shared/catalog.ts';
import { cityFilterValues } from '@shared/cities.ts';

interface Cursor { created_at: string; id: string }

interface Body {
  category?: string;
  city?: string;
  query?: string;
  shop_id?: string;
  // When the caller asks for their OWN stock (their user id), every status is
  // returned so they can manage paused/sold rows. Public reads stay active-only.
  owner_id?: string;
  sort?: 'recent' | 'popular';
  // Filter-sheet additions: price ceiling (GNF minor) + product condition.
  price_max?: number;
  condition?: 'neuf' | 'occasion' | 'reconditionné';
  /** Ne garder que les dons. On filtre sur is_gift et JAMAIS sur price_minor :
   *  le drapeau est la verite, un prix a zero pourrait etre un accident. */
  gift_only?: boolean;
  limit?: number;
  cursor?: Cursor;
}

const CONDITIONS = new Set(['neuf', 'occasion', 'reconditionné']);

// Phase V.2 -- anchored. See discover-feed for the rationale.
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

function validCursor(c: unknown): c is Cursor {
  if (typeof c !== 'object' || c === null) return false;
  const x = c as Record<string, unknown>;
  if (typeof x.created_at !== 'string' || !ISO_RE.test(x.created_at)) return false;
  if (typeof x.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(x.id)) return false;
  return true;
}

function valid(b: unknown): b is Body {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as Record<string, unknown>;
  if (x.category !== undefined && typeof x.category !== 'string') return false;
  if (x.city !== undefined && (typeof x.city !== 'string' || x.city.length > 80)) return false;
  if (x.query !== undefined && typeof x.query !== 'string') return false;
  if (x.shop_id !== undefined && (typeof x.shop_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(x.shop_id))) return false;
  if (x.owner_id !== undefined && (typeof x.owner_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(x.owner_id))) return false;
  if (x.sort !== undefined && x.sort !== 'recent' && x.sort !== 'popular') return false;
  if (x.price_max !== undefined && (typeof x.price_max !== 'number' || !Number.isInteger(x.price_max) || x.price_max < 0)) return false;
  if (x.condition !== undefined && (typeof x.condition !== 'string' || !CONDITIONS.has(x.condition))) return false;
  if (x.gift_only !== undefined && typeof x.gift_only !== 'boolean') return false;
  if (x.limit !== undefined && (typeof x.limit !== 'number' || x.limit < 1 || x.limit > 100)) return false;
  if (x.cursor !== undefined && !validCursor(x.cursor)) return false;
  return true;
}

Deno.serve(makePost<Body>('/v1/products/list', valid, async ({ sb, body, req }) => {
  const limit = body.limit ?? 50;
  const sortIsRecent = !body.sort || body.sort === 'recent';
  const hasCursor = !!(body.cursor && sortIsRecent);
  const ownerScoped = !!body.owner_id;
  let q = sb
    .from('products')
    .select(
      'id, shop_id, title, description, price_minor, category, condition, status, photos, video_url, boosted, view_count, fav_count, city, district, stock, is_gift, has_variants, variant_sizes, variant_colors, created_at' +
        (ownerScoped ? ', shops!inner(owner_id)' : ''),
    );

  // Owner asking for their OWN stock → every status (so they can re-activate a
  // paused / mark-sold listing from the dashboard). Public reads (no owner_id)
  // stay active-only. Mirrors list-properties' owner_id behaviour.
  if (ownerScoped) q = q.eq('shops.owner_id', body.owner_id!);
  else q = q.eq('status', 'active');

  if (body.category && body.category !== 'all') q = q.eq('category', body.category);
  // « Conakry » couvre ses 13 communes (client 2026-12-23).
  if (body.city && body.city.trim().length > 0) q = q.in('city', cityFilterValues(body.city.trim()));
  if (body.shop_id) q = q.eq('shop_id', body.shop_id);
  if (body.price_max !== undefined && body.price_max > 0) q = q.lte('price_minor', body.price_max);
  if (body.condition) q = q.eq('condition', body.condition);
  // L'index partiel products_gift_active_idx (20260927_02) sert exactement
  // cette requete : les dons sont rares, un balayage complet serait absurde.
  if (body.gift_only) q = q.eq('is_gift', true);
  if (body.query) {
    // V1 text search: ILIKE on title + description. .or() with comma syntax. Escape % and , to
    // prevent users from broadening their own query by injecting wildcards or breaking the filter.
    const safe = body.query.replace(/[%,]/g, ' ');
    q = q.or(`title.ilike.%${safe}%,description.ilike.%${safe}%`);
  }

  // Keyset cursor only valid with recent sort — popular sorts by view_count which is
  // mutable, so a stable keyset would need a (view_count, id) tuple. Out of scope.
  //
  // Boosted products float to the top of the FIRST page only (ordering below).
  // On deep (cursored) pages we exclude boosted rows so one with an old
  // created_at — already shown on page 1 — can't reappear as a duplicate.
  if (hasCursor) {
    q = q.eq('boosted', false);
    const { created_at, id } = body.cursor!;
    q = q.or(`created_at.lt.${created_at},and(created_at.eq.${created_at},id.lt.${id})`);
  }

  if (body.sort === 'popular') {
    // popular isn't keyset-paginated (next_cursor stays null) so it's always
    // page 1 — boosted first, then most-viewed.
    q = q.order('boosted', { ascending: false }).order('view_count', { ascending: false });
  } else {
    if (!hasCursor) q = q.order('boosted', { ascending: false });
    q = q.order('created_at', { ascending: false }).order('id', { ascending: false });
  }

  // MASQUAGE DES VENDEURS BLOQUES — dans la REQUETE, pas apres coup : filtrer
  // apres `.limit()` rendrait des pages plus courtes que demandees et le
  // curseur sauterait des annonces. Un produit ne porte pas d'`owner_id`, d'ou
  // le detour par les boutiques (cf. _shared/blocks.ts).
  //
  // Cout pour un appelant anonyme ou sans blocage : zero requete. C'est le cas
  // de la quasi-totalite des appels sur le chemin le plus chaud de l'app.
  const blockedShops = await loadBlockedShopIds(sb, await loadBlockedIds(sb, await tryGetUser(req)));
  if (blockedShops.size > 0) q = q.not('shop_id', 'in', '(' + [...blockedShops].join(',') + ')');

  const { data, error } = await q.limit(limit);
  if (error) {
    console.error('[list-products] query error:', error);
    throwApi('INTERNAL_ERROR', 500, 'Erreur base de données');
  }
  const rows = (data as ProductRow[] | null) ?? [];
  const next_cursor = sortIsRecent && rows.length === limit
    ? { created_at: rows[rows.length - 1].created_at, id: rows[rows.length - 1].id }
    : null;
  return { body: { products: rows.map(mapProduct), next_cursor } };
}));
