// Statut de livraison d'une page de commandes, pour les LISTES (acheteur,
// vendeur). Une commande dont le livreur a recupere le colis reste 'paid' en
// base : sans ce champ, la liste disait « en preparation » pendant que le suivi
// disait « en cours de remise » (2026-12-24, suivi en 5 etapes).
//
// Une commande peut porter plusieurs livraisons (une annulee puis une
// nouvelle) : la plus recente non annulee l'emporte.
import type { SupabaseClient } from '@shared/db.ts';

export async function deliveryStatusByOrder(
  sb: SupabaseClient,
  orderIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (orderIds.length === 0) return out;
  const { data, error } = await sb
    .from('deliveries')
    .select('order_id, status, created_at')
    .in('order_id', orderIds)
    .order('created_at', { ascending: true });
  if (error) {
    // Affichage seulement : la liste reste utilisable sans ce detail.
    console.error('[delivery-status] read failed:', error);
    return out;
  }
  for (const d of (data as { order_id: string; status: string }[] | null) ?? []) {
    if (d.status !== 'cancelled' || !out.has(d.order_id)) out.set(d.order_id, d.status);
  }
  return out;
}
