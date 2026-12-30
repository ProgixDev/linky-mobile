// Place an order. Authed (requireUser → buyer_id). Calls place_order RPC.
// Wallet branch: order lands at status='paid' with atomic buyer→escrow_gnf
// post_transfer in the RPC. Rail branches: order at 'placed', then
// payment_intent inserted + rail init called from this edge function —
// orange-money / mtn-money via Lengopay v2 (cron-polled), card via Stripe
// PaymentIntent (webhook-driven, Phase Q).
//
// Rail flow ordering (S2 orphan-safe per Phase I.3 review):
//   1. RPC inserts order at 'placed' (atomic)
//   2. Insert payment_intents with PLACEHOLDER rail_intent_id (atomic)
//   3. Call Lengopay init
//   4. UPDATE payment_intents.rail_intent_id with real pay_id
//   If 2 fails: cancel order. If 3 fails: process_intent_outcome(failed)
//   atomically marks intent + cancels order. If 4 fails: same.
//   No orphans.

import { makePost } from '@shared/wrap.ts';
import { throwApi } from '@shared/errors.ts';
import { requireUser } from '@shared/auth.ts';
import { requireBuyerRole } from '@shared/roles.ts';
import { mapOrder, mapPaymentIntent, type OrderRow, type PaymentIntentRow } from '@shared/catalog.ts';
import {
  initForRail, toLocalGnAccount, LENGOPAY_MAX_AMOUNT_MINOR, isGnE164,
  LENGOPAY_RAILS, railIsDeadEnd, railActionUrl, RAIL_NO_ACTION_MESSAGE,
  railNeedsCard, LengopayRefused, railPhoneMessage,
  type LengopayMethod, payerInsufficientBalance, PAYER_INSUFFICIENT_MSG } from '@shared/lengopay.ts';
import { notifyDetached, displayNameOf, formatGNF } from '@shared/push.ts';
import { notifyPaidOrders } from '@shared/order-paid-push.ts';
import { stripeClient, stripeConfigured, stripePublishableKey } from '@shared/stripe.ts';
import { DELIVERY_FEE_MINOR, resolveDeliveryAddressId } from '@shared/delivery.ts';

interface OrderItemInput {
  product_id: string;
  quantity: number;
    // La combinaison choisie. ABSENTE sur une annonce simple, et EXIGEE par la
    // base des que l'annonce en a (VARIANT_REQUIRED) : c'est la seule facon de
    // savoir quelle paire preparer, et de decrementer le bon stock.
  variant_id?: string;
}

interface Body {
  /** Multi-article order, ALL from the same shop (client 2026-08-05). When
   *  present it wins over product_id/quantity, which stay accepted so older
   *  installs keep working after an OTA-less update. */
  items?: OrderItemInput[];
  product_id?: string;
  quantity?: number;
  /** 'card' = Stripe (profils etranger). 'lengopay-card' / 'kulu' /
   *  'soutramoney' = les rails guineens ouverts le 2026-09-07 — le serveur ne
   *  derive PAS le pays, c'est le moyen choisi qui decide du rail. */
  payment_method: 'orange-money' | 'mtn-money' | 'card' | 'wallet'
                | 'kulu' | 'soutramoney' | 'lengopay-card' | 'paycard';
  /** Mode de réception (client 2026-07-30). 'delivery' = Linky livre (frais
   *  forfaitaire) ; 'pickup' = retrait boutique (gratuit). Absent → 'delivery'
   *  (rétro-compat : toutes les commandes historiques étaient en livraison). */
  delivery_mode?: 'pickup' | 'delivery';
  /** Optional Q6 override. If absent, edge fn looks up primary phone from public.phones. */
  payer_phone?: string;
  /** PayCard uniquement : le numero de compte de la carte prepayee. Jamais
   *  persiste — il ne sert qu'a l'appel d'initialisation chez Lengopay. */
  payer_card?: string;
}

// 'kulu' rouvert le 2026-09-07 avec la phase 3 : l'ecran de saisie du code
// (app/checkout/otp.tsx) et lengopay-confirm-otp existent desormais, donc
// un paiement Kulu peut etre TERMINE. Il etait bloque ici entre-temps.
// 'cod' = paiement a la livraison, en especes (client 2026-09-24). Il n'ouvre
// AUCUN rail : rien n'est encaisse a la commande. La commande reste 'placed'
// comme celles des rails externes, et se cloture par confirm_cod_order_receipt
// — sans aucune ecriture au grand livre, puisque l'argent n'a jamais transite
// par Linky (migration 20260924_02).
const METHODS = new Set([
  'orange-money', 'mtn-money', 'card', 'wallet',
  'kulu', 'soutramoney', 'lengopay-card', 'paycard', 'cod',
]);
const DELIVERY_MODES = new Set(['pickup', 'delivery']);
const PHONE_RE = /^\+224\d{9}$/;
const CARD_RE = /^[0-9 -]{6,32}$/;

