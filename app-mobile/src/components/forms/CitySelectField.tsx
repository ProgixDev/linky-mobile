import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronDown, Check, MapPin, Search, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../primitives/Text';
import {
  CONAKRY_COMMUNES,
  GUINEA_CITIES,
  MAIN_CITIES,
  cityOf,
  isConakryCommune,
} from '../onboarding/CityMapPicker';
import { haptic } from '../../lib/haptics';

// A lightweight, map-free city picker that reuses the single source of truth
// (GUINEA_CITIES) so the value a seller/agent saves matches exactly what the
// Marché city filter offers. Free-text city inputs produced un-filterable
// values ("Conakry" vs "conakry" vs "Konakri") ; this guarantees clean data.
//
// VILLE → COMMUNE (client 2026-12-23). La liste des villes ne montre plus les
// 13 communes de Conakry à côté de Kindia ou de Kankan : on choisit la VILLE,
// et si c'est Conakry un second champ « Commune » apparaît. La valeur rendue
// par onChange reste celle d'avant — le nom de la commune (« Ratoma ») ou de la
// ville (« Conakry », « Kindia ») — donc aucun appelant ni aucune donnée ne
// change. Une recherche tapée trouve aussi les communes, pour qui écrit
// directement « Ratoma ».

// Accent- and case-insensitive so "labe" matches "Labé".
const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

type PlaceItem = { name: string; label?: string; sub?: string };

