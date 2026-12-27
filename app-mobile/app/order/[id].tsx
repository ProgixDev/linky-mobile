import { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Image } from 'expo-image';
import QRCode from 'react-native-qrcode-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Text } from '../../src/components/primitives/Text';
import { Card } from '../../src/components/primitives/Card';
import { Button } from '../../src/components/primitives/Button';
import { TopBar } from '../../src/components/nav/TopBar';
import { MicroLabel } from '../../src/components/lists/SectionHeader';
import { I } from '../../src/icons/Icon';
import { formatGNF } from '../../src/lib/format';
import { priceWithFeeGnf } from '../../src/lib/fees';
import { useBuyerCancelOrder, useOrder } from '../../src/data/queries';
import { toToastMessage } from '../../src/lib/api';
import type { Order } from '../../src/data/types';
import { useAuth } from '../../src/stores/auth';
import { OrderResolutionBanner } from '../../src/components/orders/OrderResolutionBanner';
import { DetailStateScreen } from '../../src/components/feedback/DetailState';
import { useToast } from '../../src/components/feedback/Toast';
import { useShop } from '../../src/data/queries/shops';
import { orderInvoiceAvailable, shareOrderInvoicePdf } from '../../src/lib/orderInvoicePdf';

// Phase I.9 — stage display label resolved via i18n at render. The
// eventLabel matchers (used to find the row in order.events) stay FR-only
// because they're stable backend strings the server writes ; matching by
// translated UI label would break the moment a non-FR client opens a
// previously-paid order.
//
// CINQ ETAPES depuis le 2026-12-24 (client, message vocal) : une etape
// « En cours de preparation » s'intercale entre le sequestre et la remise. C'est
// la fenetre ou l'acheteur peut encore annuler. ATTENTION aux noms : le statut
// serveur 'preparing' veut dire que le vendeur a DEJA marque l'envoi / la mise
// a disposition (set-order-tracking) — il correspond a « En cours de remise ».
// La preparation, elle, c'est le statut 'paid'.
const STAGE_DEFS: Array<{
  key: string;
  labelKey: string;
  labelKeyCod?: string;
  // either of these matches an event row :
  eventKind?: string;
  eventLabel?: string;
  eventLabelCod?: string;
}> = [
  // En ligne, l'etape 1 est le paiement : sa date est celle du paiement.
  { key: 'payment', labelKey: 'order.stagePaymentDone', labelKeyCod: 'order.stagePlaced', eventLabel: 'Paiement reçu en séquestre', eventLabelCod: 'Commande passée' },
  { key: 'escrow', labelKey: 'order.stagePaid', labelKeyCod: 'order.stagePaidCod', eventLabel: 'Paiement reçu en séquestre' },
  { key: 'preparation', labelKey: 'order.stagePreparation' },
  { key: 'handoff', labelKey: 'order.stagePreparing', eventKind: 'shipped' },
  { key: 'released', labelKey: 'order.stageReleased', eventLabel: 'Réception confirmée' },
];

/** La remise est engagee : vendeur qui a marque l'envoi, ou livreur qui a le colis. */
function handoffStarted(order: Order): boolean {
  const d = order.delivery?.status;
  return (
    order.status === 'preparing' ||
    order.status === 'delivered' ||
    d === 'in_transit' ||
    d === 'delivered' ||
    d === 'failed'
  );
}

/** Index de l'etape atteinte (-1 : rien encore, commande en ligne pas payee). */
function stageIndexOf(order: Order, isCod: boolean): number {
  if (order.status === 'released') return 4;
  if (order.status === 'disputed') return 3;
  if (handoffStarted(order)) return 3;
  if (order.status === 'paid') return 2;
  if (order.status === 'placed') return isCod ? 0 : -1;
  return 2;
}

/**
 * Commande arretee avant son terme (client 2026-12-25 : « le process doit
 * s'arreter la lorsque j'annule ma commande et doit mentionner "Commande
 * annulee" »). Avant, une commande annulee retombait sur l'etape 2 et le suivi
 * affichait encore « En cours de remise » et « Remise confirmee ».
 * Remboursee apres une annulation de l'acheteur = annulee, pour lui.
 */
function endedAs(order: Order): 'cancelled' | 'refunded' | null {
  if (order.status === 'cancelled') return 'cancelled';
  if (order.status === 'refunded') {
    return order.events.some((e) => (e as { kind?: string }).kind === 'buyer_cancel')
      ? 'cancelled'
      : 'refunded';
  }
  return null;
}

