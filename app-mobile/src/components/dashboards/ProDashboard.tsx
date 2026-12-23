import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  Star,
  BarChart3,
  ArrowUpRight,
  Package,
  Clock,
  Building2,
  KeyRound,
  MapPin,
  BedDouble,
  Trash2,
  Check,
  Pause,
  CircleDot,
  Pencil,
  Zap,
  ChevronRight,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../primitives/Text';
import { NoiseOverlay } from '../visuals/NoiseOverlay';
import { haptic } from '../../lib/haptics';
import { formatGNF } from '../../lib/format';
import {
  useMyProducts,
  useMyShop,
  useMyShops,
  useMyProperties,
  useSetProductStatus,
  useSetPropertyStatus,
  useDeleteProduct,
  useDeleteProperty,
} from '../../data/queries';
import type { WalletKind } from '../../data/types';
import { useWallet } from '../../data/queries/wallet';
import { useQueryClient } from '@tanstack/react-query';
import { Sheet } from '../sheets/Sheet';
import { useToast } from '../feedback/Toast';
import { ApiError, toToastMessage } from '../../lib/api';

export type ProMode = 'shop' | 'estate';

// Phase U.0-B3 — EMPTY_BARS removed with the fake RevenueHero. The new
// WalletHero (defined below) shows real wallet balance from useWallet.

// =================================================================
// Identity pill — shared header element
// =================================================================

export function IdentityPill({ mode }: { mode: ProMode }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  // Boutique and agence immo are SEPARATE profiles (client 2026-08-07) — each
  // with its own name, logo, cover and city. This pill shows the one belonging
  // to the mode the dashboard is currently in; it used to show shops[0] for
  // both, so an agent editing « son agence » was really editing his boutique.
  const isShop = mode === 'shop';
  const { data: myShop, isSuccess } = useMyShop(isShop ? 'shop' : 'agency');
  const noShop = isSuccess && !myShop;

  const name = myShop?.name ?? (isShop ? t('proDashboard.identityCreateShop') : t('proDashboard.identityCreateAgency'));
  const subtitle = noShop
    ? t('proDashboard.identitySubTapToCreate')
    : (isShop ? t('proDashboard.identitySubShop') : t('proDashboard.identitySubAgency'));
  const avatar = myShop?.avatar;

  return (
    <Pressable
      onPress={() => {
        // No profile yet on THIS side → scaffold it via the publish flow ;
        // existing one → personalize it. The kind param keeps an agent editing
        // his agence and not the boutique he may also own.
        if (noShop) router.push('/create');
        else router.push(isShop ? '/shop/edit' : ('/shop/edit?kind=agency' as never));
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingLeft: 6,
        paddingRight: 14,
        height: 48,
        // UN NOM LONG NE DOIT PAS POUSSER LES BOUTONS HORS DE L'ECRAN (client
        // 2026-09-16, agence « Residence Souanou Haidara » : le bouton « + » de
        // publication etait coupe a droite). En React Native un element de
        // rangee ne retrecit PAS par defaut (flexShrink vaut 0, contrairement au
        // web) : la pastille prenait toute sa largeur naturelle, l'espaceur
        // tombait a zero et la cloche puis « + » debordaient. flexShrink laisse
        // la pastille ceder la place ; la cloche et « + », a largeur fixe, ne
        // retrecissent pas.
        flexShrink: 1,
        minWidth: 0,
        borderRadius: 999,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: noShop ? colors.primary : colors.border,
        borderStyle: noShop ? 'dashed' : 'solid',
      }}
    >
      {avatar ? (
        <Image
          source={avatar}
          style={{ width: 36, height: 36, borderRadius: 999, backgroundColor: colors.bgSunken }}
          contentFit="cover"
        />
      ) : (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 999,
            backgroundColor: colors.bgSunken,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isShop ? (
            <Package size={16} color={colors.textMuted} strokeWidth={1.75} />
          ) : (
            <Building2 size={16} color={colors.textMuted} strokeWidth={1.75} />
          )}
        </View>
      )}
      {/* La colonne de texte doit AUSSI pouvoir retrecir : sans cela,
          numberOfLines={1} ne se declenche jamais, le texte n'etant jamais
          contraint a une largeur plus petite que la sienne. */}
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: 14.5,
            fontWeight: '700',
            color: colors.text,
            letterSpacing: 0,
            lineHeight: 17,
            includeFontPadding: false,
          }}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Text
          style={{
            fontSize: 10,
            fontWeight: '700',
            color: noShop ? colors.primaryDeep : colors.textFaint,
            letterSpacing: 0.4,
            marginTop: 2,
          }}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>
      <ChevronDown size={14} color={colors.textMuted} strokeWidth={2} />
    </Pressable>
  );
}

