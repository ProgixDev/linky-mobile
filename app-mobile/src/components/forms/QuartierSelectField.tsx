import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronDown, Check, Home, PenLine, Search, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../primitives/Text';
import { haptic } from '../../lib/haptics';
import { quartierGroupsFor } from '../../data/conakryQuartiers';

// Le champ « Quartier ». Pour une commune du Grand Conakry, on CHOISIT son
// quartier dans la liste de cette commune (client 2026-12-23) : mêmes noms pour
// tout le monde, donc des adresses que le livreur reconnaît. Un quartier absent
// de la liste reste saisissable (« Autre quartier »). Hors de Conakry, il n'y a
// pas de liste : le champ reste une saisie libre, comme avant.
//
// Même apparence que CitySelectField, qui choisit la commune juste au-dessus.

const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function QuartierSelectField({
  city,
  value,
  onChange,
  label,
  placeholder,
}: {
  /** La ville / commune choisie dans le champ au-dessus. */
  city: string;
  value: string;
  onChange: (quartier: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const resolvedLabel = label ?? t('common.quartier.label');
  const resolvedPlaceholder = placeholder ?? t('common.quartier.placeholder');
  const groups = useMemo(() => quartierGroupsFor(city), [city]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [custom, setCustom] = useState('');

  const filtered = useMemo(() => {
    const q = norm(query);
    if (!q) return groups;
    return groups
      .map((g) => ({ commune: g.commune, quartiers: g.quartiers.filter((x) => norm(x).includes(q)) }))
      .filter((g) => g.quartiers.length > 0);
  }, [groups, query]);

  const labelEl = resolvedLabel ? (
    <Text variant="micro" tone="muted" style={{ marginBottom: 6, textTransform: 'none', letterSpacing: 0 }}>
      {resolvedLabel}
    </Text>
  ) : null;

  const fieldBox = {
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.bgElev,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 14,
    gap: 10,
  };

  // Hors du Grand Conakry : pas de liste, saisie libre.
  if (groups.length === 0) {
    return (
      <View>
        {labelEl}
        <View style={fieldBox}>
          <Home size={18} color={value ? colors.primary : colors.textMuted} strokeWidth={2} />
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder={city ? resolvedPlaceholder : t('common.quartier.pickCityFirst')}
            placeholderTextColor={colors.textFaint}
            autoCorrect={false}
            style={{ flex: 1, fontSize: 14, color: colors.text, paddingVertical: 0 }}
          />
        </View>
      </View>
    );
  }

  function close() {
    setOpen(false);
    setQuery('');
    setTyping(false);
  }

  function pick(q: string) {
    haptic.selection();
    onChange(q);
    close();
  }

  const several = groups.length > 1;

  return (
    <View>
      {labelEl}
      <Pressable
        onPress={() => {
          haptic.light();
          setCustom(value);
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={value ? t('common.quartier.a11yValue', { quartier: value }) : resolvedPlaceholder}
        style={fieldBox}
      >
        <Home size={18} color={value ? colors.primary : colors.textMuted} strokeWidth={2} />
        <Text style={{ flex: 1, fontSize: 14, color: value ? colors.text : colors.textFaint }} numberOfLines={1}>
          {value || resolvedPlaceholder}
        </Text>
        <ChevronDown size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
        <Pressable onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '80%',
            backgroundColor: colors.bg,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            overflow: 'hidden',
          }}
        >
          <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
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
              <View style={{ flex: 1 }}>
                <Text variant="titleM" style={{ fontSize: 16 }}>
                  {t('common.quartier.modalTitle')}
                </Text>
                {!several && (
                  <Text variant="micro" tone="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>
                    {t('common.quartier.communeSub', { commune: groups[0]!.commune })}
                  </Text>
                )}
              </View>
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

            {typing ? (
              // « Autre quartier » : saisie libre, puis Valider.
              <View style={{ paddingHorizontal: 16, gap: 12 }}>
                <View style={{ ...fieldBox, borderColor: colors.primary }}>
                  <PenLine size={18} color={colors.primary} strokeWidth={2} />
                  <TextInput
                    value={custom}
                    onChangeText={setCustom}
                    autoFocus
                    placeholder={t('common.quartier.otherPlaceholder')}
                    placeholderTextColor={colors.textFaint}
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={() => custom.trim() && pick(custom.trim())}
                    style={{ flex: 1, fontSize: 15, color: colors.text, paddingVertical: 0 }}
                  />
                </View>
                <Pressable
                  onPress={() => custom.trim() && pick(custom.trim())}
                  disabled={!custom.trim()}
                  accessibilityRole="button"
                  style={{
                    height: 48,
                    borderRadius: radii.md,
                    backgroundColor: colors.text,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: custom.trim() ? 1 : 0.4,
                  }}
                >
                  <Text style={{ color: colors.bg, fontWeight: '700', fontSize: 15 }}>
                    {t('common.quartier.otherConfirm')}
                  </Text>
                </Pressable>
                <Pressable onPress={() => setTyping(false)} style={{ paddingVertical: 10, alignItems: 'center' }}>
                  <Text tone="muted" style={{ fontSize: 14, fontWeight: '600' }}>
                    {t('common.quartier.backToList')}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
                  <View style={{ ...fieldBox, height: 44, paddingHorizontal: 12, gap: 8 }}>
                    <Search size={16} color={colors.textMuted} strokeWidth={2} />
                    <TextInput
                      value={query}
                      onChangeText={setQuery}
                      placeholder={t('common.quartier.searchPlaceholder')}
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

                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
                >
                  {filtered.length === 0 && (
                    <Text tone="muted" style={{ textAlign: 'center', paddingVertical: 20 }}>
                      {t('common.quartier.empty')}
                    </Text>
                  )}
                  {filtered.map((g) => (
                    <View key={g.commune}>
                      {several && (
                        <Text
                          variant="micro"
                          tone="muted"
                          style={{ marginTop: 14, marginBottom: 2, letterSpacing: 0.4, textTransform: 'uppercase' }}
                        >
                          {g.commune}
                        </Text>
                      )}
                      {g.quartiers.map((q) => {
                        const active = q === value;
                        return (
                          <Pressable
                            key={g.commune + q}
                            onPress={() => pick(q)}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 12,
                              paddingVertical: 12,
                              borderBottomWidth: 1,
                              borderBottomColor: colors.border,
                            }}
                          >
                            <Text
                              style={{
                                flex: 1,
                                fontSize: 15,
                                fontWeight: active ? '700' : '500',
                                color: active ? colors.primary : colors.text,
                              }}
                            >
                              {q}
                            </Text>
                            {active && <Check size={18} color={colors.primary} strokeWidth={2.5} />}
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}

                  {/* Quartier absent de la liste : on peut toujours le taper. */}
                  <Pressable
                    onPress={() => {
                      haptic.light();
                      setTyping(true);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 16 }}
                  >
                    <PenLine size={17} color={colors.primary} strokeWidth={2} />
                    <Text style={{ fontSize: 15, fontWeight: '600', color: colors.primary }}>
                      {t('common.quartier.other')}
                    </Text>
                  </Pressable>
                </ScrollView>
              </>
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}
