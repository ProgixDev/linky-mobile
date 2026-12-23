import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { Text } from '../../../src/components/primitives/Text';
import { Button } from '../../../src/components/primitives/Button';
import { ProgressDots } from '../../../src/components/primitives/ProgressDots';
import { TopBar } from '../../../src/components/nav/TopBar';
import { VideoThumb } from '../../../src/components/media/VideoThumb';
import { StickyBottom } from '../../../src/components/nav/StickyBottom';
import { I } from '../../../src/icons/Icon';
import { useCreateListing } from '../../../src/stores/createListing';
import { formatGNF } from '../../../src/lib/format';
import { priceWithFeeGnf } from '../../../src/lib/fees';
import { useToast } from '../../../src/components/feedback/Toast';
import { useCreateProduct } from '../../../src/data/queries/products';
import { ApiError, toToastMessage } from '../../../src/lib/api';
import { productStep } from '../../../src/lib/createSteps';
import { draftColorPhotos, draftToBody } from '../../../src/lib/variantsDraft';

export default function CreatePreviewRoute() {
  const step = productStep('preview');
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const state = useCreateListing();
  const reset = useCreateListing((s) => s.reset);
  const { show } = useToast();
  const createProduct = useCreateProduct();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('create.previewTopbar')} back />
      <View style={{ paddingHorizontal: 16, paddingBottom: 100 }}>
        <ProgressDots total={step.total} current={step.index} />
        <Text variant="micro" tone="muted" style={{ marginTop: 14 }}>
          {t('create.stepDotsWith', { current: step.number, total: step.total, label: t('create.stepPreviewLabel') })}
        </Text>
        <Text variant="dispL" style={{ fontSize: 22, marginTop: 14, marginBottom: 6 }}>
          {t('create.previewTitle')}
        </Text>
        <Text variant="caption" tone="muted" style={{ marginBottom: 18, letterSpacing: 0 }}>
          {t('create.previewSub')}
        </Text>

        <View style={{ aspectRatio: 9 / 14, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.discoverBg }}>
          {state.photos[0] ? (
            <Image source={{ uri: state.photos[0] }} style={{ flex: 1 }} contentFit="cover" />
          ) : state.videoUrl ? (
            /* Pas de photo mais une video : sa premiere image vaut mieux qu'un
               rectangle gris « aucune photo » (client 2026-09-08). L'ecran
               promet « voila comment votre annonce apparaitra aux acheteurs » —
               et dans le fil, c'est bien la video qu'ils verront. */
            <VideoThumb uri={state.videoUrl} style={{ flex: 1 }} />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <I.image size={30} color="rgba(255,255,255,0.7)" />
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{t('create.previewNoPhoto')}</Text>
            </View>
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.4)', 'transparent', 'transparent', 'rgba(0,0,0,0.85)']}
            locations={[0, 0.3, 0.5, 1]}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 14 }}>
              {state.title}
            </Text>
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 17, marginTop: 4, fontVariant: ['tabular-nums'] }}>
              {/* L'apercu promet « voila comment votre annonce apparaitra aux
                  acheteurs » : il doit donc montrer le prix ACHETEUR, celui que
                  l'etape precedente vient d'annoncer au vendeur. */}
              {formatGNF(priceWithFeeGnf(state.priceGnf))}
            </Text>
            {!!state.city && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                <I.pin size={12} color="rgba(255,255,255,0.9)" />
                <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 12 }}>{state.city}</Text>
              </View>
            )}
          </View>
        </View>

      </View>
      {/* PROPORTIONS EXPLICITES (client 2026-09-08 : « il faut voir tout le texte
          pour le bouton vert »). Sans poids declare, le bouton secondaire prenait
          la largeur qu'il voulait et « Publier mon annonce » se faisait couper en
          « Publier mon a… ». Deux tiers / un tiers garantissent au libelle long la
          place dont il a besoin, y compris sur un ecran de 320 dp.
          Le composant Bouton coupe volontairement a une ligne — adjustsFontSizeToFit
          decale les glyphes sur Android (voir Button.tsx) — donc la place doit
          venir de la MISE EN PAGE, pas d'une police qui retrecit. */}
      <StickyBottom style={{ flexDirection: 'row', gap: 8 }}>
        <Button variant="secondary" label={t('create.previewEdit')} onPress={() => router.back()} disabled={createProduct.isPending} style={{ flex: 1 }} />
        <Button
          label={createProduct.isPending ? t('create.previewPublishing') : t('create.previewPublish')}
          style={{ flex: 2 }}
          disabled={createProduct.isPending || !state.title.trim() || (!state.isGift && state.priceGnf <= 0) || state.photos.length === 0 || !state.city.trim()}
          onPress={async () => {
            try {
              const body = {
                title: state.title,
                description: state.description,
                price_minor: state.priceGnf,
                category: state.category,
                condition: state.condition,
                photos: state.photos,
                video_url: state.videoUrl,
                city: state.city,
                // La quantite etait saisie a l'etape Details puis PERDUE ici : le
                // serveur ne l'a jamais recue, donc rien ne plafonnait le panier
                // (client 2026-08-13, capture d'un panier a 7 Range Rover).
                stock: state.quantity,
                // Le choix de l'etape 1, qui n'atteignait jamais le serveur : il
                // etait ecrit dans le store et lu nulle part, donc « Particulier »
                // et « Commercant » produisaient exactement la meme boutique.
                seller_type: state.sellerType,
                // « A donner » : le serveur remet le prix a 0 de son cote,
                // mais on l'envoie deja a 0 pour que le recapitulatif de cet
                // ecran et la ligne enregistree ne puissent pas differer.
                is_gift: state.isGift,
                // La matrice. Tableau vide = annonce simple ; le serveur
                // n'ecrit alors rien et `stock` ci-dessus fait foi.
                //
                // UN DON N'A PAS DE DECLINAISONS. Le formulaire cache la matrice
                // des que « A donner » est coche, mais l'etat SURVIT a la
                // bascule : un vendeur qui remplit ses tailles puis change d'avis
                // envoyait les deux, et la base se retrouvait avec un don a
                // declinaisons — que place_gift_order ne sait pas remettre, et
                // dont le stock par combinaison ne serait jamais decremente.
                variants: state.isGift ? [] : draftToBody(state.variants),
                // La photo de chaque couleur (client 2026-12-23).
                color_photos: state.isGift ? {} : draftColorPhotos(state.variants, state.photos),
                // Geography simplified per 2026-05-29 client meeting: cities only, no districts.
                // Only reaches product-create's auto-mint branch (no shop yet) —
                // undefined for a seller who already has a boutique, and product-create
                // ignores them once a shop already exists.
                ...(state.lat != null && state.lng != null ? { shop_lat: state.lat, shop_lng: state.lng } : {}),
              };
              await createProduct.mutateAsync(body);
              show(t('create.publishSuccess'), 'success', { sound: true });
              reset();
              router.replace('/(tabs)/boutique');
            } catch (e: unknown) {
              console.error('[product-create] error:', e);
              // KYC_REQUIRED arrives when the soft-gate flips on (Didit creds
              // live + caller not yet approved). Route the user to /kyc/intro
              // instead of a dead-end toast.
              if (e instanceof ApiError && e.code === 'KYC_REQUIRED') {
                router.push('/kyc/intro');
              } else {
                show(toToastMessage(e, t('create.publishError')), 'danger');
              }
            }
          }}
        />
      </StickyBottom>
    </SafeAreaView>
  );
}
