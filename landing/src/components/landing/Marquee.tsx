import { KnotGlyph } from './motion-kit';

/**
 * Deux bandeaux croisés qui défilent en sens inverse : ce qu'on trouve sur
 * Linky (articles d'un côté, immobilier de l'autre). Pur CSS, aucun script.
 */
const ITEMS_A = ['Mode', 'Électronique', 'Maison', 'Beauté', 'Auto', 'Boutiques vérifiées', 'Articles à donner'];
const ITEMS_B = ['Appartements', 'Maisons', 'Terrains', 'Location au mois', 'Location à la journée', 'Agences immobilières'];

function Track({ items, reverse = false, dark = false }: { items: string[]; reverse?: boolean; dark?: boolean }) {
  const list = [...items, ...items];
  return (
    <div className="marquee flex overflow-hidden" aria-hidden>
      <div
        className="marquee-track flex shrink-0 items-center"
        style={{
          animationDirection: reverse ? 'reverse' : 'normal',
          ['--marquee-duration' as string]: `${items.length * 5}s`,
        }}
      >
        {list.map((t, i) => (
          <span key={i} className="flex shrink-0 items-center">
            <span
              className={`font-display whitespace-nowrap px-6 text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl ${
                dark ? 'text-[#F7F3EC]' : 'text-[#0E1311]'
              } ${i % 2 === 1 ? (dark ? 'text-outline-light' : 'text-outline-dark') : ''}`}
            >
              {t}
            </span>
            <KnotGlyph className="h-5 w-9 shrink-0" />
          </span>
        ))}
      </div>
    </div>
  );
}

export function Marquee() {
  return (
    <section aria-label="Ce qu'on trouve sur Linky" className="relative z-10 overflow-hidden py-10 lg:-my-6 lg:py-14">
      <p className="sr-only">
        Sur Linky : {ITEMS_A.join(', ')}. Et en immobilier : {ITEMS_B.join(', ')}.
      </p>
      <div className="relative z-10 -rotate-[2deg] scale-[1.04] bg-[#0A5240] py-4 shadow-[0_30px_60px_-30px_rgba(6,57,41,0.7)]">
        <Track items={ITEMS_A} dark />
      </div>
      <div className="relative mt-5 rotate-[1.2deg] scale-[1.04] border-y border-[#E5DED1] bg-[#FCF1DC] py-4">
        <Track items={ITEMS_B} reverse />
      </div>
    </section>
  );
}
