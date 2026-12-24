import type { Order, OrderStatus } from '../data/types';

/**
 * Statut a afficher dans une LISTE de commandes. Une commande dont le livreur a
 * recupere le colis reste 'paid' en base ; le suivi l'affiche deja « En cours
 * de remise » (app/order/[id].tsx), la liste doit dire la meme chose. Le statut
 * de livraison vient de list-my-orders / list-seller-orders (deliveryStatus) ;
 * absent (ancienne fonction), on retombe sur le statut de la commande.
 */
export function orderListStatus(order: Order): OrderStatus {
  const d = order.deliveryStatus;
  if (order.status === 'paid' && (d === 'in_transit' || d === 'delivered' || d === 'failed')) {
    return 'preparing';
  }
  return order.status;
}
