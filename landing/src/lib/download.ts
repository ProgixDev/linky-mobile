// ---------------------------------------------------------------------------
// LES FICHES DES STORES — la voie normale depuis la publication.
//
// Linky est sur Google Play (com.linkygroup.app) et sur l'App Store
// (id6802300457, vérifié par l'API de recherche Apple le 2026-12-29).
// Dépose n'est que sur Google Play : pas encore de fiche App Store.
//
// L'URL App Store est volontairement SANS code pays (/app/id…) : Apple redirige
// chaque visiteur vers le store de son pays, au lieu de forcer celui de France.
export const LINKY_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.linkygroup.app';
export const LINKY_APP_STORE_URL = 'https://apps.apple.com/app/id6802300457';
export const DEPOSE_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.linky.driver';

// LE LIEN UNIQUE à mettre partout (boutons, pubs, partages) : la route
// /telecharger redirige selon le téléphone — iPhone → App Store, Android →
// Google Play, ordinateur → la section de téléchargement. Voir
// src/app/telecharger/route.ts.
export const SMART_DOWNLOAD_PATH = '/telecharger';

// ---------------------------------------------------------------------------
// L'APK reste servi pour ceux qui n'ont pas Google Play (lien discret sous les
// boutons). Ce n'est plus la voie principale.
//
// Android APK download. `/linky.apk` (vercel.json) 302-redirects to
// https://github.com/ProgixDev/linky-downloads/releases/latest/download/linky.apk
// — stable and non-expiring, unlike the EAS artifact URL used briefly before
// it (that one dies 30 days after each build; see DOWNLOAD_HOSTING.md for the
// full history, including why Vercel Blob was abandoned first).
//
// To ship a NEW build:
//   1. eas build --platform android --profile preview
//   2. gh release create vX.Y.Z <path-to.apk>#linky.apk --repo ProgixDev/linky-downloads \
//        --title "Linky X.Y.Z (Android) — <short highlight>" --notes "<release notes>"
// No code edit or redeploy needed here — "latest" resolves automatically.
export const ANDROID_APK_PATH = '/linky.apk';

// L'application des livreurs, « Dépose » (ex-« Linky Driver »).
//
// ELLE A QUITTÉ VERCEL BLOB le 2026-09-10 pour la même release GitHub que
// l'application principale : le Blob avait déjà été suspendu une fois, et rien
// ne justifiait de garder deux hébergements pour deux fichiers.
//
// LES DEUX APK VIVENT DANS LA MÊME RELEASE, et c'est délibéré. `releases/latest`
// ne désigne qu'UNE release : publier l'app livreur sous son propre tag lui a
// fait voler le « latest » à l'app principale, dont le lien est tombé en 404
// le temps que je m'en aperçoive. Un seul « latest » portant les deux fichiers
// rend cette collision impossible.
//
// EN CONTREPARTIE : toute nouvelle release DOIT porter les DEUX fichiers,
// sinon le lien de celui qu'on oublie casse en silence. Pour publier :
//   gh release create vX.Y.Z <linky.apk> <linky-driver.apk> --repo ProgixDev/linky-downloads
// et pour n'en renouveler qu'un, ajouter le fichier à la release existante :
//   gh release upload vX.Y.Z <fichier> --repo ProgixDev/linky-downloads --clobber
export const DRIVER_APK_PATH = '/linky-driver.apk';

// Shown next to the download CTA so users know what they're getting.
export const ANDROID_APK_LABEL = 'Android · APK';

// ---------------------------------------------------------------------------
// LA VERSION AFFICHÉE SOUS LE BOUTON.
//
// Elle est LUE sur la release GitHub, jamais écrite en dur ici. Un numéro codé
// dans la page serait une seconde source de vérité : au premier build publié
// sans penser à l'éditer, la page annoncerait une version que le fichier
// téléchargé ne porte pas — et personne ne s'en apercevrait, puisque le bouton,
// lui, continuerait de servir la bonne.
//
// Mise en cache une heure : la page ne dépend pas de la disponibilité de
// l'API GitHub à chaque visite, et une release publiée est visible dans l'heure.
//
// ÉCHOUE EN SILENCE, VOLONTAIREMENT. Si l'API ne répond pas ou limite le débit,
// on rend `null` et la ligne disparaît. Le bouton de téléchargement, lui, ne
// dépend de rien de tout cela : il pointe sur /linky.apk, qui redirige vers
// `releases/latest`. Mieux vaut une page sans numéro de version qu'une page
// cassée — ou pire, un numéro faux.
export interface AndroidRelease {
  /** « 1.0.4 », sans le v du tag. */
  version: string;
  /** Date de publication déjà formatée en français, calculée SERVEUR pour que
   *  le rendu client ne diverge pas selon le fuseau du visiteur. */
  publishedLabel: string;
}

export async function getLatestAndroidRelease(): Promise<AndroidRelease | null> {
  try {
    const res = await fetch(
      'https://api.github.com/repos/ProgixDev/linky-downloads/releases/latest',
      { headers: { Accept: 'application/vnd.github+json' }, next: { revalidate: 3600 } },
    );
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const rec = json as { tag_name?: unknown; published_at?: unknown };
    if (typeof rec.tag_name !== 'string') return null;
    const version = rec.tag_name.replace(/^v/i, '');
    if (!version) return null;

    let publishedLabel = '';
    if (typeof rec.published_at === 'string') {
      const d = new Date(rec.published_at);
      if (!Number.isNaN(d.getTime())) {
        publishedLabel = new Intl.DateTimeFormat('fr-FR', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(d);
      }
    }
    return { version, publishedLabel };
  } catch {
    return null;
  }
}
