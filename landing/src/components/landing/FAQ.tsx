'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Plus } from 'lucide-react';
import { Eyebrow, Reveal } from './motion-kit';

const FAQS: { q: string; a: string }[] = [
  {
    q: 'Comment fonctionne le paiement sécurisé ?',
    a: 'Quand tu achètes, ton paiement est gardé en escrow par Linky. Le vendeur n\'est crédité qu\'après ta confirmation de réception. Tu confirmes la réception depuis la commande, ou tu ouvres un litige.',
  },
  {
    q: 'Quels moyens de paiement sont acceptés ?',
    a: 'En Guinée : Orange Money, MTN Mobile Money, Kulu, Soutra Money, PayCard et la carte bancaire locale, via notre partenaire Lengopay. Depuis l\'étranger : carte bancaire internationale ou Link, via Stripe, plus Orange Money et MTN si tu pilotes un compte guinéen à distance. Dans les deux cas, tu peux aussi payer avec le solde de ton wallet Linky.',
  },
  {
    q: 'Combien coûtent les frais ?',
    a: 'Linky prélève une commission transparente sur chaque transaction réussie. Aucun frais caché — le montant t\'est toujours indiqué avant validation.',
  },
  {
    q: 'Que se passe-t-il en cas de problème avec un vendeur ?',
    a: 'Tu ouvres un litige directement dans la commande. Un membre de l\'équipe Linky l\'examine et propose une résolution : remboursement, retour ou contrepartie.',
  },
  {
    q: 'L\'app est-elle disponible pour la diaspora ?',
    a: 'Oui. Tu peux télécharger Linky depuis n\'importe quel pays et payer par carte bancaire, ou avec un compte Orange Money / MTN guinéen que tu pilotes à distance. La livraison se fait en Guinée.',
  },
  {
    q: 'Comment devenir vendeur vérifié ?',
    a: 'Inscris-toi, choisis le rôle Vendeur ou Agent immobilier, puis lance la vérification d\'identité : photo de ta pièce d\'identité et selfie. Une fois vérifiée, le badge « Vérifié » apparaît sur ta boutique.',
  },
  {
    q: 'Linky est gratuit ?',
    a: 'L\'app et la création d\'annonces sont gratuites. Tu paies uniquement quand tu achètes ou quand tu réussis une vente. Les boosts d\'annonces sont en option, à partir de 5 000 GNF.',
  },
];

export function FAQ() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-20 bg-[#F7F3EC] py-24 md:py-32">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:px-10">
        <Reveal className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Questions fréquentes</Eyebrow>
          <h2 className="font-display mt-5 text-[clamp(1.7rem,7.2vw,2.2rem)] font-bold leading-[1] tracking-[-0.02em] md:text-[44px] lg:text-[50px]">
            On répond <span className="font-accent text-[#0e6e55]">aux essentiels.</span>
          </h2>
          <p className="mt-8 max-w-sm text-[15px] leading-relaxed text-[#5e6864]">
            Une autre question ? Écris-nous à{' '}
            <a href="mailto:contact@linkygroup.com" className="font-semibold text-[#0e6e55] underline decoration-[#0e6e55]/30 underline-offset-4 hover:decoration-[#0e6e55]">
              contact@linkygroup.com
            </a>
            .
          </p>
        </Reveal>

        <div className="space-y-3">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <Reveal key={f.q} delay={i * 0.04}>
                <div
                  className={`overflow-hidden rounded-3xl border transition-all duration-300 ${
                    isOpen
                      ? 'border-[#0e6e55]/25 bg-white shadow-[0_24px_50px_-30px_rgba(14,110,85,0.45)]'
                      : 'border-[#E5DED1] bg-white/60 hover:bg-white'
                  }`}
                >
                  <button
                    onClick={() => setOpen(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    aria-controls={`faq-${i}`}
                    className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left sm:px-7"
                  >
                    <span className="text-[16px] font-semibold leading-snug tracking-[-0.01em] text-[#0E1311] md:text-[17px]">{f.q}</span>
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-300 ${
                        isOpen ? 'rotate-45 bg-[#0e6e55] text-white' : 'bg-[#F7F3EC] text-[#0E1311]'
                      }`}
                    >
                      <Plus size={17} strokeWidth={2.25} />
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={`faq-${i}`}
                        initial={reduce ? false : { height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={reduce ? undefined : { height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <div className="px-5 pb-6 text-[15px] leading-relaxed text-[#5e6864] sm:px-7">{f.a}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
