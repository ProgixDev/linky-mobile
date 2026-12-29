'use client';

import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import Image from 'next/image';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { ArrowRight, BadgeCheck, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { AppStoreBadges } from './AppStoreBadges';
import { LinkKnot3D } from './LinkKnot3D';
import { DEPOSE_PLAY_URL } from '@/lib/download';

const EASE = [0.22, 1, 0.36, 1] as const;

// Le titre, mot par mot (demande du client, 2026-12-29 : « La marketplace tout
// en un est maintenant disponible en Guinée »). « tout-en-un » reste d'un bloc.
const TITLE: { w: string; accent?: boolean }[] = [
  { w: 'La' },
  { w: 'marketplace' },
  { w: 'tout-en-un', accent: true },
  { w: 'est' },
  { w: 'disponible' },
  { w: 'en' },
  { w: 'Guinée.' },
];

function useParallax(mx: MotionValue<number>, my: MotionValue<number>, depth: number) {
  const x = useTransform(mx, (v) => v * depth);
  const y = useTransform(my, (v) => v * depth);
  return { x, y };
}

export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);

  // Pointeur → décalage des cartes flottantes (profondeurs différentes).
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mx = useSpring(rawX, { stiffness: 60, damping: 16 });
  const my = useSpring(rawY, { stiffness: 60, damping: 16 });
  const near = useParallax(mx, my, 26);
  const mid = useParallax(mx, my, 16);
  const far = useParallax(mx, my, 9);

  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    rawX.set((e.clientX - r.left) / r.width - 0.5);
    rawY.set((e.clientY - r.top) / r.height - 0.5);
  };

  // Défilement → la scène recule et s'efface doucement.
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end start'] });
  const stageY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 90]);
  const stageScale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.86]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -60]);

  const fadeUp = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 22, filter: 'blur(6px)' },
          animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
          transition: { duration: 0.8, delay, ease: EASE },
        };

  return (
    <section
      ref={sectionRef}
      onPointerMove={onMove}
      className="relative isolate overflow-hidden bg-[#F7F3EC] pt-24 sm:pt-28 lg:min-h-[100svh]"
    >
      {/* ── Atmosphère : grille de points, halos vert et or, anneaux ── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_60%_40%,black,transparent)]" />
        <div className="absolute -right-40 -top-40 h-[640px] w-[640px] rounded-full bg-[#5fe3b4]/25 blur-[120px]" />
        <div className="absolute -bottom-48 left-[-10%] h-[520px] w-[520px] rounded-full bg-[#e8a53d]/20 blur-[120px]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-[#F7F3EC]" />
      </div>

      <div className="mx-auto grid max-w-7xl items-center gap-6 px-5 pb-10 sm:px-6 lg:min-h-[calc(100svh-7rem)] lg:grid-cols-[1.02fr_0.98fr] lg:gap-4 lg:px-10 lg:pb-16">
        {/* ── Texte ── */}
        <motion.div style={{ y: copyY }} className="relative z-10 max-w-2xl">
          <motion.div
            {...fadeUp(0)}
            className="inline-flex w-fit items-center gap-2 rounded-full border border-[#0e6e55]/20 bg-white/70 px-3 py-1.5 shadow-[0_6px_20px_-12px_rgba(14,110,85,0.6)] backdrop-blur"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#1fa971] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#1fa971]" />
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0A5240]">
              Nouveau · sur iPhone et Android
            </span>
          </motion.div>

          <h1 className="font-display mt-6 text-[clamp(1.95rem,8.8vw,2.6rem)] font-bold leading-[1.05] tracking-[-0.025em] text-[#0E1311] sm:text-[46px] md:text-[56px] lg:text-[46px] xl:text-[54px]">
            {TITLE.map((t, i) => (
              <span key={t.w} className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                <motion.span
                  className={`inline-block ${
                    t.accent
                      ? 'font-accent whitespace-nowrap bg-gradient-to-r from-[#0e6e55] via-[#1fa971] to-[#e8a53d] bg-clip-text pr-[0.06em] text-transparent'
                      : ''
                  }`}
                  initial={reduce ? false : { y: '110%', rotate: 4 }}
                  animate={{ y: '0%', rotate: 0 }}
                  transition={{ duration: 0.9, delay: 0.08 + i * 0.07, ease: EASE }}
                >
                  {t.w}
                </motion.span>
                {i < TITLE.length - 1 && '\u00a0'}
              </span>
            ))}
          </h1>

          <motion.p
            {...fadeUp(0.55)}
            className="mt-6 max-w-xl text-[17px] leading-relaxed text-[#1E2825]/85 sm:text-lg"
          >
            Achète, vends ou trouve un logement. Paiement Mobile Money sécurisé
            par escrow, vendeurs vérifiés, et un fil Découvrir pour repérer les
            pépites.
          </motion.p>

          <motion.div {...fadeUp(0.7)} className="mt-8">
            <AppStoreBadges variant="dark" size="lg" idPrefix="hero" />
            <a
              href={DEPOSE_PLAY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#0A5240]"
            >
              <span className="whitespace-nowrap rounded-md bg-[#0e6e55]/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                Livreur ?
              </span>
              <span className="underline decoration-[#0e6e55]/30 underline-offset-4 transition-colors group-hover:decoration-[#0e6e55]">
                Télécharge Dépose sur Google Play
              </span>
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </a>
          </motion.div>

          <motion.ul
            {...fadeUp(0.85)}
            className="mt-9 flex flex-wrap gap-2 text-[13px] font-semibold text-[#1E2825]/80"
          >
            {[
              { Icon: Lock, t: 'Paiement escrow' },
              { Icon: BadgeCheck, t: 'Vendeurs vérifiés' },
              { Icon: Sparkles, t: 'Articles et immobilier' },
            ].map(({ Icon, t }) => (
              <li
                key={t}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 ring-1 ring-[#E5DED1] backdrop-blur"
              >
                <Icon size={14} className="text-[#0e6e55]" />
                {t}
              </li>
            ))}
          </motion.ul>
        </motion.div>

        {/* ── Scène 3D ── */}
        <motion.div
          style={{ y: stageY, scale: stageScale }}
          className="relative mx-auto aspect-[1/0.92] w-full max-w-[620px] lg:max-w-none"
        >
          {/* anneaux qui tournent derrière le nœud */}
          <div aria-hidden className="absolute inset-[6%] rounded-full border border-dashed border-[#0e6e55]/20 spin-slow" />
          <div
            aria-hidden
            className="absolute inset-[18%] rounded-full border border-[#e8a53d]/25 spin-slow"
            style={{ ['--spin-duration' as string]: '60s', animationDirection: 'reverse' }}
          />
          <div aria-hidden className="absolute inset-[26%] rounded-full bg-gradient-to-br from-white/80 to-[#E8F2EE]/40 blur-2xl" />

          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.85, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 1.4, delay: 0.2, ease: EASE }}
            className="absolute inset-0"
          >
            <LinkKnot3D className="h-full w-full" priority posterSizes="(min-width: 1024px) 620px, 92vw" />
          </motion.div>

          {/* ombre portée qui respire */}
          <div
            aria-hidden
            className="shadow-breathe absolute bottom-[9%] left-1/2 h-6 w-[46%] -translate-x-1/2 rounded-[50%] bg-[#0E1311]/25 blur-xl"
          />

          {/* Carte 1 : séquestre */}
          <FloatCard
            style={near}
            delay={1.0}
            float="7s"
            className="left-0 top-[6%] sm:left-[2%]"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0e6e55] text-white">
                <ShieldCheck size={19} />
              </span>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#0e6e55]">
                  Gardé en séquestre
                </div>
                <div className="font-display text-[17px] font-semibold leading-tight text-[#0E1311]">
                  15 000 000 <span className="text-[11px] text-[#5e6864]">GNF</span>
                </div>
              </div>
            </div>
          </FloatCard>

          {/* Carte 2 : vendeur vérifié */}
          <FloatCard
            style={mid}
            delay={1.15}
            float="8s"
            floatDelay="-2s"
            className="right-0 top-[38%] hidden sm:right-[1%] sm:block"
          >
            <div className="flex items-center gap-2.5">
              <span className="relative h-10 w-10 overflow-hidden rounded-full bg-[#E8F2EE] ring-2 ring-white">
                <Image
                  src="/images/role-vendeur.png"
                  alt=""
                  fill
                  sizes="40px"
                  className="object-cover object-[50%_18%] scale-[1.6]"
                />
              </span>
              <div>
                <div className="flex items-center gap-1 text-[13px] font-bold text-[#0E1311]">
                  Vendeur vérifié
                  <BadgeCheck size={15} className="text-[#1fa971]" />
                </div>
                <div className="text-[11px] font-medium text-[#5e6864]">Pièce d&apos;identité + selfie</div>
              </div>
            </div>
          </FloatCard>

          {/* Carte 3 : moyens de paiement */}
          <FloatCard
            style={far}
            delay={1.3}
            float="9s"
            floatDelay="-4s"
            className="bottom-[2%] right-0 sm:bottom-[4%] sm:left-[8%] sm:right-auto"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#5e6864]">
              Paye comme tu veux
            </div>
            <div className="mt-2 flex gap-1.5">
              {['orange-money', 'mtn-momo', 'kulu', 'soutra-money', 'paycard', 'card'].map((p) => (
                <span
                  key={p}
                  className="relative h-8 w-8 overflow-hidden rounded-full bg-white ring-1 ring-black/5"
                >
                  <Image src={`/images/pay/pay-${p}.png`} alt="" fill sizes="32px" className="object-cover" />
                </span>
              ))}
            </div>
          </FloatCard>
        </motion.div>
      </div>

      {/* indice de défilement */}
      <div aria-hidden className="pointer-events-none hidden justify-center pb-8 lg:flex">
        <div className="flex h-10 w-6 justify-center rounded-full border-2 border-[#0E1311]/20 pt-2">
          <motion.span
            className="h-2 w-1 rounded-full bg-[#0E1311]/40"
            animate={reduce ? undefined : { y: [0, 12, 0], opacity: [1, 0.2, 1] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        </div>
      </div>
    </section>
  );
}

function FloatCard({
  children,
  className,
  style,
  delay,
  float,
  floatDelay = '0s',
}: {
  children: React.ReactNode;
  className: string;
  style: { x: MotionValue<number>; y: MotionValue<number> };
  delay: number;
  float: string;
  floatDelay?: string;
}) {
  const reduce = useReducedMotion();
  return (
    // Deux couches : l'extérieure suit la souris (parallaxe), l'intérieure
    // joue l'entrée. Sur la même couche, les deux se disputeraient le « y ».
    <motion.div style={style} className={`absolute z-10 ${className}`}>
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.8, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.9, delay, ease: EASE }}
      >
        <div
          className="float-y rounded-2xl border border-white/70 bg-white/75 p-3 shadow-[0_24px_50px_-22px_rgba(14,19,17,0.45)] backdrop-blur-xl sm:p-3.5"
          style={{ ['--float-duration' as string]: float, ['--float-delay' as string]: floatDelay }}
        >
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
}
