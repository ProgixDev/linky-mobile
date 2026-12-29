'use client';

import Image from 'next/image';
import { motion } from 'motion/react';
import { Plane, CreditCard, Send, Home as HomeIcon } from 'lucide-react';
import { Eyebrow, Reveal, Tilt } from './motion-kit';
import type { LucideIcon } from 'lucide-react';

interface Use {
  Icon: LucideIcon;
  title: string;
  body: string;
}

const USES: Use[] = [
  {
    Icon: CreditCard,
    // Le prix reste en GNF ; une carte en euros ou en dollars paie quand même,
    // c'est la banque de l'acheteur qui convertit (Stripe encaisse en GNF,
    // cf. supabase/functions/_shared/stripe.ts).
    title: 'Paye en GNF, en € ou en $',
    body: 'Avec ta carte bancaire en euros ou en dollars (ta banque fait la conversion), ou le compte Orange Money / MTN guinéen que tu pilotes à distance.',
  },
  {
    Icon: Send,
    title: 'Envoie un cadeau à ta famille',
    body: 'Achète sur place, livré au quartier. Plus besoin de demander à quelqu\'un de passer.',
  },
  {
    Icon: HomeIcon,
    title: 'Prépare ton séjour',
    body: 'Trouve ton logement à Conakry avant d\'arriver, à la journée ou au mois, et réserve-le depuis l\'étranger.',
  },
];

export function Diaspora() {
  return (
    <section
      id="diaspora"
      className="relative scroll-mt-20 overflow-hidden bg-[#F7F3EC] py-24 md:py-32"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16">
          {/* Visuel : le salon avec vue sur Conakry, dans une carte 3D,
              et un avion qui trace son arc jusqu'à Conakry. */}
          <Reveal>
            <Tilt className="rounded-[36px]" max={7} glareColor="rgba(255,236,200,0.25)">
              <div className="relative aspect-[2/3] overflow-hidden rounded-[36px] min-[440px]:aspect-[4/5] bg-[#0A5240] text-white shadow-[0_50px_100px_-40px_rgba(6,57,41,0.7)] sm:aspect-square">
                <Image
                  src="/images/diaspora.webp"
                  alt="Un appartement lumineux avec vue sur Conakry"
                  fill
                  sizes="(min-width: 1024px) 600px, 100vw"
                  className="object-cover object-[78%_50%]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#06120d]/95 via-[#06120d]/35 to-[#06120d]/10" />

                {/* Arc de vol */}
                <svg aria-hidden viewBox="0 0 400 200" className="absolute inset-x-[6%] top-[7%] w-[88%]" fill="none">
                  <path id="flight" d="M20 170 C 110 10, 290 10, 380 150" stroke="rgba(255,255,255,0.55)" strokeWidth="2" className="dash-flow" />
                  <circle cx="20" cy="170" r="6" fill="#e8a53d" />
                  <circle cx="380" cy="150" r="7" fill="#5fe3b4" />
                  <circle cx="380" cy="150" r="14" stroke="#5fe3b4" strokeOpacity="0.5" strokeWidth="2">
                    <animate attributeName="r" values="8;20;8" dur="2.4s" repeatCount="indefinite" />
                    <animate attributeName="stroke-opacity" values="0.7;0;0.7" dur="2.4s" repeatCount="indefinite" />
                  </circle>
                  <g>
                    <path d="M-9 -3 L9 0 L-9 3 L-5 0 Z" fill="#fff" />
                    <animateMotion dur="5s" repeatCount="indefinite" rotate="auto">
                      <mpath href="#flight" />
                    </animateMotion>
                  </g>
                </svg>
                <div className="absolute left-[5%] top-[31%] rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur sm:top-[42%]">
                  Où que tu sois
                </div>
                <div className="absolute right-[5%] top-[27%] rounded-full bg-[#5fe3b4] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#06120d] sm:top-[37%]">
                  Conakry
                </div>

                <div className="absolute inset-x-0 bottom-0 z-10 p-7 sm:p-9">
                  <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm">
                    <Plane size={14} />
                    <span className="text-xs font-bold uppercase tracking-wider">Pour la diaspora</span>
                  </div>
                  <h3 className="font-display mt-4 text-[clamp(2.25rem,9vw,2.75rem)] font-extrabold leading-[0.95] tracking-[-0.03em] sm:text-6xl">
                    Reste connecté <span className="font-accent font-normal text-[#e8a53d]">au pays.</span>
                  </h3>
                  {/* Ces trois tuiles annonçaient « +15k diaspora utilisateurs »,
                      « 12 pays supportés » et « support 24/7 » : aucun utilisateur,
                      aucun pays, aucune permanence n'existe. */}
                  <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/15 pt-5">
                    {[
                      { num: '€ $', label: 'Paie depuis l’étranger' },
                      { num: '⇄', label: 'Livré au quartier' },
                      { num: '✉', label: 'Support par email' },
                    ].map((st) => (
                      <div key={st.label}>
                        <div className="font-display text-xl font-bold">{st.num}</div>
                        <div className="mt-1 text-[10px] font-semibold uppercase leading-tight tracking-wider text-white/65">
                          {st.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Tilt>
          </Reveal>

          {/* Right: features */}
          <div>
            <Eyebrow>Diaspora</Eyebrow>
            <h2 className="font-display mt-5 text-[clamp(2.1rem,8.5vw,2.6rem)] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-[54px]">
              Peu importe où tu te trouves,{' '}
              <span className="font-accent text-[#0e6e55]">comme si tu étais en Guinée.</span>
            </h2>

            <div className="mt-8 space-y-1">
              {USES.map((u, i) => (
                <motion.div
                  key={u.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-50px' }}
                  transition={{ duration: 0.5, delay: i * 0.1 }}
                  className="group flex gap-5 rounded-3xl p-3 transition-colors hover:bg-white"
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2EE] transition-all duration-300 group-hover:-rotate-6 group-hover:scale-110 group-hover:bg-[#0e6e55]">
                    <u.Icon size={24} className="text-[#0e6e55] transition-colors group-hover:text-white" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold tracking-tight">
                      {u.title}
                    </h3>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
                      {u.body}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
