import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Mapbox, { MapView, Camera, ShapeSource, CircleLayer, SymbolLayer, type ScreenPointPayload } from '@rnmapbox/maps';
import * as Location from 'expo-location';
import type { Feature, FeatureCollection, Point } from 'geojson';
import { Check, LocateFixed, MapPin } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../primitives/Text';
import { useToast } from '../feedback/Toast';
import { haptic } from '../../lib/haptics';

// Idempotent — safe to call multiple times. Reads the public token from EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN.
Mapbox.setAccessToken(process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? null);

// A build that ships WITHOUT the public token crashes the native MapView on
// mount — fatal here because this is the sign-up city step (blocks every new
// user). When the token is absent we skip the map entirely; the region tabs +
// city chips below still let the user pick a city, so onboarding never blocks.
const HAS_MAPBOX_TOKEN = !!(process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '').trim();

export interface GuineaCity {
  name: string;
  region: string;
  lat: number;
  lng: number;
}

const REGIONS = [
  'Conakry',
  'Boké',
  'Kindia',
  'Labé',
  'Mamou',
  'Faranah',
  'Kankan',
  'Nzérékoré',
] as const;
type Region = (typeof REGIONS)[number];

// All 33 prefecture capitals of Guinea + Greater Conakry's 13 communes + the rollup
// "Conakry" entry (kept for backwards-compat with existing properties that
// store city='Conakry'). The 8 administrative regions share their names with
// their capital cities. Conakry communes (Kaloum / Dixinn / Matam / Ratoma /
// Matoto) match Guinea's actual sub-municipal divisions — users in the capital
// can now pick their specific neighborhood instead of the metro-wide "Conakry".
export const GUINEA_CITIES: GuineaCity[] = [
  { name: 'Conakry', region: 'Conakry', lat: 9.6412, lng: -13.5784 },
  { name: 'Kaloum', region: 'Conakry', lat: 9.5092, lng: -13.7122 },
  { name: 'Dixinn', region: 'Conakry', lat: 9.5380, lng: -13.6800 },
  { name: 'Matam', region: 'Conakry', lat: 9.5483, lng: -13.6610 },
  { name: 'Ratoma', region: 'Conakry', lat: 9.5800, lng: -13.6550 },
  { name: 'Matoto', region: 'Conakry', lat: 9.5750, lng: -13.6011 },
  // Les 8 autres communes du Grand Conakry (client 2026-12-23, avec leurs
  // quartiers : src/data/conakryQuartiers.ts). Coordonnées vérifiées sur deux
  // sources (Mapbox, OpenStreetMap) le 2026-12-23 — pas devinées.
  { name: 'Lambanyi', region: 'Conakry', lat: 9.6446, lng: -13.6136 },
  { name: 'Sonfonia', region: 'Conakry', lat: 9.6617, lng: -13.5626 },
  { name: 'Gbessia', region: 'Conakry', lat: 9.5693, lng: -13.6340 },
  { name: 'Tombolia', region: 'Conakry', lat: 9.6463, lng: -13.5482 },
  { name: 'Kagbelen', region: 'Conakry', lat: 9.7256, lng: -13.5019 },
  { name: 'Sanoyah', region: 'Conakry', lat: 9.7228, lng: -13.4828 },
  { name: 'Manéah', region: 'Conakry', lat: 9.7204, lng: -13.4093 },
  { name: 'Kassa', region: 'Conakry', lat: 9.4768, lng: -13.7490 },
  { name: 'Boké', region: 'Boké', lat: 10.9333, lng: -14.3 },
  { name: 'Boffa', region: 'Boké', lat: 10.1667, lng: -14.0333 },
  { name: 'Fria', region: 'Boké', lat: 10.3667, lng: -13.5833 },
  { name: 'Gaoual', region: 'Boké', lat: 11.7484, lng: -13.2056 },
  { name: 'Koundara', region: 'Boké', lat: 12.4789, lng: -13.3025 },
  { name: 'Kindia', region: 'Kindia', lat: 10.0566, lng: -12.8651 },
  { name: 'Coyah', region: 'Kindia', lat: 9.7167, lng: -13.3833 },
  { name: 'Dubréka', region: 'Kindia', lat: 9.7903, lng: -13.5217 },
  { name: 'Forécariah', region: 'Kindia', lat: 9.4297, lng: -13.0875 },
  { name: 'Télimélé', region: 'Kindia', lat: 10.9069, lng: -13.0319 },
  { name: 'Labé', region: 'Labé', lat: 11.3175, lng: -12.2833 },
  { name: 'Koubia', region: 'Labé', lat: 11.7833, lng: -11.9667 },
  { name: 'Lélouma', region: 'Labé', lat: 11.45, lng: -12.7 },
  { name: 'Mali', region: 'Labé', lat: 12.0833, lng: -12.3 },
  { name: 'Tougué', region: 'Labé', lat: 11.4456, lng: -11.6789 },
  { name: 'Mamou', region: 'Mamou', lat: 10.3754, lng: -12.0913 },
  { name: 'Dalaba', region: 'Mamou', lat: 10.6857, lng: -12.2503 },
  { name: 'Pita', region: 'Mamou', lat: 10.7708, lng: -12.4017 },
  { name: 'Faranah', region: 'Faranah', lat: 10.0333, lng: -10.7333 },
  { name: 'Dabola', region: 'Faranah', lat: 10.7497, lng: -11.1133 },
  { name: 'Dinguiraye', region: 'Faranah', lat: 11.3, lng: -10.7167 },
  { name: 'Kissidougou', region: 'Faranah', lat: 9.1842, lng: -10.1011 },
  { name: 'Kankan', region: 'Kankan', lat: 10.3854, lng: -9.3056 },
  { name: 'Kérouané', region: 'Kankan', lat: 9.2667, lng: -9.0167 },
  { name: 'Kouroussa', region: 'Kankan', lat: 10.6517, lng: -9.8856 },
  { name: 'Mandiana', region: 'Kankan', lat: 10.6333, lng: -8.6833 },
  { name: 'Siguiri', region: 'Kankan', lat: 11.4178, lng: -9.166 },
  { name: 'Nzérékoré', region: 'Nzérékoré', lat: 7.7548, lng: -8.8186 },
  { name: 'Beyla', region: 'Nzérékoré', lat: 8.6889, lng: -8.6486 },
  { name: 'Guéckédou', region: 'Nzérékoré', lat: 8.5667, lng: -10.1333 },
  { name: 'Lola', region: 'Nzérékoré', lat: 7.8019, lng: -8.5278 },
  { name: 'Macenta', region: 'Nzérékoré', lat: 8.5375, lng: -9.4708 },
  { name: 'Yomou', region: 'Nzérékoré', lat: 7.5664, lng: -9.2592 },
];

