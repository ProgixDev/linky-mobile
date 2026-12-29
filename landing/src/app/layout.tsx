import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Instrument_Sans, Instrument_Serif } from 'next/font/google';
import './globals.css';

// Refonte 2026-12-30 : une grotesque à caractère pour les titres, une sans
// sobre pour le texte, et une serif italique pour les mots mis en valeur.
const body = Instrument_Sans({
  variable: '--font-body',
  subsets: ['latin'],
  display: 'swap',
});

const display = Bricolage_Grotesque({
  variable: '--font-display',
  subsets: ['latin'],
  display: 'swap',
});

const serif = Instrument_Serif({
  variable: '--font-serif',
  subsets: ['latin'],
  weight: '400',
  style: ['italic'],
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
    <html lang="fr" className={`${body.variable} ${display.variable} ${serif.variable}`}>
      <body className="min-h-screen bg-[#F7F3EC] text-[#0E1311] font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