export function ModeTab({
  Icon,
  label,
  active,
  onPress,
}: {
  Icon: LucideIcon;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      style={{
        flex: 1,
        height: 40,
        borderRadius: 999,
        backgroundColor: active ? colors.bg : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
      }}
    >
      <Icon size={14} color={active ? colors.text : colors.textMuted} strokeWidth={1.75} />
      <Text
        style={{
          fontSize: 13.5,
          fontWeight: '600',
          color: active ? colors.text : colors.textMuted,
          letterSpacing: 0,
          lineHeight: 16,
          includeFontPadding: false,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// =================================================================
// Shop (Vendor) dashboard
// =================================================================

type ManagementTarget = { kind: 'product' | 'property'; id: string; current?: string; title?: string };

export function ShopDashboard() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { data: shops } = useMyShops();
  // The BOUTIQUE specifically — owning an agence immo must not make this
  // dashboard think a boutique already exists (client 2026-08-07).
  const myShop = shops?.find((s) => (s.kind ?? 'shop') === 'shop');
  // Caller's OWN products across EVERY status (active + paused + sold + reserved
  // + pending). Was useProducts({ shopId }) → list-products active-only, so a
  // paused / mark-sold listing VANISHED from the dashboard and could only be
  // recovered from Linky Admin (client 2026-08-03). useMyProducts is server-
  // scoped to the caller via owner_id, so no other seller's stock can leak in.
  const { data: products } = useMyProducts();
  const ownShopIds = new Set((shops ?? []).map((s) => s.id));
  const ownProducts = (products ?? []).filter((p) => ownShopIds.has(p.shopId));
  const setProductStatus = useSetProductStatus();
  const setPropertyStatus = useSetPropertyStatus();
  const deleteProduct = useDeleteProduct();
  const deleteProperty = useDeleteProperty();
  const toast = useToast();
  const qc = useQueryClient();
  const [statusTarget, setStatusTarget] = useState<ManagementTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagementTarget | null>(null);

  // Boutique = PRODUCTS only. Real-estate listings belong to the Immobilier
  // (Estate) dashboard — they were leaking into "Mes annonces" + the counts
  // here (client 2026-07-30).
  const productCount = ownProducts.length;
  const listingCount = productCount;
  const pendingCount = ownProducts.filter((p) => p.status === 'pending').length;
  const activeListingsCount = ownProducts.filter((p) => p.status === 'active').length;

  return (
    <View>
      <View style={{ paddingHorizontal: 20 }}>
        <WalletHero kind="seller" onTap={() => router.push('/wallet/retraits' as never)} />
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {/* Phase T.3 — Booster, Promo, Avis removed (fake / unwired);
              entry links suppressed so nobody routes there organically.
              The screens themselves serve a Bientot disponible state. */}
          <QuickAction
            Icon={Package}
            label={t('proDashboard.qaOrders')}
            onPress={() => router.push('/seller/orders')}
          />
          {/* « Demandes » removed from the Boutique quick actions (client
              2026-07-30). Boost moved UP into this row (client 2026-08-07,
              same change as Immobilier): it was a full-width banner below,
              which cost a whole line to say what a 4th icon says. */}
          <QuickAction
            Icon={Zap}
            label={t('proDashboard.qaBoost')}
            onPress={() => router.push('/pro/boost')}
          />
          <QuickAction
            Icon={ArrowUpRight}
            label={t('proDashboard.qaPayouts')}
            onPress={() => router.push('/wallet/retraits' as never)}
          />
          <QuickAction
            Icon={BarChart3}
            label={t('proDashboard.qaStats')}
            onPress={() => router.push('/pro/stats')}
          />
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 22, flexDirection: 'row', gap: 10 }}>
        <StatTile
          Icon={Package}
          label={t('proDashboard.statListings')}
          value={String(listingCount)}
          sub={
            activeListingsCount > 0
              ? t('proDashboard.statActive', { count: activeListingsCount })
              : t('proDashboard.statNoActive')
          }
        />
        <StatTile
          Icon={Clock}
          label={t('proDashboard.statPending')}
          value={String(pendingCount)}
          sub={pendingCount > 0 ? t('proDashboard.statPendingAction') : t('proDashboard.statPendingNone')}
          subTone={pendingCount > 0 ? 'accent' : undefined}
        />
        <StatTile Icon={Star} label={t('proDashboard.statRating')} value="—" sub={t('proDashboard.statNoReviews')} />
      </View>

      {shops === undefined ? null : !myShop ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 28 }}>
          <SectionTitle title={t('proDashboard.sectionMyListings')} />
          <Pressable
            onPress={() => {
              haptic.light();
              router.push('/create');
            }}
            style={{
              padding: 20,
              borderRadius: 18,
              backgroundColor: colors.card,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: colors.border,
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Package size={20} color={colors.textMuted} strokeWidth={1.75} />
            <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, letterSpacing: 0 }}>
              {t('proDashboard.emptyCreateFirstListing')}
            </Text>
            <Text style={{ fontSize: 11.5, color: colors.textMuted, letterSpacing: 0 }}>
              {t('proDashboard.emptyShopWillBeCreated')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ paddingHorizontal: 20, paddingTop: 28 }}>
          <SectionTitle title={t('proDashboard.sectionMyListings')} />
          {!ownProducts.length ? (
            <View
              style={{
                padding: 20,
                borderRadius: 18,
                backgroundColor: colors.card,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: colors.border,
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Package size={20} color={colors.textMuted} strokeWidth={1.75} />
              <Text style={{ fontSize: 13.5, color: colors.text, fontWeight: '600' }}>
                {t('proDashboard.emptyNoListings')}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                {t('proDashboard.emptyTapPlus')}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {ownProducts.map((p) => (
                <ManagementRow
                  key={`p-${p.id}`}
                  kind="product"
                  title={p.title}
                  price={formatGNF(p.priceGnf)}
                  cover={p.photos[0]}
                  status={p.status}
                  onPress={() => router.push(`/product/${p.id}`)}
                  onStatus={() => setStatusTarget({ kind: 'product', id: p.id, current: p.status })}
                  onDelete={() => setDeleteTarget({ kind: 'product', id: p.id, title: p.title })}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* Status change sheet */}
      <Sheet
        open={!!statusTarget}
        onClose={() => setStatusTarget(null)}
        title={t('proDashboard.manageTitle')}
        snapPoints={['52%']}
      >
        <View style={{ padding: 16, gap: 8 }}>
          {/* Edit the listing content (not just its status). */}
          <Pressable
            onPress={() => {
              const t = statusTarget;
              setStatusTarget(null);
              if (!t) return;
              if (t.kind === 'product') router.push(`/product/edit/${t.id}`);
              else router.push(`/property/edit/${t.id}`);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 14,
              backgroundColor: colors.primarySoft,
              borderWidth: 1,
              borderColor: colors.primary,
            }}
          >
            <Pencil size={16} color={colors.primary} strokeWidth={2.25} />
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primaryDeep }}>{t('proDashboard.manageEditCta')}</Text>
          </Pressable>
          <Text variant="micro" tone="muted" style={{ textTransform: 'none', letterSpacing: 0, marginTop: 4, marginBottom: 2 }}>
            {t('proDashboard.manageStatusLabel')}
          </Text>
          {(statusTarget?.kind === 'property'
            ? [
                { value: 'active' as const, label: t('proDashboard.statusActive'), Icon: CircleDot },
                { value: 'paused' as const, label: t('proDashboard.statusPaused'), Icon: Pause },
                { value: 'reserved' as const, label: t('proDashboard.statusReserved'), Icon: Check },
                { value: 'sold' as const, label: t('proDashboard.statusSold'), Icon: Check },
              ]
            : [
                { value: 'active' as const, label: t('proDashboard.statusActive'), Icon: CircleDot },
                { value: 'paused' as const, label: t('proDashboard.statusPaused'), Icon: Pause },
                { value: 'sold' as const, label: t('proDashboard.statusSold'), Icon: Check },
              ]
          ).map((opt) => (
            <Pressable
              key={opt.value}
              disabled={setProductStatus.isPending || setPropertyStatus.isPending}
              onPress={async () => {
                if (!statusTarget) return;
                try {
                  if (statusTarget.kind === 'product') {
                    await setProductStatus.mutateAsync({ id: statusTarget.id, status: opt.value });
                  } else {
                    await setPropertyStatus.mutateAsync({ id: statusTarget.id, status: opt.value });
                  }
                  toast.show(t('proDashboard.statusToast', { label: opt.label }), 'success');
                  setStatusTarget(null);
                } catch (e: unknown) {
                  console.error('[mes-annonces] status error:', e);
                  toast.show(toToastMessage(e, t('proDashboard.statusError')), 'danger');
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 14,
                backgroundColor: statusTarget?.current === opt.value ? colors.primarySoft : colors.card,
                borderWidth: 1,
                borderColor: statusTarget?.current === opt.value ? colors.primary : colors.border,
              }}
            >
              <opt.Icon size={16} color={colors.text} strokeWidth={2} />
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: colors.text }}>
                {opt.label}
              </Text>
              {statusTarget?.current === opt.value && (
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>{t('proDashboard.statusCurrent')}</Text>
              )}
            </Pressable>
          ))}
        </View>
      </Sheet>

      {/* Delete confirmation sheet */}
      <Sheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t('proDashboard.deleteTitle')}
        snapPoints={['35%']}
      >
        <View style={{ padding: 16, gap: 14 }}>
          <Text style={{ fontSize: 14, color: colors.text }}>
            {t('proDashboard.deleteBody', { title: deleteTarget?.title ?? '' })}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => setDeleteTarget(null)}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontWeight: '700', color: colors.text }}>{t('proDashboard.deleteCancel')}</Text>
            </Pressable>
            <Pressable
              disabled={deleteProduct.isPending || deleteProperty.isPending}
              onPress={async () => {
                if (!deleteTarget) return;
                try {
                  if (deleteTarget.kind === 'product') {
                    await deleteProduct.mutateAsync(deleteTarget.id);
                  } else {
                    await deleteProperty.mutateAsync(deleteTarget.id);
                  }
                  toast.show(t('proDashboard.deleteSuccess'), 'success');
                  setDeleteTarget(null);
                } catch (e: unknown) {
                  console.error('[mes-annonces] delete error:', e);
                  // 404 means the row is already gone (stale list, double-tap, or another
                  // session deleted it). Treat as success — refresh the lists so the row
                  // disappears, dismiss the sheet, soft toast.
                  if (e instanceof ApiError && e.status === 404) {
                    qc.invalidateQueries({ queryKey: ['products'] });
                    qc.invalidateQueries({ queryKey: ['my-properties'] });
                    qc.invalidateQueries({ queryKey: ['my-shops'] });
                    toast.show(t('proDashboard.deleteAlready'), 'info');
                    setDeleteTarget(null);
                    return;
                  }
                  toast.show(toToastMessage(e, t('proDashboard.deleteError')), 'danger');
                }
              }}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                backgroundColor: colors.danger,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: (deleteProduct.isPending || deleteProperty.isPending) ? 0.6 : 1,
              }}
            >
              <Text style={{ fontWeight: '700', color: '#FFFFFF' }}>
                {(deleteProduct.isPending || deleteProperty.isPending) ? t('proDashboard.deleteCtaBusy') : t('proDashboard.deleteCta')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Sheet>
    </View>
  );
}

