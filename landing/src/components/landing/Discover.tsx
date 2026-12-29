'use client';

import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { Heart, MessageCircle, Bookmark } from 'lucide-react';
import { Eyebrow, Reveal } from './motion-kit';

export function Discover() {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  // Le téléphone pivote en 3D pendant qu'on fait défiler la section.
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const p = useSpring(scrollYProgress, { stiffness: 80, damping: 20, mass: 0.4 });
  const rotY = useTransform(p, [0, 0.5, 1], reduceMotion ? [0, 0, 0] : [-28, -6, 14]);
  const rotX = useTransform(p, [0, 0.5, 1], reduceMotion ? [0, 0, 0] : [14, 4, -6]);
  const phoneY = useTransform(p, [0, 1], reduceMotion ? [0, 0] : [80, -80]);
  const ringRot = useTransform(p, [0, 1], [0, 120]);
  return (
    <section
      ref={ref}
      id="decouvrir"
      className="relative scroll-mt-20 overflow-hidden bg-[#06120d] py-24 text-white md:py-36"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="dot-grid-light absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="absolute -left-32 top-1/4 h-[520px] w-[520px] rounded-full bg-[#0e6e55]/40 blur-[120px]" />
        <div className="absolute bottom-0 right-[-10%] h-[460px] w-[460px] rounded-full bg-[#e8a53d]/25 blur-[120px]" />
      </div>

      <div className="relative mx-auto grid max-w-7xl gap-12 px-5 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-20 lg:px-10">
        <Reveal>
          <Eyebrow tone="dark">Découvrir</Eyebrow>
          <h2 className="font-display mt-5 text-[clamp(1.7rem,7.2vw,2.2rem)] font-bold leading-[1] tracking-[-0.02em] md:text-[44px] lg:text-[50px]">
            Découvre les annonces comme sur tes{' '}
            <span className="font-accent bg-gradient-to-r from-[#5FE3B4] to-[#e8a53d] bg-clip-text pr-1 text-transparent">
              réseaux sociaux.
            </span>
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/70">
            Des vidéos d&apos;articles et de logements, à faire défiler du
            pouce. Aime, sauvegarde, contacte le vendeur — sans quitter le fil.
          </p>

          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {[
              // Les quatre tuiles portaient des mesures (1,2 M de vues/mois,
              // ×3 d'engagement, +30 % de conversion, <2 s de chargement) sur
              // un fil qui n'a jamais servi un seul utilisateur reel, et sur
              // une infrastructure ou rien ne mesure quoi que ce soit. On garde
              // la forme, on y met ce qui est vrai : ce que le fil FAIT.
              { num: '↕', label: 'Articles et logements dans le même fil' },
              { num: '♥', label: 'Aime et sauvegarde en un geste' },
              { num: '⌁', label: 'Contacte le vendeur sans quitter le fil' },
              { num: '⤓', label: 'Pensé pour les connexions lentes' },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm transition-colors hover:border-[#5fe3b4]/40 hover:bg-white/[0.07]"
              >
                <div className="font-display text-3xl font-semibold tracking-tight">
                  {s.num}
                </div>
                <div className="mt-1.5 text-sm text-white/60">{s.label}</div>
              </div>
            ))}
          </div>
        </Reveal>

        {/* Téléphone en 3D */}
        <div className="perspective relative flex justify-center py-6">
          {/* anneaux et halo derrière */}
          <motion.div aria-hidden style={{ rotate: ringRot }} className="absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/10" />
          <div aria-hidden className="absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#5fe3b4]/15" />
          <div aria-hidden className="absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#5fe3b4]/20 blur-[80px]" />

          {/* cœurs qui montent à côté du téléphone */}
          {!reduceMotion &&
            [0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                aria-hidden
                className="rise absolute bottom-[30%] right-[12%] z-30 text-2xl text-[#ff5a6a] sm:right-[18%]"
                style={{
                  ['--rise-delay' as string]: `${i * 0.7}s`,
                  ['--drift' as string]: `${(i % 2 ? 1 : -1) * (10 + i * 6)}px`,
                  ['--rise-duration' as string]: '3.5s',
                }}
              >
                ♥
              </span>
            ))}

          <motion.div
            style={{ rotateY: rotY, rotateX: rotX, y: phoneY, transformStyle: 'preserve-3d' }}
            className="relative w-full max-w-[300px] rounded-[44px] bg-gradient-to-b from-[#2a2f2c] to-black p-3 shadow-[40px_60px_120px_-30px_rgba(0,0,0,0.8),inset_0_0_0_1px_rgba(255,255,255,0.08)]"
          >
            <div className="relative aspect-[300/600] w-full overflow-hidden rounded-[32px] bg-[#0E1311]">
              <div className="absolute left-1/2 top-2 z-30 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />

              {/* UNE VRAIE VIDÉO DU FIL DÉCOUVRIR : l'annonce « Galaxy Book 5 »
                  de la boutique ATLAS (compte du client). Demande du 2026-12-30 :
                  pas de femmes sur la landing, des produits (ordinateur,
                  téléphone, voiture…). 4,6 s, sans le son, 540 px, 150 Ko ; la
                  photo accrochée au mur est floutée. Le poster s'affiche tant
                  que la vidéo charge et reste seul si le visiteur a demandé
                  moins d'animations. */}
              <video
                className="absolute inset-0 h-full w-full object-cover"
                src="/videos/decouvrir-galaxy-book.mp4"
                poster="/videos/decouvrir-galaxy-book-poster.jpg"
                autoPlay={!reduceMotion}
                muted
                loop
                playsInline
                preload={reduceMotion ? 'none' : 'metadata'}
                aria-label="Vidéo d'une annonce d'ordinateur dans le fil Découvrir de Linky"
              />

              {/* Voile bas, pour lire le prix sur n'importe quelle image */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent" />

              {/* Top filter chips */}
              <div className="absolute top-10 left-4 right-4 z-10 flex gap-2">
                <div className="rounded-full bg-white px-3 py-1 text-[10px] font-bold text-black">
                  Tout
                </div>
                <div className="rounded-full bg-black/40 px-3 py-1 text-[10px] font-bold text-white ring-1 ring-white/15">
                  Articles
                </div>
                <div className="rounded-full bg-black/40 px-3 py-1 text-[10px] font-bold text-white ring-1 ring-white/15">
                  Immo
                </div>
              </div>

              {/* Right rail */}
              <div className="absolute right-3 bottom-44 z-10 flex flex-col items-center gap-3">
                {/* Sans compteurs : des chiffres inventés (« 3.4k ») sur une
                    vraie annonce seraient un mensonge. */}
                {[
                  { Icon: Heart, fill: true },
                  { Icon: MessageCircle },
                  { Icon: Bookmark },
                ].map((it, i) => (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <motion.div
                      animate={
                        i === 0 && !reduceMotion
                          ? { scale: [1, 1.12, 1] }
                          : undefined
                      }
                      transition={{ duration: 1.5, repeat: Infinity }}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/40 ring-1 ring-white/15"
                    >
                      <it.Icon
                        size={18}
                        fill={it.fill ? '#fff' : 'none'}
                        color="#fff"
                        strokeWidth={2}
                      />
                    </motion.div>
                  </div>
                ))}
              </div>

              {/* Bottom info */}
              <div className="absolute bottom-20 left-4 right-20 z-10">
                <div className="text-base font-bold leading-tight">
                  Galaxy Book 5
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-xl font-bold">15 000 000</span>
                  <span className="text-xs font-semibold text-white/70">GNF</span>
                </div>
              </div>

            </div>
            {/* reflet sur la vitre */}
            <div aria-hidden className="pointer-events-none absolute inset-3 rounded-[32px] bg-gradient-to-br from-white/15 via-transparent to-transparent" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