// ── VILLE → COMMUNE → QUARTIER (client 2026-12-23) ──────────────────────────
// « Conakry, Fria, Boké, Kankan, Kindia sont des villes ; les 13 communes sont
// DANS la capitale. » La valeur enregistrée ne change pas — une annonce de
// Ratoma garde city='Ratoma', donc rien à migrer et les filtres existants
// tiennent —, c'est l'AFFICHAGE qui suit la hiérarchie : on choisit d'abord la
// ville, puis, à Conakry, la commune, puis le quartier.

/** Les 13 communes du Grand Conakry, dans l'ordre de GUINEA_CITIES. */
export const CONAKRY_COMMUNES: string[] = GUINEA_CITIES
  .filter((c) => c.region === 'Conakry' && c.name !== 'Conakry')
  .map((c) => c.name);

/** Les VILLES seules : Conakry et les chefs-lieux, sans les communes. */
export const MAIN_CITIES: GuineaCity[] = GUINEA_CITIES.filter(
  (c) => !CONAKRY_COMMUNES.includes(c.name),
);

export function isConakryCommune(place: string | null | undefined): boolean {
  return !!place && CONAKRY_COMMUNES.includes(place);
}

/** La ville d'une valeur enregistrée : « Ratoma » → « Conakry ». */
export function cityOf(place: string): string {
  return isConakryCommune(place) ? 'Conakry' : place;
}

