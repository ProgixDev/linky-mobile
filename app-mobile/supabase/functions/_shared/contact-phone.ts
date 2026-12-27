// LE NUMÉRO D'APPEL entre l'acheteur et le livreur (client 2026-12-27 : « le
// numéro de téléphone […] permettra d'utiliser celui-ci pour les retraits et les
// appels avec les clients »).
//
// Jusque-là AUCUN numéro ne circulait entre eux (« contact stays on-platform »).
// Décision d'Achraf du 2026-12-27 : dans les DEUX sens, mais seulement
//   - entre l'acheteur et le livreur ASSIGNÉ à SA course (jamais le vendeur),
//   - et seulement pendant que la course est vivante (assignée ou en route).
// Hors de cette fenêtre, chacun redevient un nom sans numéro.
//
// Seul un numéro VÉRIFIÉ (passé par un code) est rendu : jamais une saisie libre.
import type { SupabaseClient } from '@shared/db.ts';

export const CALLABLE_DELIVERY_STATUSES = ['assigned', 'in_transit'] as const;

export function deliveryIsCallable(status: string | null | undefined): boolean {
  return (CALLABLE_DELIVERY_STATUSES as readonly string[]).includes(String(status ?? ''));
}

/** Le numéro vérifié d'un utilisateur (le principal d'abord), ou null. */
export async function verifiedPhoneOf(sb: SupabaseClient, userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await sb
    .from('phones')
    .select('e164, is_primary, verified_at')
    .eq('user_id', userId)
    .not('verified_at', 'is', null)
    .order('is_primary', { ascending: false })
    .order('verified_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    // Non bloquant : sans numéro, l'écran n'affiche simplement pas le bouton.
    console.error('[contact-phone] lecture phones:', error);
    return null;
  }
  const e164 = (data?.e164 as string | null | undefined) ?? null;
  return e164 && /^\+\d{8,15}$/.test(e164) ? e164 : null;
}