/**
 * Derniere etape REELLEMENT atteinte avant l'arret, lue dans les evenements
 * (le statut, lui, ne dit plus rien une fois annule). Payee ou confirmee sans
 * envoi : on etait en preparation.
 */
function reachedBeforeEnd(order: Order, isCod: boolean): number {
  const ev = order.events as Array<{ kind?: string; label?: string }>;
  if (ev.some((e) => e.kind === 'shipped')) return 3;
  const confirmed = isCod
    ? ev.some((e) => typeof e.label === 'string' && e.label.startsWith('Commande confirm'))
    : ev.some((e) => e.label === 'Paiement reçu en séquestre');
  if (confirmed) return 2;
  return isCod ? 0 : -1;
}

/**
 * « Total paye » seulement si l'argent est VRAIMENT parti. Avant le
 * 2026-12-25, une commande en especes annulee affichait « Total paye 20 250
 * GNF » juste sous « Tu n'as rien a payer ».
 */
function totalLabelKey(order: Order, isCod: boolean): string {
  if (isCod) {
    if (endedAs(order)) return 'order.totalPlain';
    return order.status === 'released' ? 'order.totalPaid' : 'order.totalDueCod';
  }
  if (order.status === 'placed') return 'order.totalPlain';
  if (endedAs(order) && reachedBeforeEnd(order, false) < 1) return 'order.totalPlain';
  return 'order.totalPaid';
}

/** La date de l'arret : l'evenement qui l'a cause, sinon le dernier. */
function endedAt(order: Order): string | null {
  const ev = order.events as Array<{ kind?: string; at: string }>;
  const cause = ev.find((e) => e.kind === 'buyer_cancel' || e.kind === 'unpaid_expired');
  return (cause ?? ev[ev.length - 1])?.at ?? null;
}

/**
 * Le bouton n'est qu'un AFFICHAGE : buyer_cancel_order decide seul et refuse
 * hors fenetre. Especes et don : rien au sequestre, 'placed' compte aussi.
 */
function buyerCanCancel(order: Order): boolean {
  if (handoffStarted(order)) return false;
  const noMoney = order.paymentMethod === 'cod' || (order.paymentMethod as string) === 'gift';
  return noMoney ? order.status === 'placed' || order.status === 'paid' : order.status === 'paid';
}