function ManagementRow({
  kind,
  title,
  price,
  cover,
  status,
  onPress,
  onStatus,
  onDelete,
}: {
  kind: 'product' | 'property';
  title: string;
  price: string;
  cover: string;
  status: string;
  onPress: () => void;
  onStatus: () => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const statusLabel =
    status === 'paused' ? t('proDashboard.statusPaused')
    : status === 'sold' ? t('proDashboard.statusSold')
    : status === 'reserved' ? t('proDashboard.statusReserved')
    : status === 'pending' ? t('proDashboard.statusPending')
    : t('proDashboard.statusActive');
  const statusTone =
    status === 'active' ? colors.primarySoft
    : status === 'paused' ? colors.bgSunken
    : colors.accentSoft;
  const statusFg =
    status === 'active' ? colors.primaryDeep
    : status === 'paused' ? colors.textMuted
    : colors.accentText;
  return (
    <Pressable
      onPress={onPress}
      style={{
        padding: 12,
        borderRadius: 16,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
      }}
    >
      <Image
        source={cover}
        style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: colors.bgSunken }}
        contentFit="cover"
      />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 9.5, fontWeight: '700', color: colors.textFaint, letterSpacing: 0.4 }}>
          {kind === 'product' ? t('proDashboard.kindProduct') : t('proDashboard.kindProperty')}
        </Text>
        <Text
          numberOfLines={1}
          style={{ fontSize: 13.5, fontWeight: '600', color: colors.text, marginTop: 2, letterSpacing: 0 }}
        >
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: '700',
              color: colors.text,
              fontVariant: ['tabular-nums'],
            }}
          >
            {price}
          </Text>
          {/* Reads as a dropdown, not a label (client 2026-08-07): sellers
              were not realizing the status could be changed at all. Taller,
              legible type, an outline and a chevron — the affordance is the
              point, the behaviour (a sheet of choices) is unchanged. */}
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              onStatus();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('proDashboard.a11yChangeStatus', { status: statusLabel })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingLeft: 10,
              paddingRight: 6,
              height: 28,
              borderRadius: 8,
              backgroundColor: statusTone,
              borderWidth: 1,
              borderColor: statusFg,
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: statusFg, letterSpacing: 0.2 }}>
              {statusLabel.toUpperCase()}
            </Text>
            <ChevronDown size={13} color={statusFg} strokeWidth={2.5} />
          </Pressable>
        </View>
      </View>
      <Pressable
        onPress={(e) => {
          e.stopPropagation?.();
          onDelete();
        }}
        hitSlop={6}
        style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={t('proDashboard.a11yDelete')}
      >
        <Trash2 size={16} color={colors.danger} strokeWidth={2} />
      </Pressable>
    </Pressable>
  );
}