/** Libellé lisible d'une valeur : « Ratoma, Conakry » ou « Kindia ». */
export function placeLabel(place: string): string {
  return isConakryCommune(place) ? `${place}, Conakry` : place;
}

const GUINEA_CENTER: [number, number] = [-11.0, 10.0]; // [lng, lat] — Mapbox uses lng-first
const GUINEA_ZOOM = 5.5;

// La carte reste sur la Guinée (client 2026-12-02 : on la retrouvait centrée sur
// la Sierra Leone, Freetown et Bo en gros, sans savoir où était sa ville). Un
// rectangle ne peut pas exclure tous les voisins — la Guinée entoure la Sierra
// Leone —, mais il empêche de dériver loin, et les NOMS de nos villes, dessinés
// plus bas, disent maintenant où l'on est.
const GUINEA_BOUNDS = { sw: [-15.6, 6.9] as [number, number], ne: [-7.3, 12.9] as [number, number] };

// Rough Guinea bounding box (padded). Linky is Guinea-only : if the phone's GPS
// is OUTSIDE this box (e.g. the dev testing from abroad, or a user near a
// border), we must NOT strand the map on a foreign view — every tap there would
// resolve to the same nearest Guinea city (client 2026-07-30 : map showed
// Constantine/Algeria and every tap picked Siguiri).
function isInGuinea(lat: number, lng: number): boolean {
  return lat >= 6.5 && lat <= 13.2 && lng >= -15.5 && lng <= -7.0;
}

function planarDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = a.lat - b.lat;
  const dLng = a.lng - b.lng;
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

