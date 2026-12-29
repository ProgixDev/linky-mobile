import type { Metadata, Viewport } from 'next';
import { Onest, Unbounded } from 'next/font/google';
import './globals.css';

// Polices (2026-12-30, 2e passe) : Unbounded pour les titres — large, ronde,
// très reconnaissable — et Onest pour le texte. Plus de serif italique : les
// mots mis en valeur sont soulignés d'une vague dorée (.font-accent).
const body = Onest({
  variable: '--font-body',
  subsets: ['latin'],
  display: 'swap',
});

const display = Unbounded({
  variable: '--font-display',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Linky — Le marché et l\'immobilier en Guinée',
    template: '%s · Linky',
  },
  description:
    'Linky est l\'application qui réunit le marché en ligne et l\'immobilier en Guinée. Paiement sécurisé via Mobile Money, escrow, vendeurs vérifiés, et un fil Découvrir en vidéo, comme sur les réseaux sociaux.',
  applicationName: 'Linky',
  keywords: [
    'marketplace Guinée',
    'immobilier Conakry',
    'Orange Money paiement',
    'application Linky',
    'acheter vendre Guinée',
  ],
  openGraph: {
    title: 'Linky — Le marché et l\'immobilier en Guinée',
    description:
      'Achète, vends et trouve un logement en Guinée en toute sécurité. Paiement Mobile Money, escrow, vendeurs vérifiés.',
    type: 'website',
    locale: 'fr_FR',
    siteName: 'Linky',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Linky',
    description: 'Le marché et l\'immobilier en Guinée.',
  },
  icons: {
    icon: '/images/icon.png',
    apple: '/images/icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0e6e55',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${body.variable} ${display.variable}`}>
      <body className="min-h-screen bg-[#F7F3EC] text-[#0E1311] font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
