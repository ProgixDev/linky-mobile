'use client';

import { useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { Smartphone, ShieldCheck, PackageCheck, Store, Scale } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Eyebrow, Reveal } from './motion-kit';

/**
 * LE CHEMIN DE L'ARGENT (refonte 2026-12-30) — le séquestre raconté au
 * défilement : une pièce « GNF » voyage de l'acheteur au vendeur et s'arrête
 * chez Linky tant que l'acheteur n'a pas confirmé.
 *
 * N'affirme que ce que l'app fait déjà (et que la landing disait déjà) :
 * paiement → séquestre → confirmation de réception → vendeur crédité, et le
 * litige examiné par un humain.
 */
const STAGES: { Icon: LucideIcon; who: string; title: string; body: string }[] = [
  {
    Icon: Smartphone,
    who: 'Toi',
    title: 'Tu paies',
    body: 'Orange Money, MTN, Kulu, Soutra Money, PayCard ou carte bancaire. L\'argent part chez Linky, pas chez le vendeur.',
  },
  {
    Icon: ShieldCheck,
    who: 'Linky',
    title: 'Linky garde l\'argent',
    body: 'Il reste en séquestre. Le vendeur sait que c\'est payé : il prépare ta commande.',
  },
  {
    Icon: PackageCheck,
    who: 'Livraison',
    title: 'Tu reçois, tu confirmes',
    body: 'Tu valides la réception depuis la commande. Un souci ? Tu ouvres un litige à la place.',
  },
  {
    Icon: Store,
    who: 'Vendeur',
    title: 'Le vendeur est payé',
    body: 'L\'argent arrive sur son wallet Linky. Il le retire vers Orange Money ou MTN.',
  },
];

