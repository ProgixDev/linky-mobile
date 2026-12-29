import Image from 'next/image';
import QRCode from 'qrcode';
import { ArrowRight, Lock, BadgeCheck, Languages } from 'lucide-react';
import { AppStoreBadges } from './AppStoreBadges';
import { DEPOSE_PLAY_URL, SMART_DOWNLOAD_PATH } from '@/lib/download';
import { KnotGlyph } from './motion-kit';

// Le QR code mène à /telecharger, qui envoie l'iPhone sur l'App Store et
// Android sur Google Play : un visiteur sur ordinateur le scanne avec son
// téléphone et tombe directement sur le bon store. Généré ici, côté serveur
// (SVG dans le HTML) : zéro script de plus dans le navigateur.
const QR_TARGET = `https://linkygroup.com${SMART_DOWNLOAD_PATH}`;

export async function CTABand() {
  const qrSvg = await QRCode.toString(QR_TARGET, {
    type: 'svg',
    margin: 0,
    errorCorrectionLevel: 'H',
    color: { dark: '#0E1311', light: '#0000' },
  });

  return (
    <section id="download" className="scroll-mt-20 bg-[#F7F3EC] px-4 py-20 sm:px-6 md:py-28 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <div className="grain relative overflow-hidden rounded-[32px] bg-[#06120d] px-6 py-14 text-white sm:rounded-[44px] sm:px-10 sm:py-16 md:px-16 md:py-20">
          {/* halos + grille */}
          <div aria-hidden className="dot-grid-light pointer-events-none absolute inset-0 opacity-50" />
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-32 h-[480px] w-[480px] rounded-full bg-[#e8a53d]/30 blur-[110px]" />
          <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 h-[480px] w-[480px] rounded-full bg-[#0e6e55]/60 blur-[110px]" />

          {/* le nœud, en image, qui flotte en arrière-plan */}
          <div aria-hidden className="float-y pointer-events-none absolute -right-24 bottom-[-22%] hidden h-[560px] w-[600px] rotate-[-14deg] opacity-90 lg:block" style={{ ['--float-duration' as string]: '8s' }}>
            <Image src="/images/knot-3d.webp" alt="" fill sizes="600px" className="object-contain" />
          </div>

          <div className="relative z-10 grid items-center gap-12 md:grid-cols-[1.25fr_0.75fr] lg:grid-cols-[1.4fr_0.6fr]">
            <div className="text-center md:text-left">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#e8a53d] ring-1 ring-white/10">
                <KnotGlyph className="h-3 w-[22px]" />
                Gratuit sur iPhone et Android
              </div>
              <h2 className="font-display mt-6 text-[clamp(2.5rem,10vw,3rem)] font-extrabold leading-[0.98] tracking-[-0.035em] md:text-7xl">
                Télécharge Linky.{' '}
                <span className="font-accent font-normal text-[#e8a53d]">C&apos;est gratuit.</span>
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg text-white/75 md:mx-0">
                Sur iPhone et Android. Inscription en 1 minute, vérification
                en 3. En Guinée et pour la diaspora.
              </p>

              <div className="mt-9 flex justify-center md:justify-start">
                <AppStoreBadges variant="light" size="lg" align="center" idPrefix="cta" />
              </div>

              <a
                href={DEPOSE_PLAY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="group mt-6 inline-flex flex-wrap items-center justify-center gap-2 text-sm font-semibold text-white/80 hover:text-white"
              >
                <span className="whitespace-nowrap rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#5fe3b4]">
                  Livreur ?
                </span>
                <span className="underline decoration-white/25 underline-offset-4 group-hover:decoration-white">
                  Télécharge Dépose sur Google Play
                </span>
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </a>

              <ul className="mt-10 flex flex-wrap justify-center gap-x-6 gap-y-3 text-[13px] font-medium text-white/60 md:justify-start">
                <li className="inline-flex items-center gap-1.5"><Lock size={14} className="text-[#5fe3b4]" /> Paiement escrow sécurisé</li>
                <li className="inline-flex items-center gap-1.5"><BadgeCheck size={14} className="text-[#5fe3b4]" /> Badge « Vérifié » pour les vendeurs</li>
                <li className="inline-flex items-center gap-1.5"><Languages size={14} className="text-[#5fe3b4]" /> 100 % français</li>
              </ul>
            </div>

            {/* QR code : utile seulement sur ordinateur */}
            <div className="hidden justify-center md:flex">
              <div className="perspective float-y" style={{ ['--float-duration' as string]: '7s' }}>
                <div className="relative rounded-[28px] bg-[#F7F3EC] p-5 text-[#0E1311] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)] transition-transform duration-500 [transform:rotateY(-12deg)_rotateX(6deg)] hover:[transform:rotateY(0deg)_rotateX(0deg)]">
                  <div className="relative h-44 w-44 lg:h-48 lg:w-48">
                    <div className="h-full w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                    <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-xl bg-[#F7F3EC] ring-4 ring-[#F7F3EC]">
                      <Image src="/images/icon.png" alt="" width={44} height={44} className="h-11 w-11 rounded-lg" />
                    </span>
                  </div>
                  <p className="mt-4 max-w-44 text-center text-[13px] font-semibold leading-snug lg:max-w-48">
                    Scanne avec ton téléphone
                    <span className="block text-[12px] font-medium text-[#5e6864]">
                      il t&apos;ouvre le bon store
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
