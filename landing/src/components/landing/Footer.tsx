import Image from 'next/image';
import { AtSign } from 'lucide-react';
import { AppStoreBadges } from './AppStoreBadges';

const LINKS: { title: string; items: { label: string; href: string }[] }[] = [
  {
    title: 'Produit',
    items: [
      { label: 'Pourquoi Linky', href: '/#comment' },
      { label: 'Comment ça marche', href: '/#how' },
      { label: 'Découvrir', href: '/#decouvrir' },
      { label: 'Pour la diaspora', href: '/#diaspora' },
      { label: 'FAQ', href: '/#faq' },
    ],
  },
  {
    title: 'Entreprise',
    items: [
      { label: 'À propos', href: '/about' },
      { label: 'Blog', href: '/blog' },
      { label: 'Carrières', href: '/careers' },
      { label: 'Presse', href: '/press' },
    ],
  },
  {
    title: 'Support',
    items: [
      { label: "Centre d'aide", href: '/help' },
      { label: 'Contact', href: '/contact' },
      { label: 'Statut', href: '/status' },
      { label: 'Sécurité', href: '/security' },
    ],
  },
  {
    title: 'Légal',
    items: [
      { label: 'Conditions générales', href: '/legal/terms' },
      { label: 'Politique de confidentialité', href: '/legal/privacy' },
      { label: 'Mentions légales', href: '/legal/notices' },
      { label: 'Cookies', href: '/legal/cookies' },
      { label: 'Suppression de compte', href: '/legal/suppression-compte' },
      { label: 'Suppression de compte Dépose', href: '/legal/suppression-compte-depose' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-[#06120d] pt-16 text-white md:pt-20">
      <div aria-hidden className="dot-grid-light pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="grid gap-12 lg:grid-cols-[1.3fr_2fr] lg:gap-20">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-[#F7F3EC]">
                <Image src="/images/icon.png" alt="" width={44} height={44} className="h-11 w-11 object-contain" />
              </div>
              <span className="font-display text-2xl font-bold tracking-tight">
                Linky
              </span>
            </div>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/65">
              Le marché et l&apos;immobilier en Guinée, dans une seule app.
              Construit avec amour à Conakry.
            </p>

            {/* Les quatre icones pointaient toutes sur « # » : ni les
                reseaux, ni Telegram, ni la chaine video n'existent. Seule
                l'adresse email est reelle. */}
            <div className="mt-7">
              <AppStoreBadges variant="light" size="md" idPrefix="footer" />
            </div>
            <div className="mt-6 flex gap-2">
              {[
                { Icon: AtSign, label: 'Email', href: 'mailto:contact@linkygroup.com' },
              ].map(({ Icon, label, href }) => (
                <a
                  key={label}
                  href={href}
                  aria-label={label}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 transition-colors hover:bg-white/10 focus-visible:bg-white/10"
                >
                  <Icon size={16} />
                </a>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {LINKS.map((col) => (
              <div key={col.title}>
                <h4 className="text-xs font-bold uppercase tracking-wider text-white/45">
                  {col.title}
                </h4>
                <ul className="mt-5 space-y-3">
                  {col.items.map((item) => (
                    <li key={item.label}>
                      <a
                        href={item.href}
                        className="inline-block py-0.5 text-sm text-white/80 transition-colors hover:text-white focus-visible:text-white"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-8 pb-8 text-xs text-white/45 md:flex-row md:items-center">
          <div>© 2026 Linky. Tous droits réservés.</div>
          <div className="flex items-center gap-1.5">
            <span>Fait avec</span>
            <span className="text-danger">♥</span>
            <span>à Conakry.</span>
          </div>
        </div>
      </div>
      {/* grand mot-symbole, coupé par le bas de page */}
      <div aria-hidden className="relative -mb-[0.22em] select-none text-center">
        <span className="font-display block bg-gradient-to-b from-white/[0.14] to-white/0 bg-clip-text text-[30vw] font-extrabold leading-[0.8] tracking-[-0.06em] text-transparent">
          Linky
        </span>
      </div>
    </footer>
  );
}
