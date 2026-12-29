import Image from 'next/image';
import { Lock, ShieldCheck, BadgeCheck, Scale } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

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
    <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface py-2 pl-2 pr-4">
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
    <section className="bg-surface py-20 md:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center rounded-full border border-line bg-[#F7F3EC] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-muted">
            Confiance
          </div>
          <h2 className="font-display mt-5 text-3xl font-bold leading-[1.1] tracking-tight sm:text-4xl md:text-5xl">
            Pourquoi tu peux nous confier ton argent.
          </h2>
        </div>

        <div className="mt-16 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <div
              key={p.title}
              className="rounded-3xl border border-line bg-card p-7"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft">
                <p.Icon size={22} className="text-primary" strokeWidth={1.75} />
              </div>
              <h3 className="font-display mt-5 text-lg font-bold tracking-tight">
                {p.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted">
                {p.body}
              </p>
            </div>
          ))}
        </div>

        {/* Partners */}
        <div className="mt-20">
          <p className="text-center text-xs font-bold uppercase tracking-wider text-faint">
            Partenaires de paiement
          </p>
          <div className="mx-auto mt-6 grid max-w-5xl gap-4 lg:grid-cols-[1.6fr_1fr]">
            {RAILS.map((r) => (
              <div key={r.provider} className="rounded-3xl border border-line bg-card p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  {r.providerLogo}
                  <div>
                    <div className="font-display text-base font-bold tracking-tight text-[#0E1311]">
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
