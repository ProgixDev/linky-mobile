'use client';

import { useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Search, CreditCard, PackageCheck, Camera, Megaphone, Wallet, ShieldCheck, CheckCircle2 } from 'lucide-react';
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

// LA SCÈNE DE DROITE (demande du 2026-12-30 : pas de femmes sur la landing,
// des produits). Acheteur = des annonces réelles du client en éventail 3D ;
// vendeur = le personnage 3D du vendeur de l'app, avec son annonce publiée.
type Piece = {
  key: string;
  cls: string;
  rot: string;
  z: number;
  node: React.ReactNode;
};

function ProductCard({ img, title, line, imgCls = 'object-cover' }: { img: string; title: string; line: React.ReactNode; imgCls?: string }) {
  return (
    <div className="overflow-hidden rounded-[22px] bg-white shadow-[0_30px_60px_-25px_rgba(14,19,17,0.45)] ring-1 ring-black/5">
      <div className="relative aspect-[4/3] bg-[#F7F3EC]">
        <Image src={img} alt="" fill sizes="260px" className={imgCls} />
      </div>
      <div className="p-3.5">
        <div className="font-display text-[15px] font-semibold leading-tight text-[#0E1311]">{title}</div>
        <div className="mt-1 text-[13px] font-semibold text-[#5e6864]">{line}</div>
      </div>
    </div>
  );
}

const SCENE: Record<Audience, Piece[]> = {
  buyer: [
    {
      key: 'quest',
      cls: 'left-0 top-[6%] w-[37%]',
      rot: 'rotateY(22deg) rotateZ(-8deg)',
      z: 1,
      node: <ProductCard img="/images/products/meta-quest.webp" title="Meta Quest 3" line={<>5 000 000 <span className="text-[10px]">GNF</span></>} />,
    },
    {
      key: 'watch',
      cls: 'right-0 top-0 w-[35%]',
      rot: 'rotateY(-22deg) rotateZ(7deg)',
      z: 1,
      node: (
        <ProductCard
          img="/images/products/galaxy-watch.webp"
          title="Galaxy Watch 7"
          line={<span className="inline-flex items-center gap-1 text-[#d14f3c]">♥ Sauvegardé</span>}
        />
      ),
    },
    {
      key: 'book',
      cls: 'left-1/2 bottom-[4%] w-[44%] -translate-x-1/2',
      rot: 'rotateX(8deg)',
      z: 2,
      node: (
        <div className="relative">
          <ProductCard img="/images/products/galaxy-book.webp" title="Galaxy Book 5" imgCls="object-cover object-[50%_30%]" line={<>15 000 000 <span className="text-[10px]">GNF</span></>} />
          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[#0e6e55] px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
            <ShieldCheck size={13} /> Escrow
          </span>
        </div>
      ),
    },
  ],
  seller: [
    {
      key: 'vendeur',
      cls: 'left-1/2 bottom-[6%] w-[86%] -translate-x-1/2 aspect-square',
      rot: 'none',
      z: 1,
      node: (
        <Image
          src="/images/role-vendeur.png"
          alt="Un vendeur Linky avec sa caisse de produits"
          fill
          sizes="(min-width: 1024px) 480px, 80vw"
          className="object-contain object-bottom [mask-image:linear-gradient(to_bottom,black_72%,transparent_97%)]"
        />
      ),
    },
    {
      key: 'published',
      cls: 'left-0 top-[14%] w-[46%] sm:left-[2%]',
      rot: 'rotateY(18deg) rotateZ(-5deg)',
      z: 2,
      node: (
        <div className="rounded-2xl bg-white/90 p-2.5 shadow-[0_24px_50px_-22px_rgba(14,19,17,0.5)] ring-1 ring-black/5 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-[#F7F3EC]">
              <Image src="/images/products/galaxy-book.webp" alt="" fill sizes="44px" className="object-cover" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#1fa971]">
                <CheckCircle2 size={12} /> Publiée
              </div>
              <div className="truncate text-[13px] font-bold text-[#0E1311]">Galaxy Book 5</div>
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'boost',
      cls: 'right-0 top-[30%] sm:right-[2%]',
      rot: 'rotateY(-18deg) rotateZ(5deg)',
      z: 2,
      node: (
        <div className="inline-flex items-center gap-2 rounded-full bg-[#e8a53d] px-3.5 py-2 text-[13px] font-bold text-[#0E1311] shadow-[0_18px_40px_-18px_rgba(232,165,61,0.9)]">
          <Megaphone size={15} /> Boost · 7 jours
        </div>
      ),
    },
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

          {/* ── Scène 3D : produits (acheteur) ou vendeur (vendeur) ── */}
          <Reveal delay={0.15}>
            <div className="perspective relative mx-auto aspect-square w-full max-w-[540px]">
              <div aria-hidden className="absolute inset-[8%] rounded-full bg-gradient-to-br from-[#E8F2EE] via-[#F7F3EC] to-[#FCF1DC]" />
              <div aria-hidden className="spin-slow absolute inset-[3%] rounded-full border border-dashed border-[#0e6e55]/25" style={{ ['--spin-duration' as string]: '50s' }} />
              {/* orbite en perspective, derrière les personnages */}
              <div aria-hidden className="spin-slow absolute bottom-[10%] left-1/2 h-[20%] w-[80%] rounded-[50%] border-2 border-dashed border-[#e8a53d]/50" style={{ transform: 'translateX(-50%) rotateX(70deg)', ['--spin-duration' as string]: '18s' }} />
              <div aria-hidden className="absolute bottom-[12%] left-1/2 h-[8%] w-[60%] -translate-x-1/2 rounded-[50%] bg-[#0e6e55]/25 blur-2xl" />

              <AnimatePresence mode="popLayout" initial={false}>
                {SCENE[audience].map((c, i) => (
                  <motion.div
                    key={c.key}
                    initial={reduce ? false : { opacity: 0, y: 40, rotateY: -40, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, rotateY: 0, scale: 1 }}
                    exit={reduce ? undefined : { opacity: 0, y: 30, rotateY: 40, scale: 0.9 }}
                    transition={{ duration: 0.7, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
                    className={`absolute ${c.cls}`}
                    style={{ zIndex: c.z }}
                  >
                    <div className="float-y h-full w-full" style={{ ['--float-delay' as string]: `${-i * 1.7}s`, ['--float-duration' as string]: `${6 + i}s` }}>
                      <div className="h-full w-full" style={{ transform: c.rot }}>
                        {c.node}
                      </div>
                    </div>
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
