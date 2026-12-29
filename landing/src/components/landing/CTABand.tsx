import { AppStoreBadges } from './AppStoreBadges';
import { StoreButton } from './StoreButton';
import { DEPOSE_PLAY_URL, SMART_DOWNLOAD_PATH, type AndroidRelease } from '@/lib/download';
import { AppVersionNote } from './AppVersionNote';

export function CTABand({ release = null }: { release?: AndroidRelease | null }) {
  return (
    <section
      id="download"
      className="scroll-mt-20 px-5 py-20 sm:px-6 md:py-24 lg:px-10"
    >
      <div className="mx-auto max-w-7xl">
        <div className="grain relative overflow-hidden rounded-[28px] bg-gradient-to-br from-primary via-primary-deep to-[#063929] px-6 py-14 text-white sm:rounded-[36px] sm:px-8 sm:py-16 md:px-16 md:py-24">
          {/* Saffron bleed */}
          <div className="pointer-events-none absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full bg-accent/30 blur-3xl" />
          <div className="pointer-events-none absolute -left-32 -bottom-32 h-[420px] w-[420px] rounded-full bg-[#5FE3B4]/20 blur-3xl" />

          <div className="relative z-10 mx-auto max-w-3xl text-center">
            <h2 className="font-display text-[clamp(2rem,8vw,2.5rem)] font-bold leading-[1.05] tracking-tight md:text-6xl">
              Télécharge Linky.{' '}
              <span className="text-accent">C&apos;est gratuit.</span>
            </h2>
            <p className="mx-auto mt-6 max-w-xl text-lg text-white/80">
              Sur iPhone et Android. Inscription en 1 minute, vérification
              en 3. En Guinée et pour la diaspora.
            </p>

            <div className="mt-10 flex flex-col items-center gap-6">
              <div className="flex flex-col flex-wrap justify-center gap-3 sm:flex-row sm:items-center">
                <StoreButton
                  href={SMART_DOWNLOAD_PATH}
                  icon="download"
                  kicker="Télécharger · Gratuit"
                  title="Linky"
                  ariaLabel="Télécharger Linky : App Store sur iPhone, Google Play sur Android"
                  variant="onDark"
                />
                <StoreButton
                  href={DEPOSE_PLAY_URL}
                  external
                  icon="play"
                  kicker="App livreur"
                  title="Dépose"
                  chip="Android"
                  ariaLabel="Télécharger Dépose, l'app livreur, sur Google Play"
                  variant="onDarkGhost"
                />
              </div>
              <div className="flex flex-col items-center gap-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-white/60">
                  Linky est disponible sur
                </span>
                <AppStoreBadges />
              </div>
              <AppVersionNote release={release} tone="light" />
            </div>

            <div className="mx-auto mt-10 flex max-w-md flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-white/60">
              <span>🔒 Paiement escrow sécurisé</span>
              <span>·</span>
              <span>Badge « Vérifié » pour les vendeurs</span>
              <span>·</span>
              <span>100 % français</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