// Status + delete sheets — shared by BOTH the Boutique (products) and Immobilier
// (properties) dashboards so the two sides get identical management. Branches on
// target.kind ; the property variant adds the « réservé » status.
function ManagementSheets({
  statusTarget,
  setStatusTarget,
  deleteTarget,
  setDeleteTarget,
}: {
  statusTarget: ManagementTarget | null;
  setStatusTarget: (t: ManagementTarget | null) => void;
  deleteTarget: ManagementTarget | null;
  setDeleteTarget: (t: ManagementTarget | null) => void;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const setProductStatus = useSetProductStatus();
  const setPropertyStatus = useSetPropertyStatus();
  const deleteProduct = useDeleteProduct();
  const deleteProperty = useDeleteProperty();
  const toast = useToast();
  const qc = useQueryClient();
  return (
    <>
      {/* Status change sheet */}
      <Sheet
        open={!!statusTarget}
        onClose={() => setStatusTarget(null)}
        title={t('proDashboard.manageTitle')}
        snapPoints={['52%']}
      >
        <View style={{ padding: 16, gap: 8 }}>
          {/* Edit the listing content (not just its status). */}
          <Pressable
            onPress={() => {
              const tgt = statusTarget;
              setStatusTarget(null);
              if (!tgt) return;
              if (tgt.kind === 'product') router.push(`/product/edit/${tgt.id}`);
              else router.push(`/property/edit/${tgt.id}`);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              borderRadius: 14,
              backgroundColor: colors.primarySoft,
              borderWidth: 1,
              borderColor: colors.primary,
            }}
          >
            <Pencil size={16} color={colors.primary} strokeWidth={2.25} />
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primaryDeep }}>{t('proDashboard.manageEditCta')}</Text>
          </Pressable>
          <Text variant="micro" tone="muted" style={{ textTransform: 'none', letterSpacing: 0, marginTop: 4, marginBottom: 2 }}>
            {t('proDashboard.manageStatusLabel')}
          </Text>
          {(statusTarget?.kind === 'property'
            ? [
                { value: 'active' as const, label: t('proDashboard.statusActive'), Icon: CircleDot },
                { value: 'paused' as const, label: t('proDashboard.statusPaused'), Icon: Pause },
                { value: 'reserved' as const, label: t('proDashboard.statusReserved'), Icon: Check },
                { value: 'sold' as const, label: t('proDashboard.statusSold'), Icon: Check },
              ]
            : [
                { value: 'active' as const, label: t('proDashboard.statusActive'), Icon: CircleDot },
                { value: 'paused' as const, label: t('proDashboard.statusPaused'), Icon: Pause },
                { value: 'sold' as const, label: t('proDashboard.statusSold'), Icon: Check },
              ]
          ).map((opt) => (
            <Pressable
              key={opt.value}
              disabled={setProductStatus.isPending || setPropertyStatus.isPending}
              onPress={async () => {
                if (!statusTarget) return;
                try {
                  if (statusTarget.kind === 'product') {
                    await setProductStatus.mutateAsync({ id: statusTarget.id, status: opt.value });
                  } else {
                    await setPropertyStatus.mutateAsync({ id: statusTarget.id, status: opt.value });
                  }
                  toast.show(t('proDashboard.statusToast', { label: opt.label }), 'success');
                  setStatusTarget(null);
                } catch (e: unknown) {
                  console.error('[mes-annonces] status error:', e);
                  toast.show(toToastMessage(e, t('proDashboard.statusError')), 'danger');
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 14,
                backgroundColor: statusTarget?.current === opt.value ? colors.primarySoft : colors.card,
                borderWidth: 1,
                borderColor: statusTarget?.current === opt.value ? colors.primary : colors.border,
              }}
            >
              <opt.Icon size={16} color={colors.text} strokeWidth={2} />
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: colors.text }}>
                {opt.label}
              </Text>
              {statusTarget?.current === opt.value && (
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>{t('proDashboard.statusCurrent')}</Text>
              )}
            </Pressable>
          ))}
        </View>
      </Sheet>

      {/* Delete confirmation sheet */}
      <Sheet
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t('proDashboard.deleteTitle')}
        snapPoints={['35%']}
      >
        <View style={{ padding: 16, gap: 14 }}>
          <Text style={{ fontSize: 14, color: colors.text }}>
            {t('proDashboard.deleteBody', { title: deleteTarget?.title ?? '' })}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => setDeleteTarget(null)}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontWeight: '700', color: colors.text }}>{t('proDashboard.deleteCancel')}</Text>
            </Pressable>
            <Pressable
              disabled={deleteProduct.isPending || deleteProperty.isPending}
              onPress={async () => {
                if (!deleteTarget) return;
                try {
                  if (deleteTarget.kind === 'product') {
                    await deleteProduct.mutateAsync(deleteTarget.id);
                  } else {
                    await deleteProperty.mutateAsync(deleteTarget.id);
                  }
                  toast.show(t('proDashboard.deleteSuccess'), 'success');
                  setDeleteTarget(null);
                } catch (e: unknown) {
                  console.error('[mes-annonces] delete error:', e);
                  if (e instanceof ApiError && e.status === 404) {
                    qc.invalidateQueries({ queryKey: ['products'] });
                    qc.invalidateQueries({ queryKey: ['my-products'] });
                    qc.invalidateQueries({ queryKey: ['my-properties'] });
                    qc.invalidateQueries({ queryKey: ['my-shops'] });
                    toast.show(t('proDashboard.deleteAlready'), 'info');
                    setDeleteTarget(null);
                    return;
                  }
                  toast.show(toToastMessage(e, t('proDashboard.deleteError')), 'danger');
                }
              }}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                backgroundColor: colors.danger,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: (deleteProduct.isPending || deleteProperty.isPending) ? 0.6 : 1,
              }}
            >
              <Text style={{ fontWeight: '700', color: '#FFFFFF' }}>
                {(deleteProduct.isPending || deleteProperty.isPending) ? t('proDashboard.deleteCtaBusy') : t('proDashboard.deleteCta')}
              </Text>
            </Pressable>
          </View>
        </View>
      </Sheet>
    </>
  );
}

