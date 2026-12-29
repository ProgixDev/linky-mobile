'use client';

import { useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Search, CreditCard, PackageCheck, Camera, Megaphone, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Eyebrow, Reveal } from './motion-kit';

type Audience = 'buyer' | 'seller';

interface Step {
  Icon: LucideIcon;
  title: string;
  body: string;
}

// Textes validés par le client (2026-12-29).
const STEPS: Record<Audience, Step[]> = {
  buyer: [
    {
      Icon: Search,
      title: 'Trouve ce qu\'il te faut',
      body: 'Cherche un produit ou un logement, filtre par ville, prix, état.',
    },
    {
      Icon: CreditCard,
      title: 'Paie en toute sécurité',
      body: 'Orange Money, MTN, Kulu, Soutra Money, PayCard, carte bancaire ou wallet Linky. Escrow inclus.',
    },
    {
      Icon: PackageCheck,
      title: 'Reçois et confirme',
      body: 'Tu valides la réception. Le vendeur est payé. Sinon, on arbitre.',
    },
  ],
  seller: [
    {
      Icon: Camera,
      title: 'Publie en 2 minutes',
      body: 'Un article, une maison, un terrain : photos, prix, lieu. Annonce visible dans tout le pays.',
    },
    {
      Icon: Megaphone,
      title: 'Booste tes ventes',
      body: 'Mets en avant tes annonces pendant 3 à 30 jours, à partir de 5 000 GNF.',
    },
    {
      Icon: Wallet,
      title: 'Encaisse rapide',
      body: 'Retire ton solde vers Orange Money ou MTN.',
    },
  ],
};

// Les personnages 3D de l'app (écran « Choisis ton rôle »).
const CAST: Record<Audience, { src: string; alt: string; cls: string }[]> = {
  buyer: [{ src: '/images/role-acheteur.png', alt: 'Une acheteuse Linky, ses sacs à la main', cls: 'left-1/2 w-[88%] -translate-x-1/2' }],
  seller: [
    { src: '/images/role-agent.png', alt: 'Une agente immobilière Linky présentant une maquette de maison', cls: 'left-[-4%] w-[70%]' },
    { src: '/images/role-vendeur.png', alt: 'Un vendeur Linky avec sa caisse de produits', cls: 'right-[-6%] w-[72%]' },
  ],
};

