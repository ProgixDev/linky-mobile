'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { AppStoreBadges } from './AppStoreBadges';

const NAV_LINKS = [
  { href: '/#comment', label: 'Pourquoi Linky' },
  { href: '/#how', label: 'Comment ça marche' },
  { href: '/#decouvrir', label: 'Découvrir' },
  { href: '/#diaspora', label: 'Diaspora' },
  { href: '/#faq', label: 'FAQ' },
];

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.2 });

  // Événement de défilement (pas d'effet) : l'état change seulement au
  // franchissement du seuil.
  useMotionValueEvent(scrollY, 'change', (y) => {
    const next = y > 24;
    if (next !== scrolled) setScrolled(next);
  });

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      {/* barre de progression de lecture */}
      <motion.div
        aria-hidden
        style={{ scaleX: progress }}
        className="absolute inset-x-0 top-0 h-[3px] origin-left bg-gradient-to-r from-[#0e6e55] via-[#1fa971] to-[#e8a53d]"
      />
      <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-4 lg:px-8">
        <div
          className={`flex h-14 items-center justify-between rounded-full pl-3 pr-2 transition-all duration-500 sm:h-16 sm:pl-4 ${
            scrolled || open
              ? 'bg-white/80 shadow-[0_12px_40px_-20px_rgba(14,19,17,0.35)] ring-1 ring-[#E5DED1]/80 backdrop-blur-xl'
              : 'bg-transparent'
          }`}
        >
          <Link href="/" aria-label="Linky — accueil" className="flex items-center gap-2.5 rounded-full">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-[#F7F3EC] ring-1 ring-[#E5DED1]">
              <Image src="/images/icon.png" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight">Linky</span>
          </Link>

          <nav aria-label="Navigation principale" className="hidden items-center gap-0.5 lg:flex">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="rounded-full px-4 py-2 text-sm font-semibold text-[#5e6864] transition-colors hover:bg-[#0e6e55]/[0.07] hover:text-[#0E1311]"
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="#download"
              className="shine inline-flex h-11 items-center gap-1.5 rounded-full bg-[#0E1311] px-4 text-sm font-bold text-white transition-transform hover:-translate-y-0.5 sm:px-5"
            >
              <span className="text-white">Télécharger</span>
              <ArrowRight size={15} className="hidden text-white sm:block" />
            </a>
            <button
              aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen((s) => !s)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#0E1311] ring-1 ring-[#E5DED1] transition-colors hover:bg-[#EFE8DA] lg:hidden"
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {open && (
            <motion.div
              id="mobile-nav"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="mt-2 overflow-hidden rounded-[28px] bg-white/95 p-3 shadow-[0_30px_60px_-30px_rgba(14,19,17,0.5)] ring-1 ring-[#E5DED1] backdrop-blur-xl lg:hidden"
            >
              <nav aria-label="Navigation mobile" className="flex flex-col">
                {NAV_LINKS.map((l, i) => (
                  <motion.a
                    key={l.href}
                    href={l.href}
                    onClick={() => setOpen(false)}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.04 * i }}
                    className="font-display flex min-h-12 items-center justify-between rounded-2xl px-4 text-lg font-bold text-[#0E1311] transition-colors hover:bg-[#F7F3EC]"
                  >
                    {l.label}
                    <ArrowRight size={16} className="text-[#0e6e55]" />
                  </motion.a>
                ))}
              </nav>
              <div className="mt-3 border-t border-[#E5DED1] px-1 pt-4 pb-1">
                <AppStoreBadges variant="dark" size="md" idPrefix="menu" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
