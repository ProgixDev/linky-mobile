'use client';

import { motion, useReducedMotion } from 'motion/react';
import { Sparkles, Heart, MessageCircle, Bookmark } from 'lucide-react';

export function Discover() {
  const reduceMotion = useReducedMotion();
  return (
    <section
      id="decouvrir"
      className="relative scroll-mt-20 overflow-hidden bg-[#0E1311] py-20 text-white md:py-32"
    >
      <div className="pointer-events-none absolute inset-0 opacity-60">
        <div className="absolute -left-32 top-1/4 h-[420px] w-[420px] rounded-full bg-primary/30 blur-3xl" />
        <div className="absolute right-[-10%] bottom-0 h-[360px] w-[360px] rounded-full bg-accent/25 blur-3xl" />
      </div>

      <div className="relative mx-auto grid max-w-7xl gap-12 px-5 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-20 lg:px-10">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-accent/15 px-3 py-1.5 ring-1 ring-accent/30">
            <Sparkles size={13} className="text-accent" />
            <span className="text-xs font-bold uppercase tracking-wider text-accent">
              Découvrir
            </span>
          </div>
          <h2 className="font-display mt-5 text-[clamp(2rem,8vw,2.5rem)] font-bold leading-[1.05] tracking-tight md:text-6xl">
            Découvre les annonces comme sur tes{' '}
            <span className="bg-gradient-to-r from-[#5FE3B4] to-accent bg-clip-text text-transparent">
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
                className="rounded-2xl border border-white/8 bg-white/[0.04] p-5"
              >
                <div className="font-display text-3xl font-bold tracking-tight">
                  {s.num}
                </div>
                <div className="mt-1.5 text-sm text-white/60">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Phone mockup */}
        <div className="relative flex justify-center">
          <div className="relative w-full max-w-[300px] rounded-[42px] bg-black p-3 shadow-[0_60px_120px_-30px_rgba(0,0,0,0.6)]">
            <div className="relative aspect-[300/600] w-full overflow-hidden rounded-[32px] bg-[#0E1311]">
              <div className="absolute left-1/2 top-2 z-30 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />

              {/* UNE VRAIE VIDÉO DU FIL DÉCOUVRIR (demande du client,
                  2026-12-29) : l'annonce « Prêt à porter » de la boutique de sa
                  sœur, qu'il gère. 11 s, sans le son, 540 px, 1,4 Mo, filigrane
                  CapCut flouté. Muette = lecture automatique permise partout ;
                  le poster s'affiche tant que la vidéo charge (connexions
                  lentes) et reste seul si le visiteur a demandé moins
                  d'animations. */}
              <video
                className="absolute inset-0 h-full w-full object-cover"
                src="/videos/decouvrir.mp4"
                poster="/videos/decouvrir-poster.jpg"
                autoPlay={!reduceMotion}
                muted
                loop
                playsInline
                preload={reduceMotion ? 'none' : 'metadata'}
                aria-label="Vidéo d'une annonce dans le fil Découvrir de Linky"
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
                  Prêt-à-porter
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-xl font-bold">170 000</span>
                  <span className="text-xs font-semibold text-white/70">GNF</span>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
