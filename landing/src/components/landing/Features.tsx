import Image from 'next/image';
import { ShieldCheck, Wallet, Compass, ScanFace, Heart, MessageCircle, Bookmark, Shirt, Smartphone, Sofa } from 'lucide-react';
import { Eyebrow, Reveal, Tilt } from './motion-kit';

/**
 * Bento « Pourquoi Linky » — cinq tuiles, textes validés par le client.
 * Refonte 2026-12-30 : tuiles en relief (s'inclinent vers la souris), visuels
 * animés, apparition échelonnée au défilement.
 */
const PAY = [
  { n: 'Orange Money', f: 'orange-money' },
  { n: 'MTN', f: 'mtn-momo' },
  { n: 'Kulu', f: 'kulu' },
  { n: 'Soutra Money', f: 'soutra-money' },
  { n: 'PayCard', f: 'paycard' },
  { n: 'Carte bancaire', f: 'card' },
];

export function Features() {
  return (
    <section id="comment" className="relative scroll-mt-20 bg-[#F7F3EC] py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="grid items-end gap-8 md:grid-cols-[1.4fr_1fr]">
          <Reveal>
            <Eyebrow>Pourquoi Linky</Eyebrow>
            <h2 className="font-display mt-5 text-[clamp(1.7rem,7.2vw,2.2rem)] font-bold leading-[1] tracking-[-0.02em] text-[#0E1311] md:text-[44px] lg:text-[50px]">
              Un seul outil.{' '}
              <span className="font-accent text-[#0e6e55]">Cinq raisons d&apos;y rester.</span>
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="max-w-md text-[16px] leading-relaxed text-[#5e6864] md:ml-auto md:text-right">
              Chaque module ci-dessous répond à un problème concret du commerce
              en Guinée : la confiance entre inconnus, le paiement, la distance.
            </p>
          </Reveal>
        </div>

        <div className="mt-14 grid gap-5 lg:grid-cols-12 lg:grid-rows-[auto_auto_auto]">
          {/* 01 · Marketplace */}
          <Reveal className="lg:col-span-7 lg:row-span-2">
            <Tilt className="rounded-[32px]" max={5} glareColor="rgba(232,165,61,0.18)">
              <article className="relative flex h-full min-h-[520px] flex-col overflow-hidden rounded-[32px] bg-white p-7 ring-1 ring-[#E5DED1] sm:p-9 lg:p-11">
                <div className="relative z-10">
                  <Num n="01" label="Marketplace" />
                  <h3 className="font-display mt-4 max-w-md text-[22px] font-semibold leading-[1.15] tracking-tight md:text-[30px]">
                    Mode, électronique, maison, auto — vendeurs locaux et
                    boutiques vérifiées.
                  </h3>
                  <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-medium text-[#5e6864]">
                    <span>Annonces dans toute la Guinée</span>
                    <span className="h-1 w-1 rounded-full bg-[#D4CCBA]" />
                    <span>Aucun frais de mise en ligne</span>
                  </div>
                </div>

                {/* Téléphone en perspective, qui se redresse au survol */}
                <div className="perspective relative mt-8 flex flex-1 items-end justify-center">
                  <div aria-hidden className="absolute inset-x-0 bottom-0 top-10 rounded-[28px] bg-gradient-to-br from-[#E8F2EE] via-[#F7F3EC] to-[#FCF1DC]" />
                  <div aria-hidden className="dot-grid absolute inset-x-0 bottom-0 top-10 rounded-[28px] opacity-70" />
                  <div className="relative -mb-24 transition-transform duration-700 ease-out [transform:rotateX(14deg)_rotateY(-16deg)_rotateZ(3deg)] group-hover/tilt:[transform:rotateX(4deg)_rotateY(-4deg)_rotateZ(0deg)]">
                    <div className="rounded-[34px] bg-[#0E1311] p-2.5 shadow-[30px_40px_80px_-30px_rgba(14,19,17,0.55)]">
                      <div className="relative h-[340px] w-[220px] overflow-hidden rounded-[26px] bg-white sm:h-[380px] sm:w-[240px]">
                        <Image
                          src="/images/products/galaxy-book.webp"
                          alt="Un ordinateur Galaxy Book 5 en vente sur Linky"
                          fill
                          className="object-cover object-center"
                          sizes="240px"
                        />
                      </div>
                    </div>
                  </div>
                  {/* étiquettes qui flottent autour */}
                  <span className="float-y absolute left-[6%] top-[38%] rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#0E1311] shadow-lg ring-1 ring-black/5" style={{ ['--float-delay' as string]: '-1s' }}>
                    <Shirt size={13} className="mr-1 inline -mt-0.5" />Mode
                  </span>
                  <span className="float-y absolute right-[5%] top-[28%] rounded-full bg-[#0e6e55] px-3 py-1.5 text-xs font-bold text-white shadow-lg" style={{ ['--float-delay' as string]: '-3s' }}>
                    <Smartphone size={13} className="mr-1 inline -mt-0.5" />Électronique
                  </span>
                  <span className="float-y absolute bottom-[18%] right-[10%] rounded-full bg-[#e8a53d] px-3 py-1.5 text-xs font-bold text-[#0E1311] shadow-lg" style={{ ['--float-delay' as string]: '-5s' }}>
                    <Sofa size={13} className="mr-1 inline -mt-0.5" />Maison
                  </span>
                </div>
              </article>
            </Tilt>
          </Reveal>

          {/* 02 · Confiance (KYC) */}
          <Reveal className="lg:col-span-5" delay={0.08}>
            <Tilt className="rounded-[32px]" glareColor="rgba(232,165,61,0.16)">
              <article className="relative h-full overflow-hidden rounded-[32px] bg-[#0E1311] p-7 text-white sm:p-9">
                <div aria-hidden className="dot-grid-light absolute inset-0 opacity-60" />
                <div className="relative flex items-start justify-between gap-6">
                  <div>
                    <Num n="02" label="Confiance" dark />
                    <h3 className="font-display mt-4 text-[20px] font-semibold leading-[1.2] tracking-tight md:text-[24px]">
                      KYC en trois minutes.
                    </h3>
                    <p className="mt-4 max-w-[300px] text-sm leading-relaxed text-white/65">
                      Pièce d&apos;identité et selfie, vérifiés par notre prestataire.
                      Tes acheteurs voient alors le badge « Vérifié » sur ta boutique.
                    </p>
                  </div>
                  {/* cadre de scan animé */}
                  <div aria-hidden className="relative hidden h-24 w-24 shrink-0 sm:block">
                    <div className="absolute inset-0 rounded-2xl bg-white/[0.04]" />
                    {['left-0 top-0 border-l-2 border-t-2 rounded-tl-xl', 'right-0 top-0 border-r-2 border-t-2 rounded-tr-xl', 'left-0 bottom-0 border-l-2 border-b-2 rounded-bl-xl', 'right-0 bottom-0 border-r-2 border-b-2 rounded-br-xl'].map((c) => (
                      <span key={c} className={`absolute h-5 w-5 border-[#e8a53d] ${c}`} />
                    ))}
                    <ScanFace size={44} strokeWidth={1.3} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/80" />
                    <span className="scan-line absolute inset-x-2 h-0.5 rounded-full bg-[#5fe3b4] shadow-[0_0_14px_2px_rgba(95,227,180,0.7)]" />
                  </div>
                </div>
              </article>
            </Tilt>
          </Reveal>

          {/* 03 · Wallet */}
          <Reveal className="lg:col-span-5" delay={0.16}>
            <Tilt className="rounded-[32px]">
              <article className="relative h-full overflow-hidden rounded-[32px] bg-gradient-to-br from-[#118866] via-[#0A5240] to-[#063929] p-7 text-white sm:p-9">
                <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#e8a53d]/35 blur-3xl" />
                <div className="relative">
                  <div className="flex items-center justify-between">
                    <Num n="03" label="Wallet" dark />
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
                      <Wallet size={17} />
                    </span>
                  </div>
                  <h3 className="font-display mt-4 text-[20px] font-semibold leading-[1.2] tracking-tight md:text-[24px]">
                    Paye et retire, sans quitter l&apos;app.
                  </h3>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {PAY.map((p) => (
                      <span
                        key={p.n}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/12 py-1 pl-1 pr-2.5 text-[11px] font-bold ring-1 ring-white/15 backdrop-blur-sm"
                      >
                        <span className="relative h-5 w-5 overflow-hidden rounded-full bg-white">
                          <Image src={`/images/pay/pay-${p.f}.png`} alt="" fill sizes="20px" className="object-cover" />
                        </span>
                        {p.n}
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            </Tilt>
          </Reveal>

          {/* 04 · Découvrir */}
          <Reveal className="lg:col-span-7" delay={0.08}>
            <Tilt className="rounded-[32px]" max={6}>
              <article className="relative h-full overflow-hidden rounded-[32px] bg-white p-7 ring-1 ring-[#E5DED1] sm:p-9">
                <div className="grid items-center gap-8 sm:grid-cols-[1fr_150px]">
                  <div>
                    <Num n="04" label="Découvrir" />
                    <h3 className="font-display mt-4 text-[20px] font-semibold leading-[1.2] tracking-tight md:text-[24px]">
                      Découvre les annonces comme sur tes réseaux sociaux.
                    </h3>
                    <p className="mt-3 max-w-md text-[15px] leading-relaxed text-[#5e6864]">
                      Des vidéos d&apos;articles et de logements à faire défiler.
                      Aime, sauvegarde, contacte.
                    </p>
                    <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#0e6e55]">
                      <Compass size={13} strokeWidth={2.25} />
                      Articles et logements dans le même fil
                    </div>
                  </div>
                  <div className="perspective hidden sm:block">
                    <div className="relative mx-auto h-[220px] w-[140px] overflow-hidden rounded-[22px] bg-[#0E1311] shadow-[20px_30px_50px_-25px_rgba(14,19,17,0.6)] transition-transform duration-700 [transform:rotateY(-18deg)_rotateZ(4deg)] group-hover/tilt:[transform:rotateY(0deg)_rotateZ(0deg)]">
                      <Image
                        src="/videos/decouvrir-galaxy-book-poster.jpg"
                        alt="Le fil Découvrir : une annonce d'ordinateur"
                        fill
                        className="object-cover"
                        sizes="140px"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
                      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 flex-col items-center gap-2">
                        {[Heart, MessageCircle, Bookmark].map((I, i) => (
                          <span key={i} className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm">
                            <I size={13} fill={i === 0 ? '#fff' : 'none'} />
                          </span>
                        ))}
                      </div>
                      {/* cœurs qui montent */}
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          aria-hidden
                          className="rise absolute bottom-6 right-3 text-sm text-[#ff5a6a]"
                          style={{ ['--rise-delay' as string]: `${i * 1.05}s`, ['--drift' as string]: `${(i - 1) * 14}px` }}
                        >
                          ♥
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            </Tilt>
          </Reveal>

          {/* 05 · Escrow */}
          <Reveal className="lg:col-span-5" delay={0.16}>
            <Tilt className="rounded-[32px]">
              <article className="relative h-full overflow-hidden rounded-[32px] bg-[#E8F2EE] p-7 ring-1 ring-[#0e6e55]/10 sm:p-9">
                <Num n="05" label="Escrow" />
                <h3 className="font-display mt-4 text-[20px] font-semibold leading-[1.2] tracking-tight text-[#0A5240] md:text-[24px]">
                  Le vendeur n&apos;est payé qu&apos;après ta confirmation.
                </h3>
                <div className="mt-6 flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0e6e55] text-white shadow-[0_10px_24px_-10px_rgba(14,110,85,0.8)]">
                    <ShieldCheck size={22} strokeWidth={1.75} />
                  </span>
                  <p className="text-[14px] leading-relaxed text-[#0A5240]/85">
                    Argent gardé en séquestre jusqu&apos;à ta confirmation. En cas
                    de problème, tu ouvres un litige depuis la commande et{' '}
                    <strong className="font-bold">un humain l&apos;examine.</strong>
                  </p>
                </div>
              </article>
            </Tilt>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Num({ n, label, dark = false }: { n: string; label: string; dark?: boolean }) {
  return (
    <div className={`flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] ${dark ? 'text-[#e8a53d]' : 'text-[#0e6e55]'}`}>
      <span className={`font-num text-[12px] normal-case tracking-normal ${dark ? 'text-white/60' : 'text-[#0E1311]/45'}`}>{n}</span>
      <span className={`h-px w-6 ${dark ? 'bg-white/25' : 'bg-[#0e6e55]/30'}`} />
      {label}
    </div>
  );
}
