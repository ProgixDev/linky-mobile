import { Download } from 'lucide-react';
import { PlayLogo } from './AppStoreBadges';

/**
 * Le gros bouton de téléchargement, en deux usages :
 *  - icon="download" : « Télécharger Linky », qui pointe sur /telecharger — la
 *    route qui envoie l'iPhone sur l'App Store et Android sur Google Play ;
 *  - icon="play"     : Dépose, l'app livreur, qui n'existe que sur Google Play.
 *
 * Il remplace l'ancien bouton « APK » : depuis la publication sur les stores,
 * l'APK n'est plus la voie principale (un lien discret le garde sous les
 * boutons pour qui n'a pas Google Play).
 *
 * variant:
 *  - "primary"     : vert plein — l'appel principal
 *  - "secondary"   : contour vert — l'app livreur
 *  - "onDark"      : blanc — sur la bande verte du bas
 *  - "onDarkGhost" : contour blanc — l'app livreur sur la bande verte
 */
export function StoreButton({
  href,
  kicker,
  title,
  chip,
  icon,
  external = false,
  ariaLabel,
  variant = 'primary',
  className = '',
}: {
  href: string;
  kicker: string;
  title: string;
  chip?: string;
  icon: 'download' | 'play';
  /** Lien vers un store : nouvel onglet sur ordinateur. */
  external?: boolean;
  ariaLabel: string;
  variant?: 'primary' | 'secondary' | 'onDark' | 'onDarkGhost';
  className?: string;
}) {
  const shell = {
    primary:
      'bg-[#0A5240] text-white shadow-[0_16px_36px_-14px_rgba(10,82,64,0.7)] hover:bg-[#0c6349] focus-visible:outline-[#0A5240]',
    secondary:
      'bg-white text-[#0A5240] ring-2 ring-inset ring-[#0A5240]/30 shadow-[0_10px_28px_-16px_rgba(10,82,64,0.5)] hover:ring-[#0A5240]/60 hover:bg-[#0A5240]/[0.04] focus-visible:outline-[#0A5240]',
    onDark:
      'bg-white text-[#0E1311] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.55)] hover:bg-white/95 focus-visible:outline-white',
    onDarkGhost:
      'bg-white/10 text-white ring-2 ring-inset ring-white/30 hover:bg-white/15 hover:ring-white/50 focus-visible:outline-white',
  }[variant];

  const kickerCls = {
    primary: 'text-white/85',
    secondary: 'text-[#0A5240]/60',
    onDark: 'text-[#0E1311]/70',
    onDarkGhost: 'text-white/70',
  }[variant];

  const tileCls = {
    primary: 'bg-white/15 text-white',
    secondary: 'bg-[#0A5240]/[0.07]',
    onDark: 'bg-[#0A5240] text-white',
    onDarkGhost: 'bg-white/15',
  }[variant];

  // La couleur du titre est posée SUR LE SPAN, pas sur le lien : la règle
  // `a { color: inherit }` de globals.css n'est dans aucune couche, elle bat
  // donc le `text-white` de Tailwind posé sur le <a> (le titre sortait noir
  // sur le bouton vert).
  const titleCls = {
    primary: 'text-white',
    secondary: 'text-[#0A5240]',
    onDark: 'text-[#0E1311]',
    onDarkGhost: 'text-white',
  }[variant];

  const chipCls = {
    primary: 'bg-white/15 text-white',
    secondary: 'bg-[#0A5240]/10 text-[#0A5240]',
    onDark: 'bg-[#0E1311]/8 text-[#0E1311]/70',
    onDarkGhost: 'bg-white/15 text-white',
  }[variant];

  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      aria-label={ariaLabel}
      className={[
        'group inline-flex h-15 items-center gap-3.5 rounded-2xl px-5 transition-all duration-200',
        'hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2',
        shell,
        className,
      ].join(' ')}
    >
      <span
        className={[
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
          tileCls,
        ].join(' ')}
      >
        {icon === 'play' ? <PlayLogo size={20} /> : <Download size={20} strokeWidth={2.25} />}
      </span>
      <span className="flex flex-col items-start leading-none">
        <span className={['text-[10.5px] font-semibold uppercase tracking-widest', kickerCls].join(' ')}>
          {kicker}
        </span>
        <span className={['mt-1.5 flex items-center gap-2 text-[17px] font-bold', titleCls].join(' ')}>
          {title}
          {chip ? (
            <span className={['rounded-md px-1.5 py-px text-[10px] font-extrabold tracking-wide', chipCls].join(' ')}>
              {chip}
            </span>
          ) : null}
        </span>
      </span>
    </a>
  );
}