// =================================================================
// Estate (Real-estate agent) dashboard
// =================================================================

export function EstateDashboard() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { data: properties } = useMyProperties();
  const myProperties = useMemo(() => (properties ?? []).slice(0, 4), [properties]);
  const [statusTarget, setStatusTarget] = useState<ManagementTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagementTarget | null>(null);

  const totalCount = properties?.length ?? 0;
  const pendingCount = properties?.filter((p) => p.status === 'pending').length ?? 0;
  const leasedCount = properties?.filter((p) => p.status === 'reserved').length ?? 0;

  return (
    <View>
      <View style={{ paddingHorizontal: 20 }}>
        {/* Phase U.0-B3 — Estate shares the wallet hero (the wallet is per-user,
            not per-mode) ; drops the «LOCATIFS» framing since there's no
            rentals-only ledger split in V1. */}
        <WalletHero kind="immo" onTap={() => router.push('/wallet')} />
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {/* Phase T.3 — Baux, Booster, Avis, Mes biens removed (fake /
              dead onPress); the Baux and Booster screens themselves serve
              a Bientot disponible state and Mes biens duplicates the list
              just below. */}
          {/* « Visites » retiree le 2026-09-09 (client : « On peut retirer
              completement tout ce qui est visite. Ils vont utiliser le chat in
              app pour se fixer un rdv »). L'agent prend ses rendez-vous par la
              messagerie ; il ne reste donc aucun ecran a ouvrir ici. */}
          {/* « Baux » renommee « Réservations » le 2026-09-09 (client : « Je
              mettrai Demandes ou Reservation ou Gestion locative »).
              « Demandes » ne couvrait que le premier des quatre groupes de
              l'ecran ; « Gestion locative » exclut les ventes, qui atterrissent
              ici aussi. « Réservations » nomme exactement ce que la liste
              contient — et c'est deja le mot que l'ecran employait tout seul
              (« Aucune réservation reçue »), et celui que voit le locataire en
              face (« Mes réservations »). Un meme objet, un meme mot des deux
              cotes de la transaction. */}
          <QuickAction
            Icon={KeyRound}
            label={t('property.leasesTitle')}
            onPress={() => router.push('/agent/leases' as never)}
          />
          {/* Boost occupe la place liberee par « Demandes » (doublon des
              visites, retire le 2026-08-07), ce qui a aussi retire la banniere
              qui se trouvait sous cette rangee. */}
          <QuickAction
            Icon={Zap}
            label={t('proDashboard.qaBoost')}
            onPress={() => router.push('/pro/boost')}
          />
          <QuickAction
            Icon={ArrowUpRight}
            label={t('proDashboard.qaPayouts')}
            /* La MEME page que la Boutique (client 2026-12-23) : solde,
               « Retirer » et historique. Elle vit hors de /seller, donc un
               agent pur l'ouvre sans se heurter a la garde vendeur. */
            onPress={() => router.push('/wallet/retraits' as never)}
          />
          <QuickAction
            Icon={BarChart3}
            label={t('proDashboard.qaStats')}
            onPress={() => router.push('/pro/stats')}
          />
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 22, flexDirection: 'row', gap: 10 }}>
        <StatTile
          Icon={Building2}
          label={t('proDashboard.statBiens')}
          value={String(totalCount)}
          sub={pendingCount > 0 ? t('proDashboard.statPendingCount', { count: pendingCount }) : t('proDashboard.statPendingNoneEstate')}
        />
        <StatTile
          Icon={KeyRound}
          label={t('proDashboard.statLeased')}
          value={String(leasedCount)}
          sub={leasedCount > 0 ? t('proDashboard.statLeasedSub') : t('proDashboard.statNoneLeased')}
          subTone={leasedCount > 0 ? 'accent' : undefined}
        />
        <StatTile Icon={Star} label={t('proDashboard.statRating')} value="—" sub={t('proDashboard.statNoReviews')} />
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 28 }}>
        <SectionTitle title={t('proDashboard.sectionMyEstates')} />
        {myProperties.length === 0 ? (
          <View
            style={{
              padding: 20,
              borderRadius: 18,
              backgroundColor: colors.card,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: colors.border,
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Building2 size={20} color={colors.textMuted} strokeWidth={1.75} />
            <Text style={{ fontSize: 13.5, color: colors.text, fontWeight: '600' }}>
              {t('proDashboard.emptyNoProperty')}
            </Text>
            <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
              {t('proDashboard.emptyTapPlusProperty')}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {myProperties.map((p) => (
              <PropertyRow
                key={p.id}
                title={p.title}
                price={formatGNF(p.priceGnf)}
                perMonth={!!p.perMonth}
                cover={p.photos[0]}
                district={p.district}
                city={p.city}
                bedrooms={p.bedrooms}
                status={p.status}
                type={p.type}
                onPress={() => router.push(`/property/${p.id}`)}
                onStatus={() => setStatusTarget({ kind: 'property', id: p.id, current: p.status })}
                onDelete={() => setDeleteTarget({ kind: 'property', id: p.id, title: p.title })}
              />
            ))}
          </View>
        )}
      </View>

      <ManagementSheets
        statusTarget={statusTarget}
        setStatusTarget={setStatusTarget}
        deleteTarget={deleteTarget}
        setDeleteTarget={setDeleteTarget}
      />
    </View>
  );
}

