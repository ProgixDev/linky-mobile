import { ANDROID_APK_PATH, type AndroidRelease } from '@/lib/download';

/**
 * La ligne discrète sous les boutons : « Pas de Google Play ? Télécharger
 * l'APK · Version 1.0.4 · 9 septembre 2026 ».
 *
 * DEPUIS LA PUBLICATION SUR LES STORES (2026-12-29), l'APK n'est plus la voie
 * principale : les boutons mènent à Google Play et à l'App Store. On le garde
 * pour les téléphones sans Google Play (Huawei récents, appareils dégriffés),
 * nombreux en Guinée.
 *
 * LA VERSION est lue sur la release GitHub (voir getLatestAndroidRelease) ;
 * quand elle n'a pas pu être lue, le lien reste, seul le numéro disparaît.
 *
 * UN SEUL EXEMPLAIRE, pour l'accroche et pour la bande d'appel en bas de page.
 */
export function AppVersionNote({
  release,
  tone = 'dark',
}: {
  release: AndroidRelease | null;
  /** 'dark' : texte sombre sur fond clair. 'light' : l'inverse. */
  tone?: 'dark' | 'light';
}) {
  const cls = tone === 'light' ? 'text-white/60' : 'text-[#1E2825]/55';
  const linkCls =
    tone === 'light'
      ? 'font-semibold text-white/85 underline underline-offset-2 hover:text-white'
      : 'font-semibold text-[#0A5240] underline underline-offset-2 hover:text-[#0e6e55]';
  return (
    <p className={['text-[12px] font-medium tracking-wide', cls].join(' ')}>
      Pas de Google Play ?{' '}
      <a href={ANDROID_APK_PATH} download="linky.apk" className={linkCls}>
        Télécharger l&apos;APK Android
      </a>
      {release ? ` · Version ${release.version}` : ''}
      {release?.publishedLabel ? ` · ${release.publishedLabel}` : ''}
    </p>
  );
}
