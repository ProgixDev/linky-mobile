import { create } from 'zustand';
import { storage, STORAGE_KEYS, secure, SECURE_KEYS } from '../lib/storage';
import { apiPost } from '../lib/api';
import { useCart } from './cart';
import { useFavorites } from './favorites';
import { useHiddenListings } from './hiddenListings';
import { useFilters } from './filters';
import { queryClient } from '../lib/queryClient';
import type { AuthUser } from '../data/queries/auth';

type AuthChannel = 'phone' | 'email';
export type UserRole = 'buyer' | 'seller' | 'agent' | 'livreur';
// UI ids used in profile-setup step 3 → canonical UserRole.
export const ROLE_FROM_UI: Record<'buy' | 'sell' | 'agent' | 'livreur', UserRole> = {
  buy: 'buyer',
  sell: 'seller',
  agent: 'agent',
  livreur: 'livreur',
};

interface AuthState {
  user: AuthUser | null;
  // Real backend user UUID, populated from otp-verify / email signin response.
  // Use this for any backend call that needs the caller's id at the API layer.
  authUserId: string | null;
  isOnboarded: boolean;
  channel: AuthChannel;
  pendingPhone: string;
  pendingEmail: string;
  pendingOtpId: string | null;
  // DEV-ONLY: the OTP code echoed by otp-request in stub mode, so otp.tsx can auto-fill
  // and the tester never reads server logs. Never populated when a real provider is wired.
  pendingDevCode: string | null;
  // Which rail actually carried the last code. A phone request can be delivered
  // over WhatsApp instead of SMS (Guinean carriers reject our SMS until the
  // LINKY sender is registered), and the code screen has to name the right app.
  pendingDelivery: 'sms' | 'whatsapp' | 'email' | null;
  // Set right before entering the email/OTP flow from "Mot de passe oublié ?"
  // (client 2026-08-05). Verifying the code proves ownership of the account
  // exactly like a normal signin ; this flag just tells otp.tsx to land on
  // /settings/password afterwards instead of the tabs, so "forgot password"
  // reuses the SAME hardened OTP path (rate limits, enumeration-safety) rather
  // than a second one.
  pendingResetIntent: boolean;
  /** Mot de passe choisi a l'INSCRIPTION, en transit entre l'ecran de saisie et
   *  la validation du code. Volontairement en memoire seule — comme tous les
   *  champs pendingX, il n'est jamais ecrit dans MMKV. Efface des que la session
   *  est ouverte. */
  pendingPassword: string | null;
  /** Visiteur sans compte (« Explorer sans compte »). Apple 5.1.1(v),
   *  2026-12-01 : parcourir les annonces ne doit pas exiger de compte ; seules
   *  les actions liées à un compte (commander, écrire, publier…) le demandent,
   *  via la feuille « Connecte-toi » de AccountGate. Persisté : un visiteur qui
   *  rouvre l'app retombe sur les onglets, pas sur « Bienvenue ». */
  isGuest: boolean;
  /** Mis à vrai quand la connexion part de la feuille « Connecte-toi » : la fin
   *  du parcours referme alors simplement l'inscription et ramène le visiteur
   *  sur l'écran qu'il regardait (fiche, onglet…), au lieu d'empiler un second
   *  jeu d'onglets par-dessus. En mémoire seule. */
  returnAfterAuth: boolean;
  roles: UserRole[];
  setChannel: (c: AuthChannel) => void;
  setPendingPhone: (p: string) => void;
  setPendingEmail: (e: string) => void;
  setPendingOtpId: (id: string | null) => void;
  setPendingDevCode: (code: string | null) => void;
  setPendingDelivery: (d: 'sms' | 'whatsapp' | 'email' | null) => void;
  setPendingResetIntent: (v: boolean) => void;
  setPendingPassword: (p: string | null) => void;
  setRoles: (r: UserRole[]) => void;
  setTokens: (access: string, refresh: string) => Promise<void>;
  signIn: (user: AuthUser) => void;
  signOut: () => Promise<void>;
  completeOnboarding: (roles?: UserRole[]) => void;
  /** « Explorer sans compte » : ouvre les onglets sans session. */
  enterGuest: () => void;
  setReturnAfterAuth: (v: boolean) => void;
}

const initialDone = storage.getBoolean(STORAGE_KEYS.onboardingDone) ?? false;
const initialUserId = storage.getString(STORAGE_KEYS.currentUserId);

