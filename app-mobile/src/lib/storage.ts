// Persistent storage wrapper. MMKV for fast key-value; expo-secure-store for tokens.
// MMKV requires a dev build (does not work in Expo Go).

import { createMMKV } from 'react-native-mmkv';
import * as SecureStore from 'expo-secure-store';

export const storage = createMMKV({ id: 'linky-prefs' });

export const STORAGE_KEYS = {
  themePreference: 'theme.preference',
  dataSaver: 'prefs.dataSaver',
  uiSounds: 'prefs.uiSounds',
  language: 'prefs.lang',
  notificationsEnabled: 'prefs.notifications',
  privacyPersonalize: 'prefs.privacy.personalize',
  privacyAnalytics: 'prefs.privacy.analytics',
  privacyAdTracking: 'prefs.privacy.adTracking',
  privacyProfilePublic: 'prefs.privacy.profilePublic',
  onboardingDone: 'auth.onboardingDone',
  currentUserId: 'auth.currentUserId',
  // « Explorer sans compte » choisi sur l'écran d'accueil (Apple 5.1.1(v),
  // 2026-12-01) : l'app s'ouvre alors directement sur les onglets.
  guestBrowsing: 'auth.guestBrowsing',
  authUserJson: 'auth.userJson',
  roles: 'auth.roles',
  pushToken: 'push.expoToken',
  favoriteProducts: 'favs.products',
  favoriteProperties: 'favs.properties',
  cart: 'cart.state',
  // « Pas intéressé / Masquer » on the Découvrir feed — composite keys
  // `${kind}:${id}` the feed filters out (client 2026-07-30). Local-only for V1.
  hiddenListings: 'discover.hidden',
  // Region de paiement choisie sur l'ecran « Vous etes ou ? » de l'INSCRIPTION,
  // gardee jusqu'a l'etape de profil qui l'enregistre sur le serveur, puis
  // effacee. Persistee (et non tenue en memoire comme `channel` du store auth)
  // parce qu'elle est ecrite une seule fois et verrouillee : un redemarrage de
  // l'app entre les deux ecrans ne doit JAMAIS la remplacer par une valeur par
  // defaut. Voir src/lib/signupRegion.ts.
  signupRegion: 'onboarding.signupRegion',
} as const;

export const SECURE_KEYS = {
  authToken: 'auth.token',
  refreshToken: 'auth.refreshToken',
} as const;

export const secure = {
  async set(key: string, value: string) {
    await SecureStore.setItemAsync(key, value);
  },
  async get(key: string) {
    return SecureStore.getItemAsync(key);
  },
  async remove(key: string) {
    await SecureStore.deleteItemAsync(key);
  },
};

// Re-export the bare-bones API surface of storage that callers should use.
// MMKV v4 uses `remove(key)` to delete a single key (not `delete(key)`).
