import { LINKY_APP_STORE_URL, LINKY_PLAY_URL } from '@/lib/download';

/**
 * App Store + Google Play badges with real brand SVGs.
 * Inline styles + currentColor so the text/icons are guaranteed visible
 * regardless of any Tailwind utility quirks.
 */

export function AppleLogo({ size = 26 }: { size?: number }) {
  // Official Apple bitten-apple silhouette (single-color).
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 384 512"
      fill="currentColor"
      aria-hidden
    >
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

export function PlayLogo({ size = 22, id = 'pl' }: { size?: number; id?: string }) {
  // Google Play triangle in 4-color official palette. `id` évite que deux
  // logos sur la même page se partagent (et se cassent) leurs dégradés.
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <defs>
        <linearGradient id={`${id}-blue`} x1="22" y1="32" x2="270" y2="280" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00C4FF" />
          <stop offset="1" stopColor="#0075FF" />
        </linearGradient>
        <linearGradient id={`${id}-red`} x1="380" y1="382" x2="160" y2="170" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF3D44" />
          <stop offset="1" stopColor="#EA0E2D" />
        </linearGradient>
        <linearGradient id={`${id}-yellow`} x1="376" y1="100" x2="200" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFE000" />
          <stop offset="1" stopColor="#FFBD00" />
        </linearGradient>
        <linearGradient id={`${id}-green`} x1="60" y1="476" x2="280" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22E07A" />
          <stop offset="1" stopColor="#00A862" />
        </linearGradient>
      </defs>
      <path d="M30 60c-6 6-10 16-10 28v336c0 12 4 22 10 28l190-196L30 60z" fill={`url(#${id}-blue)`} />
      <path d="M30 452c8 8 22 9 38 0l225-128-73-68L30 452z" fill={`url(#${id}-green)`} />
      <path d="M293 324l72 41c22 12 22 33 0 45l-72 41-73-69 73-58z" fill={`url(#${id}-yellow)`} />
      <path d="M68 60c-16-9-30-8-38 0l220 196 73-68L68 60z" fill={`url(#${id}-red)`} />
    </svg>
  );
}

// LES SEULS BOUTONS DE TÉLÉCHARGEMENT DE LA LANDING (demande du client,
// 2026-12-30 : « garder uniquement les stores officiels »). Le gros bouton
// « Télécharger Linky » et le lien APK ont été retirés. Chaque badge mène
// DIRECTEMENT à la fiche Linky de son store, dans un nouvel onglet.
export function AppStoreBadges({
  variant = 'dark',
  size = 'lg',
  align = 'start',
  idPrefix = 'badge',
}: {
  /** dark = badges noirs (fond clair) ; light = badges blancs (fond sombre). */
  variant?: 'dark' | 'light';
  size?: 'md' | 'lg';
  align?: 'start' | 'center';
  idPrefix?: string;
}) {
  const isDark = variant === 'dark';
  const big = size === 'lg';
  const base: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: big ? 14 : 12,
    height: big ? 64 : 54,
    paddingLeft: big ? 22 : 18,
    paddingRight: big ? 26 : 22,
    borderRadius: big ? 18 : 15,
    backgroundColor: isDark ? '#0B0F0D' : '#FFFFFF',
    color: isDark ? '#FFFFFF' : '#0B0F0D',
    boxShadow: isDark
      ? '0 1px 0 rgba(255,255,255,0.08) inset, 0 18px 40px -18px rgba(6,18,13,0.65)'
      : '0 18px 40px -18px rgba(0,0,0,0.5)',
    textDecoration: 'none',
    minWidth: big ? 196 : 172,
  };
  const linkCls =
    'shine transition-[transform,box-shadow] duration-300 ease-out hover:-translate-y-1 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4';

  const label = (kicker: string, store: string) => (
    <span style={{ lineHeight: 1.05, color: 'inherit', textAlign: 'left' }}>
      <span
        style={{
          display: 'block',
          fontSize: big ? 11 : 10,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          opacity: 0.72,
          color: 'inherit',
          fontWeight: 600,
        }}
      >
        {kicker}
      </span>
      <span
        className="font-display"
        style={{
          display: 'block',
          fontWeight: 700,
          fontSize: big ? 21 : 18,
          letterSpacing: '-0.01em',
          color: 'inherit',
          marginTop: 3,
        }}
      >
        {store}
      </span>
    </span>
  );

  return (
    <div
      className={`flex w-full flex-col gap-3 min-[400px]:w-auto min-[400px]:flex-row min-[400px]:flex-wrap ${
        align === 'center' ? 'items-stretch min-[400px]:justify-center' : 'items-stretch'
      }`}
    >
      <a
        href={LINKY_APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={base}
        className={linkCls}
        aria-label="Télécharger Linky sur l'App Store (iPhone)"
      >
        <AppleLogo size={big ? 30 : 26} />
        {label('Télécharger dans', 'l’App Store')}
      </a>

      <a
        href={LINKY_PLAY_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={base}
        className={linkCls}
        aria-label="Télécharger Linky sur Google Play (Android)"
      >
        <PlayLogo size={big ? 28 : 24} id={`${idPrefix}-play`} />
        {label('Disponible sur', 'Google Play')}
      </a>
    </div>
  );
}
