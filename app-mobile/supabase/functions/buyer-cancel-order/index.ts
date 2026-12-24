// L'ACHETEUR annule sa commande tant que la remise n'a pas commence
// (client 2026-12-24). Toute la regle et tout l'argent sont dans la RPC
// buyer_cancel_order (migration 20261224_04), qui passe par le coeur de
// remboursement refund_order_to_buyer : sequestre -> solde Linky de l'acheteur.
// Especes / don : simple annulation, aucun argent ne bouge.
//
// Ici : authentification (l'acheteur est l'appelant, jamais un champ du corps),
// traduction des erreurs, puis les avis. La RPC retire les avis generiques
// « Commande remboursee » du coeur ; on ecrit ceux-ci a la place, avec la
// pousse sur les telephones : le VENDEUR doit savoir tout de suite qu'il peut
// arreter de preparer, et un livreur deja designe qu'il n'a plus rien a
// chercher.
//
// Carte des erreurs (libelle SQL -> code HTTP) :
//   order_not_found     -> 404
//   not_order_buyer     -> 403
//   handoff_started     -> 409  le vendeur a remis / expedie, ou le livreur a le colis
//   invalid_status      -> 409  commande deja close, pas encore payee, ou en litige
//   escrow_mismatch     -> 409  les comptes ne tombent pas juste : on ne devine pas
//   INSUFFICIENT_FUNDS  -> 409
import { makePost } from '@shared/wrap.ts';
import { throwApi } from '@shared/errors.ts';
import { requireUser } from '@shared/auth.ts';
import { formatGNF, notify } from '@shared/push.ts';
import { mapOrder, type OrderRow } from '@shared/catalog.ts';

interface Body {
  order_id: string;
}

function valid(b: unknown): b is Body {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as Record<string, unknown>;
  return typeof x.order_id === 'string' && /^[0-9a-f-]{36}$/i.test(x.order_id);
}

interface CancelResult {
  order_id: string;
  reference: string;
  seller_id: string;
  status: 'refunded' | 'cancelled';
  refunded_minor: number;
  livreur_ids: string[];
}

Deno.serve(makePost<Body>('/v1/orders/buyer-cancel', valid, async ({ sb, body, req }) => {
  const userId = await requireUser(req);

  const { data, error } = await sb.rpc('buyer_cancel_order', {
    p_order_id: body.order_id,
    p_buyer_id: userId,
  });
  if (error) {
    const msg = (error as { message?: string } | null)?.message ?? '';
    console.error('[buyer-cancel-order] rpc error:', error);
    if (msg.includes('order_not_found'))    throwApi('ORDER_NOT_FOUND', 404, 'Commande introuvable.');
    if (msg.includes('not_order_buyer'))    throwApi('NOT_ORDER_BUYER', 403, "Seul l'acheteur peut annuler cette commande.");
    if (msg.includes('handoff_started'))    throwApi('HANDOFF_STARTED', 409, "La commande est déjà en cours de remise : elle ne peut plus être annulée. En cas de problème, ouvre un litige à la réception.");
    if (msg.includes('invalid_status'))     throwApi('NOT_CANCELLABLE', 409, "Cette commande ne peut plus être annulée.");
    if (msg.includes('escrow_mismatch') || msg.includes('INSUFFICIENT_FUNDS')) {
      throwApi('REFUND_BLOCKED', 409, "Le remboursement demande une vérification. Contacte le support Linky, ta commande reste protégée.");
    }
    throwApi('INTERNAL_ERROR', 500, "Erreur lors de l'annulation");
  }
  const res = data as CancelResult;

  const deeplinkBuyer = `/order/${res.order_id}`;
  const refunded = res.status === 'refunded';
  await Promise.all([
    notify(sb, {
      userIds: [userId],
      category: 'order',
      title: 'Commande annulée',
      body: refunded
        ? `Ta commande ${res.reference} est annulée. ${formatGNF(res.refunded_minor)} sont de retour sur ton solde Linky.`
        : `Ta commande ${res.reference} est annulée. Tu n'as rien à payer.`,
      iconHint: 'shield',
      deeplink: deeplinkBuyer,
      refType: 'order',
      refId: res.order_id,
      app: 'marketplace',
    }),
    notify(sb, {
      userIds: [res.seller_id],
      category: 'order',
      title: "Commande annulée par l'acheteur",
      body: `L'acheteur a annulé la commande ${res.reference} avant la remise. Inutile de la préparer : l'article est remis en stock.`,
      iconHint: 'info',
      deeplink: `/seller/orders/${res.order_id}`,
      refType: 'order',
      refId: res.order_id,
      app: 'marketplace',
    }),
    res.livreur_ids.length > 0
      ? notify(sb, {
          userIds: res.livreur_ids,
          category: 'order',
          title: 'Livraison annulée',
          body: `La commande ${res.reference} a été annulée par l'acheteur. Tu n'as rien à récupérer.`,
          iconHint: 'info',
          refType: 'order',
          refId: res.order_id,
          app: 'driver',
        })
      : Promise.resolve(),
  ]);

  const { data: row, error: readErr } = await sb
    .from('orders')
    .select('id, reference, buyer_id, seller_id, shop_id, product_id, product_snapshot, quantity, amount_minor, fees_minor, total_minor, payment_method, currency, status, events, release_at, created_at')
    .eq('id', res.order_id)
    .single();
  if (readErr || !row) {
    console.error('[buyer-cancel-order] readback error:', readErr);
    throwApi('INTERNAL_ERROR', 500, 'Erreur lecture commande');
  }

  return {
    body: {
      ok: true,
      status: res.status,
      refunded_gnf: res.refunded_minor,
      order: mapOrder(row as OrderRow),
    },
  };
}));