function valid(b: unknown): b is Body {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as Record<string, unknown>;
  const okItem = (v: unknown): boolean => {
    if (typeof v !== 'object' || v === null) return false;
    const i = v as Record<string, unknown>;
    if (typeof i.product_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(i.product_id)) return false;
    if (i.variant_id !== undefined && i.variant_id !== null) {
      if (typeof i.variant_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(i.variant_id)) return false;
    }
    return typeof i.quantity === 'number' && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= 100;
  };
  if (Array.isArray(x.items)) {
    if (x.items.length < 1 || x.items.length > 20) return false;
    if (!x.items.every(okItem)) return false;
  } else {
    if (typeof x.product_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(x.product_id)) return false;
    if (typeof x.quantity !== 'number' || !Number.isInteger(x.quantity) || x.quantity < 1 || x.quantity > 100) return false;
  }
  if (typeof x.payment_method !== 'string' || !METHODS.has(x.payment_method)) return false;
  if (x.delivery_mode !== undefined) {
    if (typeof x.delivery_mode !== 'string' || !DELIVERY_MODES.has(x.delivery_mode)) return false;
  }
  if (x.payer_phone !== undefined) {
    if (typeof x.payer_phone !== 'string' || !PHONE_RE.test(x.payer_phone)) return false;
  }
  // Le format exact d'un numero PayCard n'est pas documente : on borne
  // seulement la longueur et le jeu de caracteres, et on laisse le fournisseur
  // valider. Inventer un format plus strict ici rejetterait des cartes
  // valides sans qu'on sache jamais lesquelles.
  if (x.payer_card !== undefined) {
    if (typeof x.payer_card !== 'string' || !CARD_RE.test(x.payer_card.trim())) return false;
  }
  return true;
}

// Idempotency-cache filter (wrap.ts contract, same idea as stripTokens) : the
// Stripe client_secret must NOT sit in idempotency_keys.response_body for the
// 24h window — a service-role DB read could replay a live payment credential.
// A replayed idempotent call gets { order, intent } back without the sheet
// bundle ; the live (first) response is unaffected.
function stripPaymentSecret(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;
  const { payment: _payment, ...rest } = body as Record<string, unknown>;
  return rest;
}

