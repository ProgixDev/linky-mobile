import { Nav } from '@/components/landing/Nav';
import { Hero } from '@/components/landing/Hero';
import { Marquee } from '@/components/landing/Marquee';
import { Features } from '@/components/landing/Features';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { Discover } from '@/components/landing/Discover';
import { EscrowFlow } from '@/components/landing/EscrowFlow';
import { Diaspora } from '@/components/landing/Diaspora';
import { Trust } from '@/components/landing/Trust';
import { FAQ } from '@/components/landing/FAQ';
import { CTABand } from '@/components/landing/CTABand';
import { Footer } from '@/components/landing/Footer';

// Refonte 2026-12-30. Plus de lecture de la « dernière version APK » : la
// landing ne propose plus que les stores officiels (demande du client).
export default function Page() {
  return (
    <main>
      <Nav />
      <Hero />
      <Marquee />
      <Features />
      <HowItWorks />
      <Discover />
      <EscrowFlow />
      <Diaspora />
      <Trust />
      {/* Section « Avis utilisateurs » retiree le 2026-09-07. Elle citait trois
          clients nommes, notes 5 etoiles, avec des affirmations chiffrees
          (« mes ventes ont triplé », « trouvé mon appartement en 3 jours »)
          sur une application qui n'a jamais eu un seul utilisateur ni encaisse
          un seul paiement. Elle reviendra quand de vrais clients auront de
          vrais avis a donner. */}
      <FAQ />
      <CTABand />
      <Footer />
    </main>
  );
}
