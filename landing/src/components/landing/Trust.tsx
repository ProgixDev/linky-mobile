import Image from 'next/image';
import { Lock, ShieldCheck, BadgeCheck, Scale } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Eyebrow, Reveal, Tilt } from './motion-kit';

interface Pillar {
  Icon: LucideIcon;
  title: string;
  body: string;
}

const PILLARS: Pillar[] = [
  {
    Icon: Lock,
    title: 'Paiement en escrow',
    body: 'L\'argent est gardé en séquestre tant que tu n\'as pas validé la réception.',
  },
  {
    Icon: BadgeCheck,
    title: 'Vérification d\'identité',
    body: 'Vendeurs et agents peuvent vérifier leur pièce d\'identité pour obtenir le badge « Vérifié ».',
  },
  {
    Icon: Scale,
    title: 'Litiges arbitrés',
    body: 'Un litige s\'ouvre depuis la commande, et un humain l\'examine — en français.',
  },
  {
    Icon: ShieldCheck,
    title: 'Données chiffrées',
    body: 'Données chiffrées en transit et au repos, hébergées chez un hébergeur cloud européen.',
  },
];

// Le « S » de Stripe (simple-icons, CC0), dans le violet officiel.
function StripeMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#fff" aria-hidden>
      <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" />
    </svg>
  );
}

// LES MOYENS DE PAIEMENT, tels que l'app les propose (demande du client,
// 2026-12-29 : « mettre les logos, rajouter les autres méthodes »). Les PNG
// sont ceux de l'app (app-mobile/assets/images/pay-*.png), copiés tels quels ;
// celui de Lengopay est leur icône officielle.
type Method = { name: string; logo?: string; mark?: React.ReactNode };

const RAILS: { provider: string; where: string; providerLogo: React.ReactNode; methods: Method[] }[] = [
  {
    provider: 'Lengopay',
    where: 'En Guinée',
    providerLogo: (
      <Image src="/images/pay/pay-lengopay.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl" />
    ),
    methods: [
      { name: 'Orange Money', logo: '/images/pay/pay-orange-money.png' },
      { name: 'MTN Mobile Money', logo: '/images/pay/pay-mtn-momo.png' },
      { name: 'Kulu', logo: '/images/pay/pay-kulu.png' },
      { name: 'Soutra Money', logo: '/images/pay/pay-soutra-money.png' },
      { name: 'PayCard', logo: '/images/pay/pay-paycard.png' },
      { name: 'Carte bancaire', logo: '/images/pay/pay-card.png' },
    ],
  },
  {
    provider: 'Stripe',
    where: 'Depuis l\u2019étranger',
    providerLogo: (
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#635BFF]">
        <StripeMark />
      </span>
    ),
    methods: [
      { name: 'Carte bancaire', logo: '/images/pay/pay-card.png' },
      {
        name: 'Link',
        mark: (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#00D66F] text-[11px] font-extrabold tracking-tight text-[#011E0F]">
            link
          </span>
        ),
      },
    ],
  },
];

function MethodChip({ m }: { m: Method }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-[#E5DED1] bg-[#F7F3EC]/50 py-2 pl-2 pr-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#0e6e55]/30 hover:bg-white hover:shadow-md">
      {m.logo ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-black/5">
          <Image src={m.logo} alt="" width={32} height={32} className="h-8 w-8 object-cover" />
        </span>
      ) : (
        m.mark
      )}
      <span className="text-sm font-bold text-[#0E1311]">{m.name}</span>
    </div>
  );
}

export function Trust() {
  return (
    <section className="relative overflow-hidden bg-white py-24 md:py-32">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-[#E8F2EE] blur-[100px]" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <Reveal className="mx-auto max-w-3xl text-center">
          <Eyebrow>Confiance</Eyebrow>
          <h2 className="font-display mt-5 text-[clamp(1.65rem,7vw,2.1rem)] font-bold leading-[1.02] tracking-[-0.02em] md:text-[42px] lg:text-[48px]">
            Pourquoi tu peux nous{' '}
            <span className="font-accent text-[#0e6e55]">confier ton argent.</span>
          </h2>
        </Reveal>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p, i) => (
            <Reveal key={p.title} delay={i * 0.08}>
              <Tilt className="rounded-[28px]" max={10} glareColor="rgba(95,227,180,0.18)">
                <div className="group relative h-full overflow-hidden rounded-[28px] border border-[#E5DED1] bg-[#F7F3EC]/60 p-7 transition-colors hover:border-[#0e6e55]/30 hover:bg-white">
                  <span className="font-num absolute right-6 top-5 text-4xl text-[#0E1311]/[0.07]">0{i + 1}</span>
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0e6e55] text-white shadow-[0_14px_28px_-12px_rgba(14,110,85,0.8)] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110">
                    <p.Icon size={24} strokeWidth={1.75} />
                  </div>
                  <h3 className="font-display mt-6 text-xl font-semibold tracking-tight">{p.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#5e6864]">{p.body}</p>
                </div>
              </Tilt>
            </Reveal>
          ))}
        </div>

        {/* Partners */}
        <div className="mt-20">
          <Reveal>
            <p className="text-center text-[11px] font-bold uppercase tracking-[0.16em] text-[#8c9590]">
              Partenaires de paiement
            </p>
          </Reveal>
          <div className="mx-auto mt-6 grid max-w-5xl gap-4 lg:grid-cols-[1.6fr_1fr]">
            {RAILS.map((r) => (
              <div key={r.provider} className="rounded-[28px] border border-[#E5DED1] bg-white p-5 shadow-[0_20px_50px_-35px_rgba(14,19,17,0.35)] sm:p-7">
                <div className="flex items-center gap-3">
                  {r.providerLogo}
                  <div>
                    <div className="font-display text-base font-semibold tracking-tight text-[#0E1311]">
                      {r.provider}
                    </div>
                    <div className="text-xs font-semibold text-muted">{r.where}</div>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  {r.methods.map((m) => (
                    <MethodChip key={m.name} m={m} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