Deno.serve(makePost<Body>('/v1/orders/place', valid, async ({ sb, body, req }) => {
  const userId = await requireUser(req);
  // VERROU « MODE ACHETEUR », cote serveur (client 2026-09-08 23:01). Place
  // juste apres l'authentification et AVANT toute ecriture : un refus tardif
  // laisserait derriere lui une commande, un lot ou une reservation a moitie
  // constitues. Voir _shared/roles.ts pour ce qu'il ne faut SURTOUT pas
  // verrouiller avec ce garde.
  await requireBuyerRole(sb, userId);

  // Card needs Stripe configured — check BEFORE the RPC so a missing secret
  // doesn't create an order we'd immediately have to cancel. Same graceful
  // degradation as KYC_NOT_CONFIGURED.
  if (body.payment_method === 'card' && !stripeConfigured()) {
    throwApi('STRIPE_NOT_CONFIGURED', 503, 'Le paiement par carte arrive bientôt.');
  }

  // Mode de réception : 'delivery' par défaut (rétro-compat). Le frais de
  // livraison forfaitaire est décidé côté serveur (le body ne porte JAMAIS le
  // montant) ; retrait sur place = 0.
  const deliveryMode = body.delivery_mode ?? 'delivery';

  // One RPC per shape. place_order_multi enforces the same-seller rule itself,
  // so a tampered payload mixing shops is rejected in the database, not only
  // in the app. Pricing is always computed server-side from products.
  const items: OrderItemInput[] = body.items ?? [
    { product_id: body.product_id as string, quantity: body.quantity as number },
  ];

  // Tarif a la distance (client 2026-09-03 : « 1 km = 2000 GNF »).
  //
  // Calcule ici plutot que dans le RPC — contrairement au lot multi-boutiques,
  // une commande simple n'a QU'UNE boutique, donc le scalaire que place_order_multi
  // accepte deja suffit : aucune signature de fonction sur le chemin de l'argent
  // n'a besoin de changer. delivery_fee_for_shop rend NULL quand la geometrie
  // n'est pas fiable, et on retombe alors sur le forfait.
  let deliveryFeeMinor = deliveryMode === 'delivery' ? DELIVERY_FEE_MINOR : 0;
  if (deliveryMode === 'delivery') {
    const addressId = await resolveDeliveryAddressId(sb, userId);
    if (addressId) {
      // La boutique se deduit du premier article : place_order_multi refuse de
      // toute façon un panier melangeant deux vendeurs (MULTIPLE_SELLERS), donc
      // tous les articles partagent forcement cette boutique.
      const { data: prod } = await sb
        .from('products')
        .select('shop_id')
        .eq('id', items[0]?.product_id)
        .maybeSingle();
      if (prod?.shop_id) {
        const { data: distanceFee, error: eFee } = await sb.rpc('delivery_fee_for_shop', {
          p_shop_id: prod.shop_id,
          p_address_id: addressId,
        });
        if (eFee) {
          // Jamais bloquant : un calcul de distance en echec coute le forfait,
          // pas la commande.
          console.error('[place-order] delivery_fee_for_shop failed:', eFee);
        } else if (typeof distanceFee === 'number') {
          deliveryFeeMinor = distanceFee;
        }
      }
    }
  }
  // ┌─ « A DONNER » : LE SERVEUR DECIDE, LE CLIENT NE PROPOSE PAS ───────────┐
  // On relit products.is_gift DANS LA BASE. Rien de ce que le telephone envoie
  // ne peut transformer un article payant en don, ni l'inverse — et un bundle
  // ancien, qui ignore tout des dons, ne peut pas non plus commander un article
  // gratuit par le chemin payant.
  //
  // Une seule requete, sur des identifiants qu'on a deja : le cas courant paie
  // un aller-retour, et c'est le prix de la garantie. Le faire APRES coup,
  // depuis l'erreur du RPC, obligerait a deviner.
  // └────────────────────────────────────────────────────────────────────────┘
  const { data: giftRows, error: eGift } = await sb
    .from('products')
    .select('id, is_gift')
    .in('id', items.map((i) => i.product_id));
  if (eGift) {
    console.error('[place-order] gift lookup:', eGift);
    throwApi('INTERNAL_ERROR', 500, 'Erreur base de données');
  }
  const gifts = ((giftRows as { id: string; is_gift: boolean }[] | null) ?? [])
    .filter((r) => r.is_gift);

  if (gifts.length > 0) {
    // UN DON NE SE MELANGE PAS A UN ACHAT. Deux raisons, et la seconde suffit :
    // un panier mixte aurait un total strictement positif, donc une intention
    // de paiement, donc de l'argent en sequestre — dont une part correspondrait
    // a un article gratuit. La contrainte orders_gift_is_free_pickup le
    // refuserait, mais bien plus tard et avec un message illisible.
    if (items.length > 1) {
      throwApi('GIFT_ALONE', 400,
        'Un article à donner se commande seul, sans autre article.');
    }

    const { data: giftId, error: eGiftRpc } = await sb.rpc('place_gift_order', {
      p_buyer_id:   userId,
      p_product_id: items[0].product_id,
      p_quantity:   items[0].quantity,
    });
    if (eGiftRpc || !giftId) {
      const gm = (eGiftRpc as { message?: string } | null)?.message ?? '';
      console.error('[place-order] gift rpc error:', eGiftRpc);
      if (gm.includes('PRODUCT_NOT_FOUND'))     throwApi('PRODUCT_NOT_FOUND', 404, 'Produit introuvable.');
      if (gm.includes('NOT_A_GIFT'))            throwApi('NOT_A_GIFT', 400, "Cet article n'est plus à donner.");
      if (gm.includes('PRODUCT_NOT_AVAILABLE')) throwApi('PRODUCT_NOT_AVAILABLE', 400, 'Article indisponible.');
      if (gm.includes('BUYER_IS_SELLER'))       throwApi('BUYER_IS_SELLER', 400, "Tu ne peux pas prendre ton propre don.");
      if (gm.includes('OUT_OF_STOCK'))          throwApi('OUT_OF_STOCK', 400, "Ce don a déjà été pris.");
      if (gm.includes('INSUFFICIENT_STOCK'))    throwApi('INSUFFICIENT_STOCK', 400, "Il n'en reste plus assez.");
      if (gm.includes('INVALID_QUANTITY'))      throwApi('INVALID_BODY', 400, 'Quantité invalide.');
      throwApi('INTERNAL_ERROR', 500, 'Erreur création commande');
    }

    const { data: giftRow, error: eRead } = await sb
      .from('orders')
      .select('id, reference, buyer_id, seller_id, shop_id, product_id, product_snapshot, quantity, amount_minor, fees_minor, total_minor, payment_method, currency, status, events, release_at, created_at')
      .eq('id', giftId as string)
      .maybeSingle();
    if (eRead || !giftRow) {
      console.error('[place-order] gift read-back:', eRead);
      throwApi('INTERNAL_ERROR', 500, 'Erreur création commande');
    }

    // Le donneur est prevenu TOUT DE SUITE : aucun cron ne viendra confirmer
    // ce don, et sans cette notification il ne saurait jamais que quelqu'un
    // l'attend. Meme raisonnement que le paiement a la livraison.
    const gRow = giftRow as OrderRow;
    const takerName = await displayNameOf(sb, userId);
    notifyDetached(sb, {
      userIds: [gRow.seller_id],
      category: 'order',
      title: 'Ton don a trouvé preneur',
      body: `${takerName} vient de réserver « ${(gRow.product_snapshot as { title?: string })?.title ?? 'ton article'} ». Convenez d'un moment pour la remise.`,
      iconHint: 'check',
      deeplink: `/seller/orders/${gRow.id}`,
      refType: 'order',
      refId: gRow.id,
    });
    return { body: { order: mapOrder(gRow) } };
  }

  const { data: newId, error: rpcErr } = await sb.rpc('place_order_multi', {
    p_buyer_id: userId,
    p_items: items,
    p_payment_method: body.payment_method,
    p_delivery_mode: deliveryMode,
    p_delivery_fee_minor: deliveryFeeMinor,
  });
  if (rpcErr || !newId) {
    const msg = (rpcErr as { message?: string } | null)?.message ?? '';
    console.error('[place-order] rpc error:', rpcErr);
    if (msg.includes('PRODUCT_NOT_FOUND'))            throwApi('PRODUCT_NOT_FOUND', 404, 'Produit introuvable.');
    if (msg.includes('PRODUCT_NOT_AVAILABLE'))        throwApi('PRODUCT_NOT_AVAILABLE', 400, 'Produit indisponible.');
    if (msg.includes('BUYER_IS_SELLER'))              throwApi('BUYER_IS_SELLER', 400, "Tu ne peux pas acheter ton propre produit.");
    if (msg.includes('VARIANT_REQUIRED'))             throwApi('VARIANT_REQUIRED', 400, 'Choisis une taille et une couleur avant de commander.');
    if (msg.includes('VARIANT_NOT_FOUND'))            throwApi('VARIANT_NOT_FOUND', 400, "Cette taille ou cette couleur n'est plus proposée.");
    if (msg.includes('VARIANT_UNEXPECTED'))           throwApi('INVALID_BODY', 400, "Cet article ne se vend pas par taille ni par couleur.");
    if (msg.includes('INVALID_QUANTITY'))             throwApi('INVALID_BODY', 400, 'Quantité invalide.');
    if (msg.includes('OUT_OF_STOCK'))                 throwApi('OUT_OF_STOCK', 400, 'Cet article est en rupture de stock.');
    if (msg.includes('INSUFFICIENT_STOCK'))           throwApi('INSUFFICIENT_STOCK', 400, 'Il ne reste plus assez d\'exemplaires de cet article.');
    if (msg.includes('MULTIPLE_SELLERS'))             throwApi('MULTIPLE_SELLERS', 400, "Une commande ne peut contenir que des articles d'une même boutique.");
    if (msg.includes('DUPLICATE_ITEM'))               throwApi('INVALID_BODY', 400, 'Article en double dans la commande.');
    if (msg.includes('TOO_MANY_ITEMS'))               throwApi('INVALID_BODY', 400, "Trop d'articles dans la commande.");
    if (msg.includes('INVALID_ITEMS'))                throwApi('INVALID_BODY', 400, 'Articles invalides.');
    if (msg.includes('INVALID_DELIVERY_MODE'))        throwApi('INVALID_BODY', 400, 'Mode de réception invalide.');
    if (msg.includes('INVALID_DELIVERY_FEE'))         throwApi('INVALID_BODY', 400, 'Frais de livraison invalide.');
    if (msg.includes('PAYMENT_METHOD_NOT_SUPPORTED')) throwApi('PAYMENT_METHOD_NOT_SUPPORTED', 400, 'Carte non supportée pour le moment.');
    if (msg.includes('INSUFFICIENT_FUNDS'))           throwApi('INSUFFICIENT_FUNDS', 400, 'Solde insuffisant pour passer cette commande.');
    throwApi('INTERNAL_ERROR', 500, 'Erreur création commande');
  }

  // MONEY-1: place_order has already COMMITTED atomically (for the wallet
  // method it debited buyer→escrow). This readback is only to build the
  // response. A transient failure here must NOT convert into a 500 that makes
  // wrap.ts delete the idempotency reservation — a same-key client retry would
  // then re-run the non-idempotent place_order and DOUBLE-DEBIT the buyer. So we
  // retry the read a few times before ever giving up; in practice the row is
  // always readable and no retry with the same key re-executes the money RPC.
  let row: OrderRow | null = null;
  let readErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await sb
      .from('orders')
      .select('id, reference, buyer_id, seller_id, shop_id, product_id, product_snapshot, quantity, amount_minor, fees_minor, total_minor, delivery_mode, delivery_fee_minor, payment_method, currency, status, events, release_at, created_at')
      .eq('id', newId)
      .single();
    if (!res.error && res.data) { row = res.data as OrderRow; readErr = null; break; }
    readErr = res.error;
    if (attempt < 2) await new Promise((r) => setTimeout(r, 200));
  }
  if (!row) {
    console.error('[place-order] readback error after retries:', readErr);
    // La commande EXISTE (la transaction a commit) meme si on n'a pas su la
    // relire. Sans annulation elle resterait 'placed' SANS INTENTION — un etat
    // qu'aucun balayage ne ramasse (les TTL parcourent payment_intents), donc
    // pour toujours, en retenant le stock qu'elle a decremente.
    //
    // Le filtre `status = 'placed'` est ce qui rend ce geste sur : une commande
    // reglee au PORTEFEUILLE nait deja 'paid', sequestre credite — l'annuler
    // ici defairait un paiement abouti. Elle ne correspond donc pas au filtre.
    const { error: cancelErr } = await sb.from('orders')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', newId).eq('status', 'placed');
    if (cancelErr) {
      console.error('[place-order] CRITICAL cancel-after-readback failed — commande orpheline', {
        order_id: newId, error: cancelErr,
      });
    }
    throwApi('INTERNAL_ERROR', 500, 'Erreur lecture commande');
  }

  if (body.payment_method === 'wallet') {
    // Wallet branch lands the order at 'paid' — tell the seller AND confirm to
    // the buyer now. Rail branch only notifies once the intent completes
    // (cron-poll-intents / stripe-webhook, same shared helper).
    const paidRow = row as OrderRow;
    const buyerName = await displayNameOf(sb, userId);
    notifyPaidOrders(sb, [paidRow], buyerName);
    // Buyer-only response path; never add scan_token to the SELECT or pass
    // opts to mapOrder — scanToken stays undefined so it can't be read back
    // by the buyer who just placed the order.
    return { body: { order: mapOrder(paidRow) } };
  }

  if (body.payment_method === 'cod') {
    // LE STATUT EST 'paid', ET C'EST DELIBERE MALGRE L'APPARENCE.
    //
    // place_order a cree la commande en 'placed', comme pour les rails
    // externes qui attendent leur cron. Mais 'placed' est un CUL-DE-SAC pour
    // les especes : set-order-tracking, admin_assign_delivery et la file
    // « A assigner » de la console exigent tous 'paid' ou 'preparing'. Une
    // commande en especes y serait restee inexpediable, sans livreur
    // assignable et invisible de l'administration — le bouton « Livrer par
    // Linky » n'aurait mene nulle part.
    //
    // 'paid' ne veut pas dire « Linky detient l'argent » : il veut dire « le
    // vendeur peut y aller ». Ce que Linky detient se lit au grand livre, et
    // la commande en especes n'y a AUCUNE ligne — c'est precisement ce que
    // verifient les quatre gardes COD_ORDER posees sur les chemins de
    // liberation (20260924_02 et _03). Sans elles, ce statut aurait ouvert
    // quatre vidanges du sequestre poole ; avec elles, il ne fait qu'ouvrir
    // le parcours de preparation.
    const { data: codPaid, error: eCodPaid } = await sb
      .from('orders')
      .update({
        status: 'paid',
        events: [
          ...(((row as OrderRow).events as unknown[] | null) ?? []),
          { at: new Date().toISOString(), label: 'Commande confirmée — à régler en espèces à la livraison' },
        ],
        updated_at: new Date().toISOString(),
      })
      .eq('id', (row as OrderRow).id)
      .eq('status', 'placed')
      .select('id, reference, buyer_id, seller_id, shop_id, product_id, product_snapshot, quantity, amount_minor, fees_minor, total_minor, payment_method, currency, status, events, release_at, created_at')
      .maybeSingle();
    if (eCodPaid || !codPaid) {
      console.error('[place-order] cod flip error:', eCodPaid);
      throwApi('INTERNAL_ERROR', 500, 'Erreur création commande');
    }
    // Rien a encaisser : la commande attend son livreur. Le vendeur est
    // prevenu tout de suite — sans quoi il ne saurait jamais qu'il a une
    // commande a preparer, puisque aucun cron ne viendra la confirmer.
    const codRow = codPaid as OrderRow;
    const buyerNameCod = await displayNameOf(sb, userId);
    notifyDetached(sb, {
      userIds: [codRow.seller_id],
      category: 'order',
      title: 'Nouvelle commande — paiement à la livraison',
      body: `${buyerNameCod} a commandé pour ${formatGNF(Number(codRow.total_minor))}. Le montant sera encaissé à la livraison.`,
      iconHint: 'truck',
      deeplink: `/seller/orders/${codRow.id}`,
      refType: 'order',
      refId: codRow.id,
      app: 'marketplace',
    });
    // Et l'acheteur a sa confirmation (2026-12-30 : il n'en recevait aucune).
    notifyDetached(sb, {
      userIds: [codRow.buyer_id],
      category: 'order',
      title: 'Commande confirmée',
      body: `${codRow.reference} est confirmée. Tu paieras ${formatGNF(Number(codRow.total_minor))} à la livraison.`,
      iconHint: 'check',
      deeplink: `/order/${codRow.id}`,
      refType: 'order',
      refId: codRow.id,
      app: 'marketplace',
    });
    return { body: { order: mapOrder(codRow) } };
  }

  if (body.payment_method === 'card') {
    // ───────────────────────────────────────────────────────────────────────
    // STRIPE RAIL PATH (Phase Q) — same S2 orphan-safe ordering as Lengopay.
    // GNF is zero-decimal on Stripe : amount = total_minor (whole francs).
    // stripe-webhook drives the outcome — this intent is excluded from the
    // Lengopay cron (pick/expire filter rail='lengopay' since 20260610_03).
    // ───────────────────────────────────────────────────────────────────────
    const orderRow = row as OrderRow;

    // GNF-only guard : Stripe amount = total_minor with currency 'gnf'. The
    // payment_intents CHECK admits EUR — an EUR order reaching this branch
    // would charge the EUR total AS GNF. Cancel the just-created order
    // (pre-intent failure path) and reject.
    if (orderRow.currency !== 'GNF') {
      console.error('[place-order] card branch refused non-GNF order', {
        order_id: orderRow.id, currency: orderRow.currency,
      });
      await sb.from('orders').update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      }).eq('id', orderRow.id);
      throwApi('CURRENCY_NOT_SUPPORTED', 400, 'Le paiement par carte est disponible en GNF uniquement.');
    }

    // S2 Step 1: intent row FIRST with a placeholder rail_intent_id (unique
    // per attempt via embedded uuid). payer_phone stays NULL for cards.
    const placeholderId = `pending-init-${crypto.randomUUID()}`;
    const { data: intentRow, error: intentErr } = await sb
      .from('payment_intents')
      .insert({
        order_id:       orderRow.id,
        rail:           'stripe',
        rail_intent_id: placeholderId,
        method:         'card',
        currency:       orderRow.currency,
        amount_minor:   orderRow.total_minor,
        payer_phone:    null,
      })
      .select('*')
      .single();
    if (intentErr || !intentRow) {
      // Pre-rail-call failure: cancel order directly (no intent to transition).
      await sb.from('orders').update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      }).eq('id', orderRow.id);
      console.error('[place-order] stripe payment_intent insert error:', intentErr);
      throwApi('INTERNAL_ERROR', 500, 'Erreur intent de paiement');
    }

    // S2 Step 2: create the Stripe PaymentIntent. On failure, transition
    // intent → failed, which cancels the order atomically.
    let stripeIntent;
    try {
      stripeIntent = await stripeClient().paymentIntents.create({
        amount: Number(orderRow.total_minor),
        currency: 'gnf',
        automatic_payment_methods: { enabled: true },
        metadata: { order_id: orderRow.id, intent_id: intentRow.id, user_id: userId },
      });
      if (!stripeIntent.client_secret) throw new Error('missing client_secret');
    } catch (e) {
      console.error('[place-order] stripe init error:', e);
      await sb.rpc('process_intent_outcome', {
        p_intent_id:       intentRow.id,
        p_terminal_status: 'failed',
        p_rail_status:     'init_failed',
        p_error_code:      'RAIL_INIT_FAILED',
        p_error_message:   (e instanceof Error ? e.message : String(e)).slice(0, 500),
      });
      if (payerInsufficientBalance(e)) throwApi('PAYER_INSUFFICIENT_BALANCE', 400, PAYER_INSUFFICIENT_MSG);
      throwApi('RAIL_INIT_FAILED', 502, "Échec de l'initialisation du paiement");
    }

    // S2 Step 3: UPDATE intent with the real Stripe PaymentIntent id.
    const { error: updateErr } = await sb
      .from('payment_intents')
      .update({
        rail_intent_id: stripeIntent.id,
        rail_status:    stripeIntent.status,
        updated_at:     new Date().toISOString(),
      })
      .eq('id', intentRow.id);
    if (updateErr) {
      // Stripe has the PI, our row has the placeholder — the webhook can't
      // match it. Mark failed + cancel order, and best-effort cancel the
      // Stripe PI so a stale sheet can't charge a cancelled order.
      console.error('[place-order] CRITICAL stripe intent UPDATE failed post-init', {
        intent_id: intentRow.id, stripe_pi: stripeIntent.id, error: updateErr,
      });
      try {
        await stripeClient().paymentIntents.cancel(stripeIntent.id);
      } catch (cancelErr) {
        console.error('[place-order] CRITICAL stripe PI cancel also failed — manual reconcile needed', {
          stripe_pi: stripeIntent.id, error: cancelErr,
        });
      }
      await sb.rpc('process_intent_outcome', {
        p_intent_id:       intentRow.id,
        p_terminal_status: 'failed',
        p_rail_status:     stripeIntent.status,
        p_error_code:      'INTENT_UPDATE_FAILED',
        p_error_message:   `stripe_pi=${stripeIntent.id} update_err=${updateErr.message}`.slice(0, 500),
      });
      throwApi('INTERNAL_ERROR', 500, 'Erreur enregistrement intent');
    }

    const finalIntent: PaymentIntentRow = {
      ...(intentRow as PaymentIntentRow),
      rail_intent_id: stripeIntent.id,
      rail_status: stripeIntent.status,
    };
    // Buyer-only response path; scan_token excluded from the SELECT (see
    // wallet-branch note). payment carries what the payment sheet needs.
    return {
      body: {
        order: mapOrder(orderRow),
        intent: mapPaymentIntent(finalIntent),
        payment: {
          client_secret: stripeIntent.client_secret,
          publishable_key: stripePublishableKey(),
        },
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // LENGOPAY RAIL PATH — S2 orphan-safe ordering.
  // orange-money / mtn-money / kulu / soutramoney / lengopay-card arrivent ici
  // (wallet + card Stripe sont deja repartis au-dessus).
  // ─────────────────────────────────────────────────────────────────────────
  const lengoMethod = body.payment_method as LengopayMethod;
  const rail = LENGOPAY_RAILS[lengoMethod];

  // Q6 phone capture: pre-fill from primary phone, allow body override.
  // Seuls les rails qui encaissent SUR un numero en exigent un : Soutra Money
  // et la carte identifient l'acheteur sur leur propre page. Reclamer un numero
  // guineen a un acheteur de la diaspora qui paie par carte l'aurait bloque
  // pour rien.
  // PayCard exige un numero de carte EN PLUS du telephone. Le refuser ici, avant
  // le moindre appel reseau, evite de creer une intention qui ne pourrait pas
  // aboutir.
  const payerCard = body.payer_card?.trim();
  if (railNeedsCard(lengoMethod) && !payerCard) {
    await sb.from('orders').update({
      status: 'cancelled', updated_at: new Date().toISOString(),
    }).eq('id', (row as OrderRow).id);
    throwApi('CARD_NUMBER_REQUIRED', 400, 'Saisis ton numéro de compte PayCard.');
  }

  let payerPhone: string | undefined;
  if (rail.needsAccount) {
    payerPhone = body.payer_phone;
    if (!payerPhone) {
      const { data: phoneRow } = await sb
        .from('phones').select('e164').eq('user_id', userId).eq('is_primary', true).maybeSingle();
      payerPhone = phoneRow?.e164 ?? undefined;
    }
    // LA COMMANDE EST DEJA CREEE ET VALIDEE quand on arrive ici, et son stock
    // deja decremente. Refuser sans l'annuler la laisse 'placed' SANS INTENTION,
    // etat qu'aucun balayage ne ramasse (les TTL travaillent sur les intentions,
    // pas sur les commandes) : elle resterait ainsi pour toujours, en retenant
    // les exemplaires qu'elle a reserves. Meme geste que les gardes devise et
    // plafond juste au-dessus, qui annulaient deja.
    const cancelOrder = async () => {
      await sb.from('orders').update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      }).eq('id', (row as OrderRow).id);
    };
    if (!payerPhone) {
      await cancelOrder();
      throwApi('PAYER_PHONE_REQUIRED', 400, 'Numéro de paiement requis');
    }
    // Lengopay v2 encaisse sur un compte GUINEEN : un numero etranger (diaspora
    // dont le compte porte un +33) doit recevoir une erreur qui dit quoi faire,
    // pas un « echec de l'initialisation » venu du rail.
    if (!isGnE164(payerPhone)) {
      await cancelOrder();
      throwApi('PAYER_PHONE_INVALID', 400, railPhoneMessage(lengoMethod));
    }
  }

  const orderRow = row as OrderRow;
  const intentCurrency = orderRow.currency;  // NOT NULL with default 'GNF' per Phase I.1

  // Plafond Lengopay (25/08, cf. lengopay.ts) : rien n'a encore ete tente au
  // rail — meme geste d'annulation pre-intention que la garde devise
  // juste au-dessus, pour ne pas laisser la commande 'placed' pour rien.
  if (orderRow.total_minor > LENGOPAY_MAX_AMOUNT_MINOR) {
    await sb.from('orders').update({
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    }).eq('id', orderRow.id);
    throwApi('LENGOPAY_AMOUNT_LIMIT', 400,
      `Ce montant (${formatGNF(orderRow.total_minor)}) dépasse le plafond autorisé pour ${rail.label} (${formatGNF(LENGOPAY_MAX_AMOUNT_MINOR)}). Merci de nous contacter pour un autre moyen de paiement.`);
  }

  // S2 Step 1: insert payment_intent FIRST with a placeholder rail_intent_id.
  // Unique constraint on (rail, rail_intent_id) requires placeholder uniqueness,
  // so each placeholder embeds a uuid. If init fails later, this row gets
  // transitioned to 'failed' via process_intent_outcome — no orphans.
  const placeholderId = `pending-init-${crypto.randomUUID()}`;
  const { data: intentRow, error: intentErr } = await sb
    .from('payment_intents')
    .insert({
      order_id:       orderRow.id,
      rail:           'lengopay',
      rail_intent_id: placeholderId,
      method:         body.payment_method,
      currency:       intentCurrency,
      amount_minor:   orderRow.total_minor,
      payer_phone:    payerPhone ?? null,
    })
    .select('*')
    .single();
  if (intentErr || !intentRow) {
    // Pre-rail-call failure: cancel order directly (no intent to transition).
    await sb.from('orders').update({
      status: 'cancelled',
      updated_at: new Date().toISOString(),
    }).eq('id', orderRow.id);
    console.error('[place-order] payment_intent insert error:', intentErr);
    throwApi('INTERNAL_ERROR', 500, 'Erreur intent de paiement');
  }

  // S2 Step 2: call Lengopay init. On failure, transition intent → failed,
  // which cancels the order atomically via process_intent_outcome.
  // Lengopay v2 in-app flow (2026-09-05, replaces the v1 hosted page): the
  // buyer's number goes straight into the init call, no WebView/payment_url —
  // the client polls get-order like it already does for Stripe.
  let initResp;
  try {
    initResp = await initForRail(lengoMethod, {
      amount_minor: Number(orderRow.total_minor),
      currency:     intentCurrency as 'GNF' | 'EUR',
      ...(payerPhone ? { account: toLocalGnAccount(payerPhone) } : {}),
      ...(payerCard ? { card: payerCard } : {}),
    });
  } catch (e) {
    console.error('[place-order] lengopay init error:', e);
    await sb.rpc('process_intent_outcome', {
      p_intent_id:       intentRow.id,
      p_terminal_status: 'failed',
      p_rail_status:     'init_failed',
      p_error_code:      'RAIL_INIT_FAILED',
      p_error_message:   (e instanceof Error ? e.message : String(e)).slice(0, 500),
    });
    // Refus METIER (carte inconnue, solde insuffisant) : le message vient du
    // fournisseur et nomme ce qui bloque. Un « Echec de l'initialisation »
    // generique laisserait l'acheteur ressayer la meme carte indefiniment.
    if (e instanceof LengopayRefused) throwApi('RAIL_REFUSED', 400, e.message);
    if (payerInsufficientBalance(e)) throwApi('PAYER_INSUFFICIENT_BALANCE', 400, PAYER_INSUFFICIENT_MSG);
    throwApi('RAIL_INIT_FAILED', 502, "Échec de l'initialisation du paiement");
  }

  // Ce qu'il reste a faire a l'acheteur : rien (Orange/MTN — il confirme sur son
  // telephone), ouvrir une page (Soutra Money), ou saisir un code (Kulu).
  const nextStep = initResp.step;

  // Impasse : un rail sans numero qui ne rend aucune page. Voir railIsDeadEnd —
  // rien n'a pu etre preleve, et laisser filer donnerait 15 min d'attente devant
  // un ecran ou il ne se passera jamais rien.
  if (railIsDeadEnd(lengoMethod, nextStep)) {
    console.error('[place-order] rail sans action exploitable', {
      method: lengoMethod, pay_id: initResp.payId, order_id: orderRow.id,
    });
    await sb.rpc('process_intent_outcome', {
      p_intent_id:       intentRow.id,
      p_terminal_status: 'failed',
      p_rail_status:     'no_action',
      p_error_code:      'RAIL_NO_ACTION',
      p_error_message:   `pay_id=${initResp.payId} method=${lengoMethod}`,
    });
    throwApi('RAIL_NO_ACTION', 502, RAIL_NO_ACTION_MESSAGE);
  }

  // S2 Step 3: UPDATE intent with real rail_intent_id from Lengopay.
  // rail_action_url est ecrite ICI, dans le meme UPDATE que le pay_id : une URL
  // enregistree sans son pay_id serait inutilisable, et un pay_id sans son URL
  // laisserait l'acheteur sans page a ouvrir des qu'il quitte l'ecran.
  const { error: updateErr } = await sb
    .from('payment_intents')
    .update({
      rail_intent_id:  initResp.payId,
      rail_status:     'pending',
      rail_action_url: railActionUrl(nextStep),
      // PayCard : l'etat a repasser tel quel a la finalisation. Ecrit dans le
      // MEME UPDATE que le pay_id — separes, un redemarrage entre les deux
      // laisserait une intention impossible a confirmer.
      ...(initResp.context ? { rail_context: initResp.context } : {}),
      updated_at:      new Date().toISOString(),
    })
    .eq('id', intentRow.id);
  if (updateErr) {
    // Edge case: Lengopay has the intent, our row has the placeholder.
    // Cron CAN'T poll this rail_intent_id (it's our placeholder, not Lengopay's).
    // Mark intent failed + cancel order; log heavily so ops can manually
    // reconcile against Lengopay's pay_id.
    console.error('[place-order] CRITICAL intent UPDATE failed post-init', {
      intent_id: intentRow.id, pay_id: initResp.payId, error: updateErr,
    });
    await sb.rpc('process_intent_outcome', {
      p_intent_id:       intentRow.id,
      p_terminal_status: 'failed',
      p_rail_status:     'pending',
      p_error_code:      'INTENT_UPDATE_FAILED',
      p_error_message:   `pay_id=${initResp.payId} update_err=${updateErr.message}`.slice(0, 500),
    });
    throwApi('INTERNAL_ERROR', 500, 'Erreur enregistrement intent');
  }

  // Return the merged final intent (DB row + real rail_intent_id from response).
  const finalIntent: PaymentIntentRow = {
    ...(intentRow as PaymentIntentRow),
    rail_intent_id: initResp.payId,
    rail_status: 'pending',
    rail_action_url: railActionUrl(nextStep),
  };
  // Buyer-only response path (rail flow); never add scan_token to the SELECT
  // or pass opts to mapOrder — scanToken stays undefined.
  //
  // `next_step` dit a l'ecran quoi faire tout de suite : sonder (Orange/MTN),
  // ouvrir la page (Soutra Money), ou demander le code (Kulu). Il n'est PAS
  // filtre du cache d'idempotence, contrairement au client_secret Stripe : un
  // reessai avec la meme cle doit retrouver sa page de paiement, sinon
  // l'acheteur est bloque. Une page Lengopay reclame de toute façon son code au
  // proprietaire du portefeuille — elle ne debite personne toute seule.
  return {
    body: {
      order: mapOrder(orderRow),
      intent: mapPaymentIntent(finalIntent),
      next_step: nextStep,
    },
  };
}, stripPaymentSecret));
