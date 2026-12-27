import { LINKY_LOGO_PDF_DATA_URI } from './linkyLogoPdf';
import { requireOptionalNativeModule } from 'expo-modules-core';

/**
 * Produire un PDF a partir d'un HTML et ouvrir le partage du systeme.
 *
 * Extrait de contractPdf.ts le 2026-12-23 pour servir aussi la facture d'une
 * commande. Les regles d'origine valent pour tous les documents :
 *
 * AUCUN IMPORT STATIQUE DE MODULE NATIF. expo-print leve DES SON IMPORT sur un
 * binaire qui ne le contient pas (incident du 2026-09-09 : ecran gris sur
 * /bookings/[id] apres une OTA). On interroge donc le registre des modules
 * natifs une seule fois, au chargement, et on ne `require` le paquet qu'au
 * premier besoin, dans un try/catch. Le rendu ne lit qu'un booleen.
 */
type PrintLike = { printToFileAsync: (o: { html: string }) => Promise<{ uri: string }> };
type SharingLike = {
  isAvailableAsync: () => Promise<boolean>;
  shareAsync: (uri: string, opts?: Record<string, unknown>) => Promise<void>;
};

const NATIVE_PRESENT =
  !!requireOptionalNativeModule('ExpoPrint') && !!requireOptionalNativeModule('ExpoSharing');

// expo-file-system fait partie d'Expo lui-meme (lie dans tous les binaires) ;
// meme prudence que plus haut : registre d'abord, paquet ensuite.
const FS_PRESENT = !!requireOptionalNativeModule('FileSystem');

type FsFile = { uri: string; exists: boolean; delete: () => void; copy: (dest: FsFile) => void };
type FsLike = {
  File: new (...parts: unknown[]) => FsFile;
  Paths: { cache: unknown };
};

/**
 * Donne au PDF un NOM lisible avant le partage (client 2026-12-27 : le fichier
 * arrivait dans WhatsApp sous « 5fdf27d1-3b72-….pdf », il voulait le numero de
 * commande). expo-print n'a pas d'option de nom : on copie le fichier dans le
 * cache sous le bon nom. Au moindre souci, on partage l'original — un nom
 * illisible vaut mieux qu'un document qui ne part pas.
 */
function withFileName(uri: string, fileName: string | undefined): string {
  if (!fileName || !FS_PRESENT) return uri;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('expo-file-system') as FsLike;
    const safe = fileName.replace(/[^A-Za-z0-9._ -]/g, '-');
    const dest = new fs.File(fs.Paths.cache, safe.endsWith('.pdf') ? safe : `${safe}.pdf`);
    if (dest.exists) dest.delete();
    new fs.File(uri).copy(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}

let nativeCache: { print: PrintLike; sharing: SharingLike } | null | undefined;

function loadNative(): { print: PrintLike; sharing: SharingLike } | null {
  if (nativeCache !== undefined) return nativeCache;
  // LE REGISTRE D'ABORD, LE PAQUET ENSUITE : sur un ancien binaire, le paquet
  // n'est jamais evalue.
  if (!NATIVE_PRESENT) {
    nativeCache = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const print = require('expo-print') as PrintLike;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharing = require('expo-sharing') as SharingLike;
    nativeCache =
      typeof print?.printToFileAsync === 'function' && typeof sharing?.shareAsync === 'function'
        ? { print, sharing }
        : null;
  } catch {
    nativeCache = null;
  }
  return nativeCache;
}

/** Ce telephone sait-il produire un PDF ? Lecture d'une constante, sure au rendu. */
export function pdfAvailable(): boolean {
  return NATIVE_PRESENT;
}

/**
 * Rend un message d'erreur a afficher, ou null si tout s'est bien passe. Ne
 * leve jamais : un document qu'on n'arrive pas a exporter ne doit pas casser
 * l'ecran qui le propose.
 */
export async function shareHtmlAsPdf(
  html: string,
  opts: { dialogTitle: string; failMessage: string; fileName?: string },
): Promise<string | null> {
  const native = loadNative();
  if (!native) return 'Mets à jour l’application pour télécharger ce document.';
  try {
    const { uri } = await native.print.printToFileAsync({ html });
    // Certaines configurations n'ont aucune cible de partage (emulateur nu).
    if (!(await native.sharing.isAvailableAsync())) {
      return 'Le partage n’est pas disponible sur cet appareil.';
    }
    await native.sharing.shareAsync(withFileName(uri, opts.fileName), {
      mimeType: 'application/pdf',
      dialogTitle: opts.dialogTitle,
      UTI: 'com.adobe.pdf',
    });
    return null;
  } catch {
    return opts.failMessage;
  }
}

export function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * L'en-tête commun des PDF Linky : le logo à gauche, le titre et sa ligne de
 * référence à côté. `title` et `sub` sont échappés ici.
 */
export const PDF_HEADER_CSS = `
  .lk-head { display: flex; align-items: center; gap: 5mm; margin-bottom: 7mm; }
  .lk-head img { height: 13mm; width: auto; }
  .lk-head h1 { margin: 0 0 1mm; }
  .lk-head .ref { margin: 0; }
`;

export function pdfHeaderHtml(title: string, sub: string): string {
  return `<header class="lk-head">
    <img src="${LINKY_LOGO_PDF_DATA_URI}" alt="Linky">
    <div><h1>${escHtml(title)}</h1><div class="ref">${escHtml(sub)}</div></div>
  </header>`;
}