function loadAuthUser(): AuthUser | null {
  const raw = storage.getString(STORAGE_KEYS.authUserJson);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as AuthUser;
    if (parsed && typeof parsed.id === 'string') return parsed;
  } catch {
    // ignore — treat as no persisted user
  }
  return null;
}

function saveAuthUser(user: AuthUser) {
  storage.set(STORAGE_KEYS.authUserJson, JSON.stringify(user));
}

function loadRoles(): UserRole[] {
  const raw = storage.getString(STORAGE_KEYS.roles);
  if (!raw) return ['buyer'];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed as UserRole[];
  } catch {
    // ignore
  }
  return ['buyer'];
}

function saveRoles(roles: UserRole[]) {
  storage.set(STORAGE_KEYS.roles, JSON.stringify(roles));
}

export const useAuth = create<AuthState>((set) => ({
  // Hydrate from MMKV: if onboarded and we have a stored user id, restore the
  // AuthUser snapshot from the last sign-in. authUserId can be set without user
  // (defensive — e.g. user JSON corruption), but never the other way around.
  user: initialDone && initialUserId ? loadAuthUser() : null,
  authUserId: initialDone && initialUserId ? initialUserId : null,
  isOnboarded: initialDone,
  channel: 'phone',
  pendingPhone: '+224 622 55 12 88',
  pendingEmail: '',
  pendingOtpId: null,
  pendingDevCode: null,
  pendingDelivery: null,
  pendingResetIntent: false,
  pendingPassword: null,
  // Un compte connecté n'est jamais « visiteur », même si le drapeau traîne.
  isGuest: !(initialDone && initialUserId) && (storage.getBoolean(STORAGE_KEYS.guestBrowsing) ?? false),
  returnAfterAuth: false,
  roles: loadRoles(),
  setChannel: (channel) => set({ channel }),
  setPendingPhone: (pendingPhone) => set({ pendingPhone }),
  setPendingEmail: (pendingEmail) => set({ pendingEmail }),
  setPendingOtpId: (pendingOtpId) => set({ pendingOtpId }),
  setPendingDevCode: (pendingDevCode) => set({ pendingDevCode }),
  setPendingDelivery: (pendingDelivery) => set({ pendingDelivery }),
  setPendingResetIntent: (pendingResetIntent) => set({ pendingResetIntent }),
  setPendingPassword: (pendingPassword) => set({ pendingPassword }),
  setRoles: (roles) => {
    // T.1.fix — also patch the persisted AuthUser snapshot so an app boot
    // reads matching roles from BOTH MMKV slots (auth.roles AND
    // auth.userJson). Without this the snapshot drifts: a user toggles a
    // role, the boutique tab reads from auth.roles (correct), but the
    // user object (rehydrated into useAuth.user on boot) keeps the
    // old roles array. Server payloads supersede this on next sign-in.
    saveRoles(roles);
    set((state) => {
      const nextUser = state.user ? { ...state.user, roles } : state.user;
      if (nextUser) saveAuthUser(nextUser);
      return { roles, user: nextUser };
    });
  },
  setTokens: async (access, refresh) => {
    await secure.set(SECURE_KEYS.authToken, access);
    await secure.set(SECURE_KEYS.refreshToken, refresh);
  },
  signIn: (user) => {
    // Real auth only — caller (otp-verify / email-signin) passes the backend AuthUser.
    // Account-switch guard: if a DIFFERENT user signs in, wipe the cache so no
    // data from the previous account leaks (defensive — signOut already clears,
    // this also covers a switch that somehow skips it).
    const prevUserId = storage.getString(STORAGE_KEYS.currentUserId);
    if (prevUserId && prevUserId !== user.id) {
      queryClient.clear();
      // Also drop the per-account device stores — this is the safety net for
      // any path that reaches a NEW account without a clean signOut.
      useCart.getState().clear();
      useFavorites.getState().clear();
      useHiddenListings.getState().clear();
    }
    storage.set(STORAGE_KEYS.currentUserId, user.id);
    saveAuthUser(user);
    // Phase T.1 — server wins on roles. The auth payloads carry the
    // canonical roles array ; MMKV only stays as the offline cache. If the
    // server payload omits roles (older fn, mid-deploy state), fall back to
    // whatever was last cached locally rather than wiping to ['buyer'].
    const serverRoles = Array.isArray(user.roles) && user.roles.length > 0
      ? (user.roles as UserRole[])
      : null;
    if (serverRoles) {
      saveRoles(serverRoles);
      set({ user, authUserId: user.id, roles: serverRoles });
    } else {
      set({ user, authUserId: user.id });
    }
  },
  signOut: async () => {
    // Revocation cote SERVEUR AVANT d effacer les jetons — apres, on n aurait
    // plus de quoi s authentifier pour le demander. Sans cela la session
    // restait valide 90 jours sur le serveur : un telephone perdu ou revendu
    // laissait une porte ouverte trois mois durant.
    //
    // En MEILLEUR EFFORT : hors ligne ou serveur muet, la deconnexion locale
    // doit aboutir quand meme. Rester connecte parce que le reseau est tombe
    // serait pire que le probleme qu on corrige.
    try {
      const refresh = await secure.get(SECURE_KEYS.refreshToken);
      if (refresh) await apiPost({ path: '/session-revoke', body: { refresh_token: refresh } });
    } catch (e) {
      console.warn('[auth] revocation de session impossible, deconnexion locale poursuivie', e);
    }
    await secure.remove(SECURE_KEYS.authToken);
    await secure.remove(SECURE_KEYS.refreshToken);
    storage.remove(STORAGE_KEYS.currentUserId);
    storage.remove(STORAGE_KEYS.authUserJson);
    storage.remove(STORAGE_KEYS.roles);
    storage.set(STORAGE_KEYS.onboardingDone, false);
    // Après une déconnexion on revient sur « Bienvenue » : c'est là que se
    // choisit de nouveau « Explorer sans compte ».
    storage.remove(STORAGE_KEYS.guestBrowsing);
    useCart.getState().clear();
    // Per-ACCOUNT data that happens to live in per-DEVICE stores. Without this
    // a brand-new account inherits the previous user's hearts and hidden
    // listings (client 2026-08-07: a fresh account already showed 3 articles +
    // 2 logements in Favoris). Same class of leak as the cart/query-cache one
    // below, just in stores that were missed.
    useFavorites.getState().clear();
    useHiddenListings.getState().clear();
    // Les filtres du Marche sont eux aussi PAR COMPTE alors qu'ils vivent dans
    // un store par APPAREIL. Sans ce vidage, le compte suivant heritait de
    // l'onglet (Articles / Immobilier), de la ville, du plafond de prix — et se
    // voyait proposer « Effacer les filtres » pour des filtres qu'il n'avait
    // jamais poses. Remettre marcheTab a null fait aussi que la persona du
    // NOUVEAU compte decide de nouveau ce qui s'ouvre en premier.
    useFilters.getState().resetAll();
    // Wipe ALL cached server data so the NEXT account never inherits the
    // previous account's listings / wallet / orders / counts (client 2026-07-30:
    // a fresh account showed "8 annonces actives" — that count was the prior
    // account's, still in the React Query cache).
    queryClient.clear();
    set({
      user: null,
      authUserId: null,
      isOnboarded: false,
      pendingOtpId: null,
      pendingDevCode: null,
      pendingDelivery: null,
      pendingResetIntent: false,
      pendingPassword: null,
      pendingPhone: '+224 622 55 12 88',
      pendingEmail: '',
      roles: ['buyer'],
      isGuest: false,
      returnAfterAuth: false,
    });
  },
  completeOnboarding: (roles) => {
    // Refuse onboarding completion if no real auth has happened. signIn() must
    // have populated currentUserId via OTP / email flow before this can succeed;
    // otherwise we'd flip isOnboarded=true with no auth backing — the dev bypass
    // we explicitly removed.
    const persistedId = storage.getString(STORAGE_KEYS.currentUserId);
    if (!persistedId) return;
    storage.set(STORAGE_KEYS.onboardingDone, true);
    // Le visiteur a désormais un vrai compte.
    storage.remove(STORAGE_KEYS.guestBrowsing);
    const user = loadAuthUser();
    if (roles && roles.length > 0) {
      saveRoles(roles);
      set({ isOnboarded: true, user, authUserId: persistedId, roles, isGuest: false });
    } else {
      set({ isOnboarded: true, user, authUserId: persistedId, isGuest: false });
    }
  },
  enterGuest: () => {
    storage.set(STORAGE_KEYS.guestBrowsing, true);
    set({ isGuest: true });
  },
  setReturnAfterAuth: (returnAfterAuth) => set({ returnAfterAuth }),
}));