// =================================================================
// Shared subcomponents
// =================================================================

// Phase U.0-B3 — was "RevenueHero" rendering literal "0" GNF + a fabricated
// flat bar chart (EMPTY_BARS) as «REVENUS · 30 JOURS» / «REVENUS LOCATIFS».
// Wrong money for any seller with released orders. Now: real wallet balance
// labelled SOLDE DISPONIBLE, same figure as seller/payouts. Loading/error
// degrade gracefully to "—" with a small retry.
// LA CAISSE DU METIER, ET ELLE SEULE (client 2026-09-24 : « la separation des
// differents Wallets "Vendeur" et "Immo" »). C'est CETTE carte qui l'avait
// trouble le 2026-09-09 : la meme, avec le meme solde, s'affichait sur son
// tableau de bord boutique ET sur celui de son agence — il y voyait de l'argent
// sans avoir eu la moindre reservation. Chacune montre desormais sa propre
// caisse, et la ventilation qui la compose.
function WalletHero({
  onTap,
  kind = 'seller',
}: {
  onTap?: () => void;
  kind?: WalletKind;
}) {
  const { t } = useTranslation();
  const wallet = useWallet();
  const isLoading = wallet.isLoading;
  const isError = wallet.isError;
  const amount = kind === 'immo' ? (wallet.data?.immoGnf ?? 0) : (wallet.data?.balanceGnf ?? 0);
  const value = isLoading || isError ? '—' : formatGNF(amount).replace(' GNF', '');
  const subline = isError
    ? t('proDashboard.walletSubError')
    : isLoading
      ? t('proDashboard.walletSubLoading')
      : t('proDashboard.walletSubAvailable');
  return (
    <Pressable onPress={onTap} disabled={!onTap}>
      <View
        style={{
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: '#0A5240',
        }}
      >
        <LinearGradient
          colors={['#118866', '#0A5240', '#063929']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <LinearGradient
          colors={['rgba(232,165,61,0.35)', 'rgba(232,165,61,0)']}
          start={{ x: 1, y: 0 }}
          end={{ x: 0.3, y: 0.6 }}
          style={{
            position: 'absolute',
            top: -40,
            right: -40,
            width: 200,
            height: 200,
            borderRadius: 999,
          }}
        />
        <LinearGradient
          colors={['rgba(120,220,180,0.18)', 'rgba(120,220,180,0)']}
          start={{ x: 0, y: 1 }}
          end={{ x: 0.6, y: 0.4 }}
          style={{
            position: 'absolute',
            bottom: -50,
            left: -30,
            width: 220,
            height: 220,
            borderRadius: 999,
          }}
        />
        <NoiseOverlay />

        <View style={{ padding: 20 }}>
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: 'rgba(255,255,255,0.65)',
              letterSpacing: 0.6,
            }}
          >
            {t('proDashboard.walletBalanceLabel')}
          </Text>

          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 14 }}>
            <Text
              style={{
                fontSize: 38,
                fontWeight: '700',
                color: '#FFFFFF',
                lineHeight: 44,
                letterSpacing: -0.8,
                includeFontPadding: false,
                fontVariant: ['tabular-nums'],
              }}
            >
              {value}
            </Text>
            <Text style={{ fontSize: 18, color: 'rgba(255,255,255,0.7)', fontWeight: '600' }}>
              GNF
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <Text style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)' }}>
              {subline}
            </Text>
            {isError && (
              <Pressable onPress={() => void wallet.refetch()} hitSlop={8}>
                <Text style={{ fontSize: 12.5, color: '#FFFFFF', fontWeight: '700' }}>
                  {t('proDashboard.walletRetry')}
                </Text>
              </Pressable>
            )}
          </View>
          {/* PLUS DE VENTILATION PAR ORIGINE, SUR AUCUNE DES DEUX CAISSES.
              Client, 2026-09-25 : « Il faudra juste retirer les details dans le
              wallet Vendeur », puis, une fois sa caisse Immo creditee : « Les
              details apparaissent aussi sur le Wallet Immo. On peut masquer ».

              Cette ligne avait ete posee le 2026-09-09 comme ETAPE D'ATTENTE :
              il n'existait alors qu'une caisse, montree sur trois tableaux de
              bord, et elle servait a repondre a « j'ai pas eu de reservation
              mais mon Wallet Immo est credite ». Les caisses etant separees
              depuis le 2026-09-24, chaque tableau de bord ne montre plus que la
              sienne — la question a laquelle cette ligne repondait ne se pose
              plus nulle part.

              Le composant WalletOrigins et les donnees qui l'alimentent
              (useWallet.originsByKind) sont CONSERVES : le client a change
              d'avis deux fois sur cet affichage, et le remettre ne coute qu'une
              ligne ici. */}
        </View>
      </View>
    </Pressable>
  );
}