export function EscrowFlow() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 22, mass: 0.3 });
  const coinLeft = useTransform(p, [0.08, 0.88], ['0%', '100%']);
  const fill = useTransform(p, [0.08, 0.88], [0, 1]);
  const coinSpin = useTransform(p, [0, 1], [0, 720]);

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    const i = Math.min(STAGES.length - 1, Math.max(0, Math.floor(((v - 0.04) / 0.88) * STAGES.length)));
    setActive(i);
  });

  return (
    <section aria-labelledby="escrow-title" className="relative bg-[#F7F3EC]">
      {/* ── Ordinateur / tablette : scène collante pilotée par le défilement ── */}
      <div ref={ref} className="relative hidden md:block" style={{ height: reduce ? 'auto' : '320vh' }}>
        <div className={`${reduce ? '' : 'sticky top-0'} flex min-h-screen flex-col justify-center overflow-hidden py-20`}>
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#5fe3b4]/15 blur-[120px]" />
          <div className="relative mx-auto w-full max-w-7xl px-6 lg:px-10">
            <div className="mx-auto max-w-3xl text-center">
              <Eyebrow>Paiement escrow</Eyebrow>
              <h2 id="escrow-title" className="font-display mt-5 text-5xl font-extrabold leading-[1] tracking-[-0.03em] lg:text-[64px]">
                Le chemin de ton argent,{' '}
                <span className="font-accent text-[#0e6e55]">étape par étape.</span>
              </h2>
            </div>

            {/* La piste */}
            <div className="relative mx-auto mt-28 max-w-5xl">
              <div className="absolute left-[12.5%] right-[12.5%] top-[44px] h-1 rounded-full bg-[#E5DED1]">
                <motion.div
                  style={{ scaleX: reduce ? 1 : fill }}
                  className="h-full origin-left rounded-full bg-gradient-to-r from-[#0e6e55] via-[#1fa971] to-[#e8a53d]"
                />
                {!reduce && (
                  <motion.div
                    style={{ left: coinLeft }}
                    className="absolute -top-[92px] z-20 -translate-x-1/2"
                  >
                    <motion.div
                      style={{ rotateY: coinSpin }}
                      className="font-display flex h-14 w-14 items-center justify-center rounded-full border-4 border-[#f6c56f] bg-gradient-to-br from-[#f6c56f] via-[#e8a53d] to-[#b9771c] text-[12px] font-extrabold text-[#3a2405] shadow-[0_10px_30px_-6px_rgba(232,165,61,0.9),inset_0_2px_0_rgba(255,255,255,0.5)]"
                    >
                      GNF
                    </motion.div>
                    <span aria-hidden className="mx-auto mt-1 block h-5 w-px bg-gradient-to-b from-[#e8a53d] to-transparent" />
                  </motion.div>
                )}
              </div>

              <ol className="relative grid grid-cols-4 gap-4">
                {STAGES.map((s, i) => {
                  const on = reduce || i <= active;
                  const current = reduce || i === active;
                  return (
                    <li key={s.title} className="flex flex-col items-center text-center">
                      <div
                        className={`relative flex h-[88px] w-[88px] items-center justify-center rounded-[28px] transition-all duration-500 ${
                          on
                            ? 'bg-[#0e6e55] text-white shadow-[0_20px_40px_-16px_rgba(14,110,85,0.8)]'
                            : 'bg-white text-[#8c9590] ring-1 ring-[#E5DED1]'
                        } ${current ? 'scale-110' : 'scale-100'}`}
                      >
                        <s.Icon size={32} strokeWidth={1.6} />
                        {i === 1 && on && (
                          <span aria-hidden className="absolute inset-0 animate-ping rounded-[28px] ring-2 ring-[#5fe3b4]/60" />
                        )}
                      </div>
                      <div className={`mt-4 text-[11px] font-bold uppercase tracking-[0.14em] ${on ? 'text-[#0e6e55]' : 'text-[#8c9590]'}`}>
                        {s.who}
                      </div>
                      <h3 className={`font-display mt-2 text-xl font-bold tracking-tight transition-colors ${on ? 'text-[#0E1311]' : 'text-[#0E1311]/40'}`}>
                        {s.title}
                      </h3>
                      <p
                        className={`mt-2 max-w-[230px] text-[14px] leading-relaxed transition-all duration-500 ${
                          current ? 'translate-y-0 text-[#5e6864] opacity-100' : 'translate-y-2 text-[#5e6864] opacity-40'
                        }`}
                      >
                        {s.body}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </div>

            <Litige />
          </div>
        </div>
      </div>

      {/* ── Téléphone : la même histoire, en colonne ── */}
      <div className="px-5 py-24 sm:px-6 md:hidden">
        <Reveal>
          <Eyebrow>Paiement escrow</Eyebrow>
          <h2 className="font-display mt-5 text-[clamp(2.25rem,9vw,2.75rem)] font-extrabold leading-[1] tracking-[-0.03em]">
            Le chemin de ton argent,{' '}
            <span className="font-accent text-[#0e6e55]">étape par étape.</span>
          </h2>
        </Reveal>
        <ol className="relative mt-10 space-y-8">
          <span aria-hidden className="absolute bottom-6 left-[31px] top-6 w-1 rounded-full bg-gradient-to-b from-[#0e6e55] via-[#1fa971] to-[#e8a53d] opacity-30" />
          {STAGES.map((s, i) => (
            <Reveal key={s.title} as="li" delay={i * 0.05} className="relative flex gap-5">
              <span className="relative z-10 flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] bg-[#0e6e55] text-white shadow-[0_16px_30px_-14px_rgba(14,110,85,0.8)]">
                <s.Icon size={26} strokeWidth={1.6} />
              </span>
              <div className="pt-1">
                <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0e6e55]">{s.who}</div>
                <h3 className="font-display mt-1 text-xl font-bold tracking-tight">{s.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#5e6864]">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </ol>
        <Litige />
      </div>
    </section>
  );
}

function Litige() {
  return (
    <div className="mx-auto mt-14 flex max-w-xl items-center gap-4 rounded-3xl bg-white p-5 ring-1 ring-[#E5DED1] md:mt-16">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FCF1DC] text-[#8b5a0a]">
        <Scale size={22} strokeWidth={1.75} />
      </span>
      <p className="text-[14px] leading-relaxed text-[#1E2825]">
        <strong className="font-bold">Un problème avec la commande ?</strong>{' '}
        Tu ouvres un litige depuis la commande, et un humain de l&apos;équipe
        Linky l&apos;examine — en français.
      </p>
    </div>
  );
}