export function HowItWorks() {
  const reduce = useReducedMotion();
  const [audience, setAudience] = useState<Audience>('buyer');
  const steps = STEPS[audience];

  return (
    <section id="how" className="relative scroll-mt-20 overflow-hidden bg-white py-24 md:py-32">
      <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="grid items-center gap-14 lg:grid-cols-[1fr_1fr] lg:gap-20">
          {/* ── Texte + étapes ── */}
          <div>
            <Reveal>
              <Eyebrow>Comment ça marche</Eyebrow>
              <h2 className="font-display mt-5 text-[clamp(1.7rem,7.2vw,2.2rem)] font-bold leading-[1] tracking-[-0.02em] md:text-[44px] lg:text-[50px]">
                3 étapes, <span className="font-accent text-[#0e6e55]">quel que soit ton statut.</span>
              </h2>
            </Reveal>

            {/* Sélecteur */}
            <Reveal delay={0.1}>
              <div
                role="group"
                aria-label="Je suis…"
                className="relative mt-9 grid w-full max-w-[520px] grid-cols-[0.8fr_1.2fr] rounded-[22px] bg-[#F7F3EC] p-1.5 ring-1 ring-[#E5DED1]"
              >
                {(['buyer', 'seller'] as const).map((a) => {
                  const active = audience === a;
                  return (
                    <button
                      key={a}
                      aria-pressed={active}
                      onClick={() => setAudience(a)}
                      className={`relative z-10 min-h-12 rounded-2xl px-3 py-2 text-[13px] font-bold leading-tight transition-colors sm:px-5 sm:text-sm ${
                        active ? 'text-white' : 'text-[#5e6864] hover:text-[#0E1311]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="audience-pill"
                          className="absolute inset-0 -z-10 rounded-2xl bg-[#0E1311] shadow-[0_10px_24px_-12px_rgba(14,19,17,0.7)]"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        />
                      )}
                      {a === 'buyer' ? 'Je suis acheteur' : 'Je suis vendeur, agent immo ou propriétaire'}
                    </button>
                  );
                })}
              </div>
            </Reveal>

            <ol className="relative mt-10 space-y-2">
              {/* fil qui relie les étapes */}
              <span aria-hidden className="absolute bottom-8 left-[27px] top-8 w-px bg-gradient-to-b from-[#0e6e55]/40 via-[#e8a53d]/40 to-[#0e6e55]/10" />
              <AnimatePresence mode="popLayout" initial={false}>
                {steps.map((s, i) => (
                  <motion.li
                    key={`${audience}-${s.title}`}
                    initial={reduce ? false : { opacity: 0, x: 24, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                    exit={reduce ? undefined : { opacity: 0, x: -24, filter: 'blur(6px)' }}
                    transition={{ duration: 0.45, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    className="relative flex gap-5 rounded-3xl p-2 pr-4 transition-colors hover:bg-[#F7F3EC]"
                  >
                    <span className="relative z-10 flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-2xl bg-[#0e6e55] text-white shadow-[0_12px_26px_-10px_rgba(14,110,85,0.75)]">
                      <s.Icon size={23} strokeWidth={1.75} />
                      <span className="font-num absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#e8a53d] text-[11px] text-[#0E1311] ring-2 ring-white">
                        {i + 1}
                      </span>
                    </span>
                    <div className="pt-1">
                      <h3 className="font-display text-xl font-semibold tracking-tight">{s.title}</h3>
                      <p className="mt-1.5 text-[15px] leading-relaxed text-[#5e6864]">{s.body}</p>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </div>

          {/* ── Scène : personnages 3D de l'app ── */}
          <Reveal delay={0.15}>
            <div className="perspective relative mx-auto aspect-square w-full max-w-[540px]">
              <div aria-hidden className="absolute inset-[8%] rounded-full bg-gradient-to-br from-[#E8F2EE] via-[#F7F3EC] to-[#FCF1DC]" />
              <div aria-hidden className="spin-slow absolute inset-[3%] rounded-full border border-dashed border-[#0e6e55]/25" style={{ ['--spin-duration' as string]: '50s' }} />
              {/* orbite en perspective, derrière les personnages */}
              <div aria-hidden className="spin-slow absolute bottom-[10%] left-1/2 h-[20%] w-[80%] rounded-[50%] border-2 border-dashed border-[#e8a53d]/50" style={{ transform: 'translateX(-50%) rotateX(70deg)', ['--spin-duration' as string]: '18s' }} />
              <div aria-hidden className="absolute bottom-[12%] left-1/2 h-[8%] w-[60%] -translate-x-1/2 rounded-[50%] bg-[#0e6e55]/25 blur-2xl" />

              <AnimatePresence mode="popLayout" initial={false}>
                {CAST[audience].map((c, i) => (
                  <motion.div
                    key={c.src}
                    initial={reduce ? false : { opacity: 0, y: 40, rotateY: -40, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, rotateY: 0, scale: 1 }}
                    exit={reduce ? undefined : { opacity: 0, y: 30, rotateY: 40, scale: 0.9 }}
                    transition={{ duration: 0.7, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                    className={`absolute bottom-[6%] aspect-square ${c.cls}`}
                    style={{ zIndex: i === 0 ? 1 : 2 }}
                  >
                    <Image
                      src={c.src}
                      alt={c.alt}
                      fill
                      sizes="(min-width: 1024px) 480px, 80vw"
                      className="object-contain object-bottom [mask-image:linear-gradient(to_bottom,black_72%,transparent_97%)]"
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