function QuickAction({
  Icon,
  label,
  onPress,
  badge,
  accent,
}: {
  Icon: LucideIcon;
  label: string;
  onPress: () => void;
  badge?: string;
  accent?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptic.light();
        onPress();
      }}
      style={{ flex: 1, alignItems: 'center', gap: 8 }}
    >
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 18,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon size={22} color={colors.text} strokeWidth={1.75} />
        {badge && (
          <View
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 20,
              height: 20,
              paddingHorizontal: 5,
              borderRadius: 999,
              backgroundColor: accent ? colors.accent : colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: colors.bg,
            }}
          >
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: 10,
                fontWeight: '700',
                lineHeight: 12,
                includeFontPadding: false,
              }}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>
      {/* « Réservations » (12 caracteres) est le libelle le plus long de la
          rangee : sur un ecran de 360 dp la case ne fait que ~72 dp et le mot
          debordait ou se coupait en plein milieu. Une seule ligne, et on laisse
          la police se reduire de 15 % au besoin — les libelles courts
          (Booster, Stats, Retraits) tiennent deja et ne bougent pas d'un
          pixel. Tronquer aurait donne « Réservatio… », ce qui est pire qu'un
          demi-point de corps en moins. */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        style={{ fontSize: 11.5, fontWeight: '600', color: colors.text, letterSpacing: 0 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function StatTile({
  Icon,
  label,
  value,
  sub,
  subTone,
}: {
  Icon: LucideIcon;
  label: string;
  value: string;
  sub: string;
  subTone?: 'accent';
}) {
  const { colors } = useTheme();
  const subColor = subTone === 'accent' ? colors.accent : colors.textMuted;
  return (
    <View
      style={{
        flex: 1,
        padding: 14,
        borderRadius: 18,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Icon size={16} color={colors.textMuted} strokeWidth={1.75} />
      <Text
        style={{
          fontSize: 11,
          fontWeight: '700',
          color: colors.textFaint,
          letterSpacing: 0.5,
          marginTop: 10,
        }}
      >
        {label.toUpperCase()}
      </Text>
      <Text
        style={{
          fontSize: 22,
          fontWeight: '700',
          color: colors.text,
          letterSpacing: -0.3,
          marginTop: 2,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          fontSize: 11,
          fontWeight: '600',
          color: subColor,
          marginTop: 4,
          letterSpacing: 0,
          lineHeight: 14,
          includeFontPadding: false,
        }}
      >
        {sub}
      </Text>
    </View>
  );
}

// Phase U.0d — dead ViewsChart (zero call sites) removed.

function SectionTitle({ title }: { title: string }) {
  const { colors } = useTheme();
  // Phase T.4 — the trailing "Tout voir" Pressable had no onPress and no
  // target list screen exists yet ; remove rather than ship dead UI.
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginBottom: 14,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{title}</Text>
    </View>
  );
}

// Phase U.0 nit — dead unexported ProductRow (still carried the old dead
// kebab + boosted state) removed ; the rendered card is ManagementRow,
// defined elsewhere.

function PropertyRow({
  title,
  price,
  perMonth,
  cover,
  district,
  city,
  bedrooms,
  status,
  type,
  onPress,
  onStatus,
  onDelete,
}: {
  title: string;
  price: string;
  perMonth: boolean;
  cover: string;
  district: string;
  city: string;
  bedrooms?: number;
  status: 'active' | 'reserved' | 'sold' | 'paused' | 'pending';
  type: 'location' | 'vente' | 'terrain';
  onPress: () => void;
  onStatus?: () => void;
  onDelete?: () => void;
}) {
  const { colors } = useTheme();
  const typeLabel = type === 'location' ? 'LOCATION' : type === 'vente' ? 'VENTE' : 'TERRAIN';
  const inactive = status === 'reserved' || status === 'sold' || status === 'paused';
  const statusLabel =
    status === 'reserved'
      ? 'LOUÉ'
      : status === 'sold'
        ? 'VENDU'
        : status === 'paused'
          ? 'EN PAUSE'
          : status === 'pending'
            ? 'EN ATTENTE'
            : 'ACTIF';
  return (
    <Pressable
      onPress={onPress}
      style={{
        padding: 12,
        borderRadius: 18,
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
      }}
    >
      <Image
        source={cover}
        style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: colors.bgSunken }}
        contentFit="cover"
      />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontSize: 10,
            fontWeight: '700',
            color: colors.textFaint,
            letterSpacing: 0.5,
          }}
        >
          {typeLabel}
        </Text>
        <Text
          style={{
            fontSize: 14.5,
            fontWeight: '600',
            color: colors.text,
            marginTop: 1,
            letterSpacing: 0,
          }}
          numberOfLines={1}
        >
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 3 }}>
          <Text
            style={{
              fontSize: 14,
              fontWeight: '700',
              color: colors.text,
              fontVariant: ['tabular-nums'],
              letterSpacing: 0,
            }}
          >
            {price}
          </Text>
          {type === 'location' && (
            <Text style={{ fontSize: 11, color: colors.textMuted, letterSpacing: 0 }}>
              {perMonth ? '/mois' : '/jour'}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MapPin size={11} color={colors.textMuted} strokeWidth={2} />
            <Text
              style={{ fontSize: 11.5, color: colors.textMuted, letterSpacing: 0 }}
              numberOfLines={1}
            >
              {district}, {city}
            </Text>
          </View>
          {typeof bedrooms === 'number' && bedrooms > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <BedDouble size={11} color={colors.textMuted} strokeWidth={2} />
              <Text
                style={{
                  fontSize: 11.5,
                  color: colors.textMuted,
                  fontVariant: ['tabular-nums'],
                  letterSpacing: 0,
                }}
              >
                {bedrooms}
              </Text>
            </View>
          )}
          {/* Same dropdown affordance as the Boutique row (client 2026-08-07):
              outlined, taller, chevron instead of a 9px pencil that nobody
              read as "you can change this". */}
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              onStatus?.();
            }}
            disabled={!onStatus}
            hitSlop={8}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingLeft: 10,
              paddingRight: onStatus ? 6 : 10,
              height: 28,
              borderRadius: 8,
              backgroundColor: inactive ? colors.accentSoft : colors.primarySoft,
              borderWidth: 1,
              borderColor: inactive ? colors.accentText : colors.primaryDeep,
            }}
          >
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: '700',
                color: inactive ? colors.accentText : colors.primaryDeep,
                letterSpacing: 0.2,
              }}
            >
              {statusLabel}
            </Text>
            {onStatus && (
              <ChevronDown size={13} color={inactive ? colors.accentText : colors.primaryDeep} strokeWidth={2.5} />
            )}
          </Pressable>
        </View>
      </View>
      {onDelete && (
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            onDelete();
          }}
          hitSlop={6}
          style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
        >
          <Trash2 size={16} color={colors.danger} strokeWidth={2} />
        </Pressable>
      )}
    </Pressable>
  );
}