function nearestCity(lat: number, lng: number): GuineaCity {
  let best = GUINEA_CITIES[0]!;
  let bestD = Infinity;
  for (const c of GUINEA_CITIES) {
    const d = planarDistance({ lat, lng }, { lat: c.lat, lng: c.lng });
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

// Nos villes, en une seule source native : un point et un NOM chacune. Avant,
// chaque ville était une petite pastille sans nom (PointAnnotation), perdue au
// milieu des libellés du fond de carte — on ne savait pas quelle pastille était
// quelle ville (client 2026-12-02).
const CITY_FEATURES: FeatureCollection<Point, { name: string }> = {
  type: 'FeatureCollection',
  features: GUINEA_CITIES.map((c) => ({
    type: 'Feature',
    id: c.name,
    properties: { name: c.name },
    geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
  })),
};

export function CityMapPicker({
  value,
  onChange,
  onMapInteraction,
}: {
  value: string;
  onChange: (city: string) => void;
  /** Fired true when a touch starts on the map, false when it ends/cancels.
   *  A parent ScrollView should set scrollEnabled={!active} so panning the map
   *  explores the map instead of scrolling the page (client 2026-07-30). */
  onMapInteraction?: (active: boolean) => void;
}) {
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const toast = useToast();
  // HARD CAP on the map height (client 2026-08-06). The map container is
  // flex:1, which should have let it shrink — but the NATIVE Mapbox view
  // reports a large intrinsic size that flex-shrink doesn't get under, so the
  // map grew until it pushed the « Retour / Continuer » buttons off-screen on
  // the onboarding city step. maxHeight is a hard Yoga constraint applied
  // after flex sizing, so it wins over that intrinsic size. Proportional to
  // the window so small phones keep room for the buttons and big screens
  // still get a generous map. (2026-12-02 : un cran plus bas, pour laisser la
  // place au bouton « Utiliser ma position » sans repousser les boutons.)
  const { height: winH } = useWindowDimensions();
  const mapMaxH = Math.max(180, Math.min(340, winH * 0.32));
  const initialRegion = (GUINEA_CITIES.find((c) => c.name === value)?.region ??
    'Conakry') as Region;
  const [activeRegion, setActiveRegion] = useState<Region>(initialRegion);
  const regionScrollRef = useRef<ScrollView | null>(null);
  const regionTabLayouts = useRef<Record<string, { x: number; w: number }>>({});
  const cameraRef = useRef<Camera>(null);

  const selectedCity = useMemo(
    () => GUINEA_CITIES.find((c) => c.name === value),
    [value],
  );

  // Keep the active region tab in view.
  useEffect(() => {
    const r = regionTabLayouts.current[activeRegion];
    if (r && regionScrollRef.current) {
      regionScrollRef.current.scrollTo({ x: Math.max(0, r.x - 16), animated: true });
    }
  }, [activeRegion]);

  const centerOnSelected = (duration: number) => {
    if (!selectedCity) return;
    cameraRef.current?.setCamera({
      centerCoordinate: [selectedCity.lng, selectedCity.lat],
      zoomLevel: 8,
      animationDuration: duration,
    });
  };

  // Pan/zoom the map whenever the selected city changes
  useEffect(() => {
    centerOnSelected(600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCity]);

  const handleSelect = (cityName: string) => {
    haptic.selection();
    manuallyPicked.current = true;
    onChange(cityName);
    const c = GUINEA_CITIES.find((x) => x.name === cityName);
    if (c && c.region !== activeRegion) setActiveRegion(c.region as Region);
  };

  // Location permission is requested HERE — the natural moment, when the
  // signup map opens (client 2026-07-07: was popping unprompted on the Marché
  // tab). On grant we center the map on the user and pre-select their nearest
  // Guinea city (unless they've already tapped one). On deny, nothing happens —
  // they pick manually. The Marché distance badge later reuses this grant
  // without ever prompting again.
  // Seed from any pre-existing value: on the Edit-profile / address screens a
  // city is already set, and auto-detect must NOT overwrite it (review 2026-07-07).
  const manuallyPicked = useRef(!!value);
  const [locating, setLocating] = useState(false);
  /**
   * `explicit` = la personne a touché « Utiliser ma position » (client
   * 2026-12-02). Dans ce cas on CHOISIT sa ville même si une autre était déjà
   * sélectionnée — c'est ce qu'elle demande —, et on dit pourquoi quand ce
   * n'est pas possible au lieu de ne rien faire. La détection automatique à
   * l'ouverture, elle, reste silencieuse et ne remplace jamais un choix.
   */
  const detectMyLocation = async (prompt: boolean, explicit = false) => {
    try {
      setLocating(true);
      const perm = prompt
        ? await Location.requestForegroundPermissionsAsync()
        : await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        if (explicit) toast.show(t('onboarding.locateDenied'), 'info');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      if (!latitude && !longitude) return;
      // Phone outside Guinea → don't center on the foreign location (would make
      // every map tap resolve to the same nearest border city). Keep the map on
      // Guinea / the selected city and let the user pick manually.
      if (!isInGuinea(latitude, longitude)) {
        cameraRef.current?.setCamera({
          centerCoordinate: selectedCity ? [selectedCity.lng, selectedCity.lat] : GUINEA_CENTER,
          zoomLevel: selectedCity ? 8 : GUINEA_ZOOM,
          animationDuration: 600,
        });
        if (explicit) toast.show(t('onboarding.locateOutside'), 'info');
        return;
      }
      cameraRef.current?.setCamera({
        centerCoordinate: [longitude, latitude],
        zoomLevel: 9,
        animationDuration: 600,
      });
      // Auto : only fill the city if the user hasn't chosen one yet.
      // Explicit : always — that is the whole point of the button.
      if (explicit || !manuallyPicked.current) {
        const near = nearestCity(latitude, longitude);
        if (explicit) {
          manuallyPicked.current = true;
          haptic.success();
        }
        onChange(near.name);
        if (near.region !== activeRegion) setActiveRegion(near.region as Region);
      }
    } catch {
      // GPS off / timeout — silent on the automatic pass; manual city pick still works.
      if (explicit) toast.show(t('onboarding.locateFailed'), 'danger');
    } finally {
      setLocating(false);
    }
  };

  // Auto-request once when the map mounts (natural first moment) — ONLY during
  // fresh onboarding, where no city is chosen yet. When a value already exists
  // (Edit profile, addresses), auto-detect would overwrite the city and, on
  // screens that close the picker on change, snap it shut (review 2026-07-07).
  useEffect(() => {
    if (HAS_MAPBOX_TOKEN && !value) void detectMyLocation(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mapbox onPress signature: Feature<Point, ScreenPointPayload>. Position is number[]
  // (potentially 3D with elevation), so we runtime-check both coords are present.
  // Toucher une ville (ou n'importe quel point) choisit la ville la plus proche.
  const handleMapPress = (feature: Feature<Point, ScreenPointPayload>) => {
    const coords = feature.geometry?.coordinates;
    if (!coords || coords.length < 2) return;
    const lng = coords[0];
    const lat = coords[1];
    if (typeof lng !== 'number' || typeof lat !== 'number') return;
    handleSelect(nearestCity(lat, lng).name);
  };

  // Expressions Mapbox : la ville choisie en vert et plus grosse, les autres
  // en or ; son nom toujours affiché, en gras.
  const isSelected = ['==', ['get', 'name'], value] as const;

  return (
    <View style={{ flex: 1, gap: 12 }}>
      {/* Selected city banner */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: radii.md,
          borderWidth: 1.5,
          borderColor: colors.primary,
          backgroundColor: colors.primarySoft,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <MapPin size={18} color={colors.primary} strokeWidth={2.25} />
        <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: colors.primaryDeep }}>
          {value}
        </Text>
        <Check size={16} color={colors.primary} strokeWidth={3} />
      </View>

      {/* « Utiliser ma position » — un vrai bouton, nommé (client 2026-12-02).
          L'ancienne icône ronde au coin de la carte n'était pas reconnue comme
          telle. Hors de la carte : il marche aussi quand la carte est absente. */}
      {Platform.OS !== 'web' && (
        <Pressable
          onPress={() => void detectMyLocation(true, true)}
          disabled={locating}
          accessibilityRole="button"
          accessibilityLabel={t('onboarding.useMyPosition')}
          style={({ pressed }) => ({
            height: 44,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: colors.primary,
            backgroundColor: pressed ? colors.primarySoft : 'transparent',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            opacity: locating ? 0.7 : 1,
          })}
        >
          {locating ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <LocateFixed size={18} color={colors.primary} strokeWidth={2.25} />
          )}
          <Text style={{ fontSize: 14.5, fontWeight: '700', color: colors.primary }}>
            {locating ? t('onboarding.locating') : t('onboarding.useMyPosition')}
          </Text>
        </Pressable>
      )}

      {/* Region tabs */}
      <View style={{ height: 36 }}>
        <ScrollView
          ref={regionScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 2, gap: 6, alignItems: 'center' }}
        >
          {REGIONS.map((r) => {
            const on = r === activeRegion;
            return (
              <Pressable
                key={r}
                onLayout={(e) => {
                  regionTabLayouts.current[r] = {
                    x: e.nativeEvent.layout.x,
                    w: e.nativeEvent.layout.width,
                  };
                }}
                onPress={() => {
                  haptic.selection();
                  setActiveRegion(r);
                  // City sub-list removed (client 2026-07-26) — tapping a region
                  // recenters the map there so the user picks the city on the map
                  // (a marker or any point).
                  const cap = GUINEA_CITIES.find((c) => c.name === r)
                    ?? GUINEA_CITIES.find((c) => c.region === r);
                  if (cap) {
                    cameraRef.current?.setCamera({
                      centerCoordinate: [cap.lng, cap.lat],
                      zoomLevel: 7,
                      animationDuration: 600,
                    });
                  }
                }}
                style={{
                  height: 32,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: on ? colors.text : colors.bgSunken,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: '600',
                    color: on ? colors.bg : colors.textMuted,
                    letterSpacing: 0.1,
                  }}
                >
                  {r}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Map */}
      <View
        // While a finger is on the map, tell the parent to freeze its ScrollView
        // so the drag pans/zooms the MAP instead of scrolling the page
        // (client 2026-07-30). Released on touch end/cancel.
        onTouchStart={() => onMapInteraction?.(true)}
        onTouchEnd={() => onMapInteraction?.(false)}
        onTouchCancel={() => onMapInteraction?.(false)}
        // La carte prend la place QUI RESTE (client 2026-12-02 : sur Samsung,
        // avec la barre de navigation à trois boutons, « Retour / Continuer »
        // passaient SOUS cette barre). La vue native Mapbox annonce une taille
        // propre que flex ne sait pas réduire : la colonne débordait et poussait
        // les boutons hors de l'écran. Placée en absolu (plus bas), elle ne
        // compte plus dans le calcul : ce cadre rétrécit jusqu'à minHeight, et
        // maxHeight garde une carte raisonnable sur les grands écrans.
        style={{
          flex: 1,
          minHeight: 140,
          maxHeight: mapMaxH,
          borderRadius: radii.lg,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.bgSunken,
        }}
      >
        {Platform.OS === 'web' || !HAS_MAPBOX_TOKEN ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 8 }}>
            <MapPin size={22} color={colors.textMuted} strokeWidth={1.75} />
            <Text tone="muted" center style={{ letterSpacing: 0 }}>
              {Platform.OS === 'web'
                ? "La carte n'est pas disponible sur le web."
                : 'Choisissez votre région ci-dessus, puis touchez la carte.'}
            </Text>
          </View>
        ) : (
          <MapView
            style={StyleSheet.absoluteFill}
            styleURL="mapbox://styles/mapbox/streets-v12"
            compassEnabled={false}
            scaleBarEnabled={false}
            logoEnabled={false}
            attributionEnabled={false}
            onPress={handleMapPress}
            // Une fois la carte chargée, on y montre la ville choisie : le
            // réglage initial de la caméra ne suffit pas toujours à l'ouverture.
            onDidFinishLoadingMap={() => centerOnSelected(0)}
          >
            <Camera
              ref={cameraRef}
              defaultSettings={{
                centerCoordinate: selectedCity
                  ? [selectedCity.lng, selectedCity.lat]
                  : GUINEA_CENTER,
                zoomLevel: selectedCity ? 8 : GUINEA_ZOOM,
              }}
              maxBounds={GUINEA_BOUNDS}
              minZoomLevel={5}
              maxZoomLevel={13}
            />
            <ShapeSource id="linky-cities" shape={CITY_FEATURES}>
              <CircleLayer
                id="linky-city-dots"
                style={{
                  circleRadius: ['case', isSelected, 9, 6],
                  circleColor: ['case', isSelected, colors.primary, colors.accent],
                  circleStrokeWidth: 2,
                  circleStrokeColor: '#FFFFFF',
                }}
              />
              {/* Les noms des villes. Ceux qui se chevauchent (les communes de
                  Conakry) n'apparaissent qu'en zoomant ; celui de la ville
                  choisie, lui, est toujours là (calque suivant). */}
              <SymbolLayer
                id="linky-city-names"
                filter={['!=', ['get', 'name'], value]}
                style={{
                  textField: ['get', 'name'],
                  textSize: 12,
                  textAnchor: 'top',
                  textOffset: [0, 0.9],
                  textColor: '#0E1311',
                  textHaloColor: '#FFFFFF',
                  textHaloWidth: 1.5,
                }}
              />
              <SymbolLayer
                id="linky-city-selected-name"
                filter={['==', ['get', 'name'], value]}
                style={{
                  textField: ['get', 'name'],
                  textSize: 14,
                  textAnchor: 'top',
                  textOffset: [0, 1],
                  textColor: colors.primaryDeep,
                  textHaloColor: '#FFFFFF',
                  textHaloWidth: 2,
                  textAllowOverlap: true,
                  textIgnorePlacement: true,
                }}
              />
            </ShapeSource>
          </MapView>
        )}
      </View>

      <Text variant="caption" tone="muted" center style={{ letterSpacing: 0 }}>
        {t('onboarding.pickCityHelp')}
      </Text>
    </View>
  );
}