export default function OrderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { data: order, isLoading, isError, refetch } = useOrder(id);
  const meId = useAuth((s) => s.user?.id ?? s.authUserId);
  const meName = useAuth((s) => s.user?.display_name ?? '');
  // Le nom de la boutique, pour la facture. Meme cle que la fiche produit : en
  // general deja en cache.
  const { data: shop } = useShop(order?.shopId);
  const { show } = useToast();
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  // ESPÈCES : Linky ne détient rien sur une commande payée à la livraison — ni
  // « séquestre » ni « paiement reçu » ne seraient vrais (2026-12-24).
  const isCod = order?.paymentMethod === 'cod';
  const STAGES = useMemo(
    () => STAGE_DEFS.map((s) => ({
      ...s,
      label: t(isCod && s.labelKeyCod ? s.labelKeyCod : s.labelKey),
      eventLabel: isCod && s.eventLabelCod ? s.eventLabelCod : s.eventLabel,
    })),
    [t, isCod],
  );
  const cancelOrder = useBuyerCancelOrder();

  if (isLoading || isError || !order) {
    return (
      <DetailStateScreen
        loading={isLoading}
        title={t('order.fallbackTitle')}
        onRetry={() => void refetch()}
      />
    );
  }

  const idx = stageIndexOf(order, isCod);
  const ended = endedAs(order);
  // Arretee : seules les etapes atteintes restent, toutes faites, puis la ligne
  // de fin. Sinon : le suivi complet.
  const shownStages = ended ? STAGES.slice(0, reachedBeforeEnd(order, isCod) + 1) : STAGES;
  const doneBefore = ended ? shownStages.length : idx;
  const endedDate = ended ? endedAt(order) : null;

  const isBuyer = !!meId && meId === order.buyerId;
  const isSeller = !!meId && meId === order.sellerId;
  // Phase X.9 — 'preparing' added. set-order-tracking (X.6b) flips paid orders
  // to 'preparing' the moment the seller marks them shipped ; without this
  // widening the buyer's scan CTA and the seller's QR card both vanish the
  // instant the package leaves, which is exactly when both surfaces matter
  // most. confirm_order_receipt + dispute_order accept 'preparing' too post-X9.
  const inHandoffWindow =
    order.status === 'paid' || order.status === 'preparing' || order.status === 'delivered';
  const livreurHasIt = !!order?.delivery && order.delivery.status !== 'unassigned';
  // Le QR porte le secret scan_token. ⚠️ CE COMMENTAIRE DISAIT L'INVERSE
  // jusqu'au 2026-09-08 : « BOTH buyer and seller receive scanToken … the
  // seller still gets it for the legacy printed-QR path ». C'etait vrai, et
  // c'etait le trou : seller_confirm_pickup libere le sequestre sur le seul bon
  // scan_token, donc un vendeur qui le lisait par l'API pouvait s'auto-payer
  // sans que l'acheteur soit la. Ferme le 2026-09-07 (c7af5d4).
  //
  // Aujourd'hui : get-order ne rend scanToken qu'a l'ACHETEUR. Celui qui remet
  // la marchandise — vendeur ou livreur — le lit avec sa CAMERA, au moment de
  // la remise. C'est cette presence physique qui fait la serrure.
  // order.scanToken est donc null pour un vendeur, et le bloc QR ne s'affiche
  // que pour l'acheteur (isBuyer && … && qrPayload, plus bas).
  const qrPayload = order.scanToken
    ? `linky://order/${order.id}/confirm?token=${order.scanToken}`
    : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('order.trackingTitle')} back subtitle={`#${order.reference}`} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      >
        {(isBuyer || isSeller) && (
          <OrderResolutionBanner order={order} viewerRole={isBuyer ? 'buyer' : 'seller'} />
        )}
        {/* An order can hold SEVERAL articles from the same shop (client
            2026-08-05). `items` carries them all ; older orders have none, so
            we fall back to the legacy single-article snapshot. */}
        <Card padding={12}>
          {(order.items && order.items.length > 0
            ? order.items
            : [{
                productId: order.productId,
                title: order.productSnapshot.title,
                photo: order.productSnapshot.photo,
                quantity: order.quantity,
                unitPriceGnf: order.productSnapshot.priceGnf,
                amountGnf: order.productSnapshot.priceGnf * order.quantity,
              }]
          ).map((it, idx) => (
            <View
              // (article, declinaison) et non l'article seul : une commande
              // peut porter le 41 ET le 44 de la meme chaussure depuis que le
              // doublon se compte par combinaison (20260928_03). L'ecran
              // vendeur le fait deja ainsi.
              key={`${it.productId}:${(it as { variantLabel?: string }).variantLabel ?? ''}`}
              style={{
                flexDirection: 'row',
                gap: 10,
                alignItems: 'center',
                marginTop: idx === 0 ? 0 : 12,
                paddingTop: idx === 0 ? 0 : 12,
                borderTopWidth: idx === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}
            >
              <Image
                source={it.photo}
                style={{ width: 56, height: 56, borderRadius: 10, backgroundColor: colors.bgSunken }}
                contentFit="cover"
              />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '600' }} numberOfLines={2}>
                  {it.title}
                </Text>
                <Text
                  variant="micro"
                  tone="muted"
                  style={{ letterSpacing: 0, textTransform: 'none' }}
                >
                  {/* LA COMBINAISON AVANT LA QUANTITE. Sur la meme ligne :
                      « 41 · Noire · 2 articles » tient sur un petit ecran, et
                      c'est l'information que le vendeur doit lire pour preparer
                      le bon exemplaire. */}
                  {[(it as { variantLabel?: string }).variantLabel, t('order.qty', { count: it.quantity })]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text style={{ fontWeight: '600', fontSize: 14, fontVariant: ['tabular-nums'] }}>
                {/* Prix ACHETEUR : la LISTE des commandes affiche order.totalGnf,
                    frais compris. Montrer ici le prix vendeur faisait deux
                    chiffres pour la meme commande, sans rien pour expliquer
                    l'ecart — un acheteur qui verifie en conclut qu'on lui a
                    pris 5 % de trop. */}
                {formatGNF(priceWithFeeGnf(it.unitPriceGnf))}
              </Text>
            </View>
          ))}
        </Card>

        {/* Ce que l'acheteur a REELLEMENT paye, repris des montants SERVEUR
            (amountGnf + feesGnf + deliveryFeeGnf = totalGnf). Sans ce bloc,
            l'ecran n'affichait que des prix unitaires et aucun total : le seul
            endroit ou l'acheteur pouvait recouper son paiement lui manquait. */}
        <Card padding={12} style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
              {`Sous-total (${t('common.feesIncluded').toLowerCase()})`}
            </Text>
            <Text style={{ fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              {formatGNF(order.amountGnf + order.feesGnf)}
            </Text>
          </View>
          {(order.deliveryFeeGnf ?? 0) > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
                {t('checkout.delivery')}
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                {formatGNF(order.deliveryFeeGnf ?? 0)}
              </Text>
            </View>
          )}
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 6 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 14, fontWeight: '700' }}>{t(totalLabelKey(order, isCod))}</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {formatGNF(order.totalGnf)}
            </Text>
          </View>
        </Card>

        {/* TELECHARGER LA FACTURE (client 2026-12-23, « comme dans la partie
            Immo »). Acheteur seulement, commande payee seulement : voir
            src/lib/orderInvoicePdf.ts. Masque sur un binaire sans le module
            d'impression, au lieu d'une action qui echouerait. */}
        {isBuyer && orderInvoiceAvailable(order) && (
          <Button
            variant="outline"
            block
            style={{ marginTop: 12 }}
            label={invoiceBusy ? t('order.preparingInvoice') : t('order.downloadInvoice')}
            leading={<I.download size={16} color={colors.text} />}
            disabled={invoiceBusy}
            onPress={async () => {
              setInvoiceBusy(true);
              try {
                const err = await shareOrderInvoicePdf(order, {
                  shopName: shop?.name,
                  buyerName: meName,
                });
                if (err) show(err, 'danger');
              } finally {
                setInvoiceBusy(false);
              }
            }}
          />
        )}

        {/* Mode de réception (client 2026-07-30). 'delivery' par défaut pour les
            commandes historiques sans le champ. */}
        <Card padding={12} style={{ marginTop: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            {order.deliveryMode === 'pickup' ? (
              <I.store size={16} color={colors.primary} />
            ) : (
              <I.truck size={16} color={colors.primary} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '600' }}>
                {order.deliveryMode === 'pickup' ? 'Retrait sur place' : 'Livraison à domicile'}
              </Text>
              <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
                {order.deliveryMode === 'pickup'
                  ? 'À récupérer à la boutique'
                  : `Livraison assurée par Linky${order.deliveryFeeGnf ? ` — ${formatGNF(order.deliveryFeeGnf)}` : ''}`}
              </Text>
            </View>
          </View>
        </Card>

        {/* Live courier tracking — only while a delivery is assigned/en route. */}
        {isBuyer &&
          (order.delivery?.status === 'assigned' || order.delivery?.status === 'in_transit') && (
            <View style={{ marginTop: 14 }}>
              <Button
                variant="primary"
                block
                label={t('order.trackCourier')}
                leading={<I.truck size={16} color="#FFFFFF" />}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any -- /track typedRoute regenerates next start
                onPress={() => router.push(`/track/${order.id}` as any)}
              />
              {/* Appeler son livreur (client 2026-12-27) : le serveur ne rend ce
                  numéro qu'à l'acheteur, et seulement course vivante. */}
              {!!order.delivery?.livreurPhone && (
                <View style={{ marginTop: 8 }}>
                  <Button
                    variant="secondary"
                    block
                    label={t('order.callCourier', { phone: order.delivery.livreurPhone })}
                    leading={<I.phone size={16} color={colors.text} />}
                    onPress={() => {
                      void Linking.openURL(`tel:${order.delivery?.livreurPhone}`).catch(() => {});
                    }}
                  />
                </View>
              )}
            </View>
          )}

        <View style={{ marginTop: 18 }}>
          <MicroLabel label={t(isCod ? 'order.stageStatusCod' : 'order.stageStatus')} />
          <Card padding={16}>
            {shownStages.map((s, i, arr) => {
              const done = i < doneBefore;
              const current = !ended && i === idx;
              const action = !ended && i === arr.length - 1 && !done && !current;
              // Match by event identity (kind/label), not by array index — events
              // can arrive out of expected order or skip stages (place→pay→ship
              // can fold to a single batch on offline replays).
              const stageEvent = order.events.find(
                (ev) =>
                  (s.eventKind && (ev as { kind?: string }).kind === s.eventKind) ||
                  (s.eventLabel && ev.label === s.eventLabel),
              ) as { at: string; label?: string; tracking?: string; carrier?: string } | undefined;
              return (
                <View key={s.key} style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ alignItems: 'center' }}>
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 999,
                        backgroundColor:
                          done || current ? colors.primary : action ? colors.accent : colors.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        shadowColor: current ? colors.primary : 'transparent',
                        shadowOpacity: current ? 0.3 : 0,
                        shadowRadius: 0,
                      }}
                    >
                      {(done || current) && <I.check size={12} color="#FFFFFF" stroke={3} />}
                    </View>
                    {(i < arr.length - 1 || !!ended) && (
                      <View
                        style={{
                          width: 2,
                          flex: 1,
                          // Arretee : vert entre etapes faites, gris vers la ligne de fin.
                          backgroundColor: (ended ? i < arr.length - 1 : i < idx)
                            ? colors.primary
                            : colors.border,
                          marginTop: 2,
                          minHeight: 30,
                        }}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1, paddingBottom: i < arr.length - 1 || ended ? 22 : 0 }}>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '600',
                        color: done || current || action ? colors.text : colors.textMuted,
                      }}
                    >
                      {s.label}
                    </Text>
                    <Text
                      variant="micro"
                      tone="muted"
                      style={{ marginTop: 2, letterSpacing: 0, textTransform: 'none' }}
                    >
                      {stageEvent
                        ? new Date(stageEvent.at).toLocaleString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : action
                          ? t('order.stageActionRequired')
                          : ''}
                    </Text>
                    {stageEvent?.tracking && (
                      <Text
                        variant="micro"
                        tone="muted"
                        style={{ marginTop: 2, letterSpacing: 0, textTransform: 'none' }}
                      >
                        {t('order.stageTracking', {
                          tracking: stageEvent.tracking,
                          carrier: stageEvent.carrier
                            ? t('order.stageCarrierSuffix', { carrier: stageEvent.carrier })
                            : '',
                        })}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
            {ended && (
              <View style={{ flexDirection: 'row', gap: 12 }} testID="order-stage-ended">
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 999,
                    backgroundColor: colors.danger,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <I.close size={12} color="#FFFFFF" stroke={3} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.danger }}>
                    {t(ended === 'cancelled' ? 'order.stageCancelled' : 'order.stageRefunded')}
                  </Text>
                  {endedDate && (
                    <Text
                      variant="micro"
                      tone="muted"
                      style={{ marginTop: 2, letterSpacing: 0, textTransform: 'none' }}
                    >
                      {new Date(endedDate).toLocaleString('fr-FR', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  )}
                </View>
              </View>
            )}
          </Card>
        </View>

        {/* ANNULER LA COMMANDE (client 2026-12-24) : possible pendant la
            preparation, plus des que la remise commence. Alerte de
            confirmation parce qu'un remboursement deplace de l'argent. */}
        {isBuyer && buyerCanCancel(order) && (
          <View style={{ marginTop: 14 }}>
            <Button
              variant="outline"
              block
              label={t('order.cancelOrder')}
              disabled={cancelOrder.isPending}
              loading={cancelOrder.isPending}
              onPress={() =>
                Alert.alert(
                  t('order.cancelConfirmTitle'),
                  isCod || (order.paymentMethod as string) === 'gift'
                    ? t('order.cancelConfirmBodyCod')
                    : t('order.cancelConfirmBody', { montant: formatGNF(order.totalGnf) }),
                  [
                    { text: t('order.keepOrder'), style: 'cancel' },
                    {
                      text: t('order.cancelOrderConfirm'),
                      style: 'destructive',
                      onPress: () =>
                        cancelOrder.mutate(order.id, {
                          onSuccess: (res) =>
                            show(
                              res.status === 'refunded'
                                ? t('order.cancelledRefundedToast', { montant: formatGNF(res.refunded_gnf) })
                                : t('order.cancelledToast'),
                              'success',
                            ),
                          onError: (e) => {
                            void refetch();
                            show(toToastMessage(e, t('order.cancelFailed')), 'danger');
                          },
                        }),
                    },
                  ],
                )
              }
            />
            <Text
              variant="micro"
              tone="muted"
              style={{ marginTop: 6, textAlign: 'center', letterSpacing: 0, textTransform: 'none' }}
            >
              {t('order.cancelWindowHint')}
            </Text>
          </View>
        )}

        {isBuyer && order.status === 'released' && !order.hasReviewed && (
          <View style={{ marginTop: 18 }}>
            <Card padding={16}>
              <Text variant="bodyMSemibold">{t('order.howWasIt')}</Text>
              <Text
                variant="micro"
                tone="muted"
                style={{ marginTop: 4, letterSpacing: 0, textTransform: 'none' }}
              >
                {t('order.reviewHelps')}
              </Text>
              <Button
                style={{ marginTop: 12 }}
                variant="primary"
                block
                label={t('order.rateShop')}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any -- /review typedRoute regenerates next start
                onPress={() => router.push(`/review/${order.id}` as any)}
              />
            </Card>
          </View>
        )}

        {isBuyer && inHandoffWindow && qrPayload && (
          <>
            <View style={{ marginTop: 18 }}>
              <MicroLabel label={t('order.buyerQrLabel')} />
              <Card padding={20}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}
                >
                  <I.qr size={16} color={colors.text} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>
                    {t('order.buyerQrTitle')}
                  </Text>
                </View>
                {/* Phase LIVREUR — primary handoff path : the buyer's on-screen
                    QR is what the livreur scans with the Linky Driver app to
                    confirm delivery + release escrow. Same QRCode component
                    the seller uses on the legacy printed-QR side, just with
                    the buyer's now-permitted scanToken. */}
                <View
                  style={{
                    alignSelf: 'center',
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <QRCode value={qrPayload} size={180} backgroundColor="#FFFFFF" color="#0E1311" />
                </View>
                <Text
                  variant="micro"
                  tone="muted"
                  style={{
                    alignSelf: 'center',
                    marginTop: 10,
                    letterSpacing: 0,
                    textTransform: 'none',
                  }}
                >
                  #{order.reference}
                </Text>
                <Text
                  style={{
                    marginTop: 14,
                    fontSize: 12.5,
                    color: colors.textMuted,
                    lineHeight: 18,
                    textAlign: 'center',
                  }}
                >
                  {t('order.buyerQrBody')}
                </Text>
              </Card>
            </View>

            {/* Client 2026-08-22 : « le client ne scanne jamais un QR, il
                genere seulement un QR pour sa commande ». Le bouton
                « Scanner le QR du colis » qui se trouvait ici a donc ete
                retire. L'acheteur AFFICHE, celui qui remet la marchandise
                SCANNE — le livreur pour une livraison, le vendeur pour un
                retrait (seller-confirm-pickup). */}
            <View style={{ marginTop: 14 }}>
              <Button
                variant="ghost"
                size="sm"
                block
                style={{ marginTop: 8 }}
                label={t('order.reportProblem')}
                leading={<I.warn size={14} color={colors.danger} />}
                onPress={() => router.push(`/dispute/${order.id}`)}
              />
            </View>
          </>
        )}

        {/* VENDEUR — client 2026-08-22 : il ne montre plus un QR a scanner, il
            SCANNE celui affiche sur le telephone de l'acheteur. C'est ce qui
            garantit la remise : le code n'existe que sur l'ecran de l'acheteur,
            donc le vendeur ne peut liberer les fonds qu'en sa presence. Si un
            livreur est assigne, le serveur refuse (LIVREUR_ASSIGNED) — c'est
            lui qui confirme. Le QR affiche par le vendeur, vestige du chemin ou
            l'acheteur scannait, a ete retire. */}
        {/* Meme garde que l'ecran vendeur (seller/orders/[id]) : des qu'un
            livreur a pris la commande, c'est LUI qui scanne. Sans ce filtre le
            vendeur voyait le bouton, scannait, et se prenait un refus serveur
            (LIVREUR_ASSIGNED) sans comprendre pourquoi. */}
        {isSeller && inHandoffWindow && !livreurHasIt && (
          <View style={{ marginTop: 18 }}>
            <MicroLabel label={t('order.deliveryCodeLabel')} />
            <Card padding={20}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <I.qr size={16} color={colors.text} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>
                  {t('order.confirmHandover')}
                </Text>
              </View>
              <Text
                style={{
                  fontSize: 12.5,
                  color: colors.textMuted,
                  lineHeight: 18,
                  marginBottom: 14,
                }}
              >
                {t('order.handoverQrHelp')}
              </Text>
              <Button
                variant="primary"
                block
                label={t('order.scanBuyerQr')}
                leading={<I.qr size={16} color="#FFFFFF" />}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any -- /scan typedRoute regenerates next start
                onPress={() => router.push('/scan' as any)}
              />
            </Card>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
