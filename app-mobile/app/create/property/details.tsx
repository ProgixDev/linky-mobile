import { useMemo } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../src/theme/ThemeProvider';
import { Text } from '../../../src/components/primitives/Text';
import { Input } from '../../../src/components/primitives/Input';
import { Chip } from '../../../src/components/primitives/Chip';
import { Switch } from '../../../src/components/primitives/Switch';
import { Button } from '../../../src/components/primitives/Button';
import { ProgressDots } from '../../../src/components/primitives/ProgressDots';
import { TopBar } from '../../../src/components/nav/TopBar';
import { StickyBottom } from '../../../src/components/nav/StickyBottom';
import { CitySelectField } from '../../../src/components/forms/CitySelectField';
import { quartierGroupsFor } from '../../../src/data/conakryQuartiers';
import { QuartierSelectField } from '../../../src/components/forms/QuartierSelectField';
import { useCreateListing } from '../../../src/stores/createListing';
import { useGenerateDescription } from '../../../src/data/queries';
import { useToast } from '../../../src/components/feedback/Toast';
import { toToastMessage } from '../../../src/lib/api';
import { priceWithFeeGnf, PLATFORM_FEE_RATE } from '../../../src/lib/fees';
import { formatGNF } from '../../../src/lib/format';
import { propertyStep } from '../../../src/lib/createSteps';
import { RentalTermsFields } from '../../../src/components/property/RentalTermsFields';

const PROPERTY_TYPE_DEFS = [
  { id: 'location' as const, labelKey: 'create.typeLocation' },
  { id: 'vente' as const, labelKey: 'create.typeVente' },
  { id: 'terrain' as const, labelKey: 'create.typeTerrain' },
];