export function CitySelectField({
  label,
  value,
  onChange,
  placeholder,
  strongLabel,
}: {
  label?: string;
  value: string;
  onChange: (city: string) => void;
  placeholder?: string;
  /** Titre en taille « section », comme Input.strongLabel. */
  strongLabel?: boolean;
}) {
  const { t } = useTranslation();
  const resolvedLabel = label ?? t('common.city.label');
  const resolvedPlaceholder = placeholder ?? t('common.city.placeholder');
  const [open, setOpen] = useState<null | 'city' | 'commune'>(null);

  const city = value ? cityOf(value) : '';
  const commune = isConakryCommune(value) ? value : '';

  const cityItems = (q: string): PlaceItem[] => {
    if (!q) {
      return MAIN_CITIES.map((c) => ({
        name: c.name,
        sub: t('common.city.regionSub', { region: c.region }),
      }));
    }
    return GUINEA_CITIES.filter(
      (c) => norm(c.name).includes(q) || norm(c.region).includes(q),
    ).map((c) => ({
      name: c.name,
      sub: isConakryCommune(c.name)
        ? t('common.commune.sub')
        : t('common.city.regionSub', { region: c.region }),
    }));
  };

  const communeItems = (q: string): PlaceItem[] => {
    const all: PlaceItem[] = [
      { name: 'Conakry', label: t('common.commune.whole') },
      ...CONAKRY_COMMUNES.map((c) => ({ name: c })),
    ];
    return q ? all.filter((i) => norm(i.label ?? i.name).includes(q)) : all;
  };

  return (
    <View style={{ gap: 12 }}>
      <SelectBox
        label={resolvedLabel}
        strongLabel={strongLabel}
        display={city}
        placeholder={resolvedPlaceholder}
        a11yLabel={city ? t('common.city.a11yValue', { city }) : resolvedPlaceholder}
        a11yHint={t('common.city.a11yHint')}
        onOpen={() => setOpen('city')}
      />

      {city === 'Conakry' && (
        <SelectBox
          label={t('common.commune.label')}
          strongLabel={strongLabel}
          display={commune}
          placeholder={t('common.commune.placeholder')}
          a11yLabel={commune || t('common.commune.placeholder')}
          onOpen={() => setOpen('commune')}
        />
      )}

      <PlacePickerModal
        visible={open === 'city'}
        title={t('common.city.modalTitle')}
        searchPlaceholder={t('common.city.searchPlaceholder')}
        empty={t('common.city.empty')}
        items={cityItems}
        isActive={(n) => n === value || (n === 'Conakry' && city === 'Conakry')}
        onPick={(n) => {
          // Re-choisir Conakry ne doit pas effacer la commune déjà retenue.
          if (n === 'Conakry' && city === 'Conakry') return;
          onChange(n);
        }}
        onClose={() => setOpen(null)}
      />
      <PlacePickerModal
        visible={open === 'commune'}
        title={t('common.commune.modalTitle')}
        searchPlaceholder={t('common.commune.searchPlaceholder')}
        empty={t('common.city.empty')}
        items={communeItems}
        isActive={(n) => n === value}
        onPick={onChange}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}

function SelectBox({
  label,
  strongLabel,
  display,
  placeholder,
  a11yLabel,
  a11yHint,
  onOpen,
}: {
  label?: string;
  strongLabel?: boolean;
  display: string;
  placeholder: string;
  a11yLabel: string;
  a11yHint?: string;
  onOpen: () => void;
}) {
  const { colors, radii } = useTheme();
  return (
    <View>
      {label ? (
        strongLabel ? (
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 }}>
            {label}
          </Text>
        ) : (
          <Text variant="micro" tone="muted" style={{ marginBottom: 6, textTransform: 'none', letterSpacing: 0 }}>
            {label}
          </Text>
        )
      ) : null}
      <Pressable
        onPress={() => {
          haptic.light();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint={a11yHint}
        style={{
          height: 48,
          borderRadius: radii.md,
          backgroundColor: colors.bgElev,
          borderWidth: 1,
          borderColor: colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 14,
          gap: 10,
        }}
      >
        <MapPin size={18} color={display ? colors.primary : colors.textMuted} strokeWidth={2} />
        <Text style={{ flex: 1, fontSize: 14, color: display ? colors.text : colors.textFaint }}>
          {display || placeholder}
        </Text>
        <ChevronDown size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

function PlacePickerModal({
  visible,
  title,
  searchPlaceholder,
  empty,
  items,
  isActive,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  searchPlaceholder: string;
  empty: string;
  /** Les lignes à montrer pour une recherche déjà normalisée ('' = tout). */
  items: (normalizedQuery: string) => PlaceItem[];
  isActive: (name: string) => boolean;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const q = norm(query);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => items(q), [q, visible]);

  const close = () => {
    setQuery('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '78%',
          backgroundColor: colors.bg,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          overflow: 'hidden',
        }}
      >
        <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingTop: 16,
              paddingBottom: 12,
            }}
          >
            <Text variant="titleM" style={{ fontSize: 16 }}>
              {title}
            </Text>
            <Pressable
              onPress={close}
              hitSlop={10}
              accessibilityLabel={t('common.city.a11yClose')}
              style={{
                width: 32,
                height: 32,
                borderRadius: 999,
                backgroundColor: colors.bgSunken,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} color={colors.text} strokeWidth={2.25} />
            </Pressable>
          </View>

          {/* Search */}
          <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
            <View
              style={{
                height: 44,
                borderRadius: radii.md,
                backgroundColor: colors.bgElev,
                borderWidth: 1,
                borderColor: colors.border,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 12,
                gap: 8,
              }}
            >
              <Search size={16} color={colors.textMuted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
                placeholderTextColor={colors.textFaint}
                autoCorrect={false}
                style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 }}
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery('')} hitSlop={8}>
                  <X size={15} color={colors.textMuted} strokeWidth={2.25} />
                </Pressable>
              )}
            </View>
          </View>

          {/* List */}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          >
            {results.length === 0 ? (
              <Text tone="muted" style={{ textAlign: 'center', paddingVertical: 28 }}>
                {empty}
              </Text>
            ) : (
              results.map((c) => {
                const active = isActive(c.name);
                return (
                  <Pressable
                    key={c.name}
                    onPress={() => {
                      haptic.selection();
                      onPick(c.name);
                      close();
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: colors.border,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: active ? '700' : '500',
                          color: active ? colors.primary : colors.text,
                        }}
                      >
                        {c.label ?? c.name}
                      </Text>
                      {c.sub ? (
                        <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
                          {c.sub}
                        </Text>
                      ) : null}
                    </View>
                    {active && <Check size={18} color={colors.primary} strokeWidth={2.5} />}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