export default function CreatePropertyDetailsRoute() {
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const state = useCreateListing();
  const gen = useGenerateDescription();
  const toast = useToast();
  const PROPERTY_TYPES = useMemo(
    () => PROPERTY_TYPE_DEFS.map((tp) => ({ ...tp, label: t(tp.labelKey) })),
    [t],
  );
  const isTerrain = state.propertyType === 'terrain';
  const step = propertyStep('details', state.propertyType);
  // Meme fonction que l'annonce produit (Groq) — jamais reliee cote immo
  // jusqu'ici. Mots-cles = le contexte que le titre seul ne porte pas
  // (ville, quartier, pieces, surface) pour une description plus pertinente.
  const onGenerate = async () => {
    if (gen.isPending || state.title.trim().length < 2) return;
    const category = PROPERTY_TYPES.find((tp) => tp.id === state.propertyType)?.label;
    const keywords = [
      state.city,
      state.district,
      !isTerrain && state.rooms ? `${state.rooms} pièces` : '',
      state.areaSqm ? `${state.areaSqm}m²` : '',
    ].filter(Boolean).join(', ');
    try {
      const desc = await gen.mutateAsync({
        title: state.title,
        category,
        condition: !isTerrain && state.furnished ? 'Meublé' : undefined,
        keywords: keywords || undefined,
      });
      state.set('description', desc.slice(0, 600));
    } catch (e) {
      toast.show(toToastMessage(e, 'Génération impossible. Réessaie.'), 'danger');
    }
  };
  // Switching to terrain clears the fields that don't apply to land, so a
  // listing that started as a flat never ships stale rooms / furnished /
  // amenities to the backend.
  const selectType = (tp: (typeof PROPERTY_TYPES)[number]['id']) => {
    state.set('propertyType', tp);
    if (tp === 'terrain') {
      state.set('rooms', 0);
      state.set('furnished', false);
      state.set('amenities', []);
    }
  };
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('create.propTopbarTitleNew')} back />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}>
          <ProgressDots total={step.total} current={step.index} />
          <Text variant="micro" tone="muted" style={{ marginTop: 14 }}>
            {t('create.stepDotsWith', { current: step.number, total: step.total, label: t('create.stepPropDetailsLabel') })}
          </Text>
          <Text variant="dispL" style={{ fontSize: 22, marginTop: 6, marginBottom: 16 }}>
            {t('create.stepPropDetailsTitle')}
          </Text>

          <View style={{ gap: 12 }}>
            {/* Type — drives the whole listing (was never selectable, so every
                property published as a rental ; agents couldn't list sales or
                land at all). */}
            <View>
              <Text variant="micro" tone="muted" style={{ textTransform: 'none', letterSpacing: 0, marginBottom: 6 }}>
                {t('create.fieldTypeProp')}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {PROPERTY_TYPES.map((tp) => (
                  <Chip
                    key={tp.id}
                    label={tp.label}
                    active={state.propertyType === tp.id}
                    onPress={() => selectType(tp.id)}
                    block
                  />
                ))}
              </View>
            </View>

            {/* 30 caracteres — valeur voulue par le client (2026-08-11).
                Sans limite visible, des vendeurs collaient toute leur
                description dans ce champ. Un titre tient ainsi toujours sur
                une seule ligne, y compris dans le carrousel etroit de
                l'accueil. Le placeholder de cet ecran, « Appartement 2P
                meublé, Kaloum », en fait 29 : la marge est mince, a surveiller
                si des vendeurs se plaignent. Le serveur plafonne a 120 et
                reste le garde-fou — le baisser rejetterait la modification
                d'annonces existantes au titre plus long. */}
            <Input
              label={t('create.fieldTitleProp2')}
              value={state.title}
              onChangeText={(txt) => state.set('title', txt.slice(0, 30))}
              maxLength={30}
              helperText={`${state.title.length} / 30`}
              placeholder={isTerrain ? t('create.fieldTitlePlaceholderTerrain') : t('create.fieldTitlePlaceholderHome')}
            />

            {/* Description — the create flow never collected one, so every new
                listing shipped with an empty description. Whole box is tappable
                (Input wraps a Pressable that focuses the multiline field). */}
            <View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <Text variant="micro" tone="muted" style={{ textTransform: 'none', letterSpacing: 0 }}>
                  {t('create.fieldDescription')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  {state.title.trim().length >= 2 ? (
                    <Pressable
                      onPress={onGenerate}
                      disabled={gen.isPending}
                      hitSlop={6}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                    >
                      <Sparkles size={13} color={colors.primary} />
                      <Text
                        variant="micro"
                        style={{
                          color: colors.primary,
                          textTransform: 'none',
                          letterSpacing: 0,
                          fontWeight: '600',
                        }}
                      >
                        {gen.isPending ? 'Génération…' : 'Générer avec l’IA'}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Text variant="micro" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
                    {state.description.length} / 600
                  </Text>
                </View>
              </View>
              <Input
                multiline
                value={state.description}
                onChangeText={(txt) => state.set('description', txt.slice(0, 600))}
                placeholder={t('create.fieldDescriptionPropPlaceholder')}
              />
            </View>

            {/* Rental billing period — only for locations. Drives per_month on
                the backend (month ⇒ true, day ⇒ false). */}
            {state.propertyType === 'location' && (
              <View>
                <Text variant="micro" tone="muted" style={{ textTransform: 'none', letterSpacing: 0, marginBottom: 6 }}>
                  {t('create.fieldRentalPeriod')}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Chip
                    label={t('create.rentalPeriodMonth')}
                    active={state.rentalPeriod === 'month'}
                    onPress={() => state.set('rentalPeriod', 'month')}
                    block
                  />
                  <Chip
                    label={t('create.rentalPeriodDay')}
                    active={state.rentalPeriod === 'day'}
                    onPress={() => state.set('rentalPeriod', 'day')}
                    block
                  />
                </View>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Input
                  label={
                    state.propertyType === 'location'
                      ? (state.rentalPeriod === 'day' ? t('create.fieldPriceDay') : t('create.fieldPriceMonth'))
                      : t('create.fieldPriceTotal2')
                  }
                  value={new Intl.NumberFormat('fr-FR').format(state.priceGnf)}
                  onChangeText={(txt) => state.set('priceGnf', Number(txt.replace(/\D/g, '')) || 0)}
                  keyboardType="number-pad"
                  helperText={state.priceGnf > 0
                    ? t('create.buyerSeesPrice', {
                        amount: formatGNF(priceWithFeeGnf(state.priceGnf)),
                        rate: PLATFORM_FEE_RATE * 100,
                        base: formatGNF(state.priceGnf),
                      })
                    : undefined}
                />
              </View>
              <View style={{ width: 110 }}>
                <Input
                  label={t('create.fieldAreaWithUnit')}
                  value={String(state.areaSqm)}
                  onChangeText={(txt) => state.set('areaSqm', Number(txt.replace(/\D/g, '')) || 0)}
                  keyboardType="number-pad"
                />
              </View>
            </View>

            {/* CONDITIONS DE LOCATION — caution, séjour minimum, tarif par
                durée (client 2026-09-26). Placées juste sous le prix, parce
                qu'elles en dépendent toutes : la caution en mois se calcule
                dessus, et la ligne grise des tarifs par durée compare à lui.
                Une VENTE ou un TERRAIN n'en a aucune. */}
            {state.propertyType === 'location' && (
              <RentalTermsFields
                period={state.rentalPeriod}
                basePriceGnf={state.priceGnf}
                value={state.rentalTerms}
                onChange={(next) => state.set('rentalTerms', next)}
              />
            )}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <CitySelectField
                  value={state.city}
                  onChange={(c) => {
                    state.set('city', c);
                    const list = quartierGroupsFor(c).flatMap((g) => g.quartiers);
                    if (state.district && list.length > 0 && !list.includes(state.district)) state.set('district', '');
                  }}
                />
              </View>
              {!isTerrain && (
                <View style={{ width: 100 }}>
                  <Input
                    label={t('create.fieldRooms')}
                    value={String(state.rooms)}
                    onChangeText={(txt) => state.set('rooms', Number(txt.replace(/\D/g, '')) || 0)}
                    keyboardType="number-pad"
                  />
                </View>
              )}
            </View>

            <QuartierSelectField
              city={state.city}
              value={state.district}
              onChange={(txt) => state.set('district', txt)}
              label={t('create.fieldDistrict')}
              placeholder={t('create.fieldDistrictPlaceholder')}
            />

            {/* Distance au goudron — plain field like the others (the amber
                « champ clé » hero box read as an error/warning; client ask
                2026-07-06). */}
            <Input
              label={t('create.fieldDistance')}
              value={String(state.distanceToRoadMeters)}
              onChangeText={(txt) => state.set('distanceToRoadMeters', Number(txt.replace(/\D/g, '')) || 0)}
              keyboardType="number-pad"
            />

            {!isTerrain && (
              <View
                style={{
                  padding: 14,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <View>
                  <Text style={{ fontSize: 13, fontWeight: '600' }}>{t('create.fieldFurnished')}</Text>
                  <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
                    {t('create.fieldFurnishedSub')}
                  </Text>
                </View>
                <Switch value={state.furnished} onChange={(v) => state.set('furnished', v)} />
              </View>
            )}
          </View>
        </ScrollView>
        <StickyBottom style={{ flexDirection: 'row', gap: 8 }}>
          <Button variant="secondary" label={t('create.back')} onPress={() => router.back()} />
          <Button
            label={t('create.continue')}
            style={{ flex: 1 }}
            disabled={!state.title.trim() || state.priceGnf <= 0 || !state.city.trim()}
            onPress={() =>
              router.push(
                // Un terrain n'a pas d'équipements : il saute l'étape, et c'est
                // ici que ça se décide depuis que « Équipements » est passé
                // avant la carte.
                isTerrain
                  ? '/create/property/location'
                  : '/create/property/amenities',
              )
            }
          />
        </StickyBottom>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
