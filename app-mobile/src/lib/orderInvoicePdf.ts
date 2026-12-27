import { formatGNF } from './format';
import { escHtml as esc, pdfAvailable, pdfHeaderHtml, PDF_HEADER_CSS, shareHtmlAsPdf } from './pdfShare';
import type { Order, PaymentMethod } from '../data/types';

/**
 * La facture d'une commande, en PDF (client 2026-12-23 : « télécharger la
 * facture de la commande, comme dans la partie Immo »).
 *
 * Même principe que le contrat de location (contractPdf.ts) : tout vient de la
 * commande déjà chargée par l'écran — montants SERVEUR, instantané des
 * articles figé à la commande — donc aucune requête, et un HTML autonome
 * (polices système, aucune image distante) qui se rend même sans réseau.
 *
 * Seulement pour une commande PAYÉE : avant le paiement il n'y a rien à
 * facturer, et après un remboursement le document mentirait.
 */

const INVOICEABLE: Order['status'][] = ['paid', 'preparing', 'delivered', 'released'];

export function orderInvoiceAvailable(o: Order): boolean {
  return INVOICEABLE.includes(o.status) && pdfAvailable();
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  'orange-money': 'Orange Money',
  'mtn-money': 'MTN Mobile Money',
  card: 'Carte bancaire',
  wallet: 'Portefeuille Linky',
  cod: 'Paiement à la livraison',
  kulu: 'Kulu',
  soutramoney: 'Soutra Money',
  'lengopay-card': 'Carte bancaire',
  paycard: 'PayCard',
};

const STATUS_LABEL: Partial<Record<Order['status'], string>> = {
  paid: 'Payée — fonds en séquestre',
  preparing: 'Payée — en préparation',
  delivered: 'Payée — livrée',
  released: 'Payée — réception confirmée',
};

function row(k: string, v: string, cls = ''): string {
  return `<tr${cls ? ` class="${cls}"` : ''}><td class="k">${esc(k)}</td><td class="v">${esc(v)}</td></tr>`;
}

function dateFr(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(d);
}

export function orderInvoiceHtml(
  o: Order,
  parties: { shopName?: string; buyerName?: string },
): string {
  // La date de PAIEMENT, pas celle de la commande : c'est elle que la facture
  // atteste. Repli sur la création pour une commande sans l'évènement.
  const paidAt = o.events.find((e) => e.label === 'Paiement reçu en séquestre')?.at ?? o.createdAt;

  const items = o.items && o.items.length > 0
    ? o.items
    : [{
        productId: o.productId,
        title: o.productSnapshot.title,
        photo: o.productSnapshot.photo,
        quantity: o.quantity,
        unitPriceGnf: o.productSnapshot.priceGnf,
        amountGnf: o.productSnapshot.priceGnf * o.quantity,
        variantLabel: undefined as string | undefined,
      }];

  const lines = items
    .map((it) => {
      const name = it.variantLabel ? `${it.title} (${it.variantLabel})` : it.title;
      return `<tr>
        <td>${esc(name)}</td>
        <td class="c">${it.quantity}</td>
        <td class="r">${esc(formatGNF(it.unitPriceGnf))}</td>
        <td class="r">${esc(formatGNF(it.amountGnf))}</td>
      </tr>`;
    })
    .join('');

  const delivery = o.deliveryFeeGnf ?? 0;

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<style>
  @page { margin: 18mm 16mm; }
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; color: #1E2825; font-size: 11pt; line-height: 1.45; }
  h1 { font-size: 17pt; margin: 0 0 2mm; color: #0A5240; letter-spacing: -0.3px; }
  .ref { font-size: 9pt; color: #6B7480; margin-bottom: 7mm; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 6mm; }
  td, th { padding: 2.2mm 0; border-bottom: 1px solid #E4E8EC; vertical-align: top; }
  th { text-align: left; font-size: 9pt; color: #6B7480; font-weight: 600; }
  td.k { color: #6B7480; font-size: 10pt; width: 45%; }
  td.v { text-align: right; font-weight: 600; }
  .c { text-align: center; width: 12%; }
  .r { text-align: right; width: 22%; }
  th.c, th.r { text-align: inherit; }
  th.c { text-align: center; } th.r { text-align: right; }
  tr.total td { border-bottom: none; border-top: 2px solid #0A5240; padding-top: 3mm; font-size: 12.5pt; }
  ${PDF_HEADER_CSS}
  footer { margin-top: 9mm; border-top: 1px solid #E4E8EC; padding-top: 3mm; text-align: center; font-size: 8.5pt; color: #6B7480; }
</style></head><body>
  ${pdfHeaderHtml(`Commande Nº ${o.reference}`, `Facture · ${dateFr(paidAt)}`)}

  <table>
    ${row('Vendeur', parties.shopName || '—')}
    ${row('Acheteur', parties.buyerName || '—')}
    ${row('Réception', o.deliveryMode === 'pickup' ? 'Retrait sur place' : 'Livraison à domicile')}
    ${row('Moyen de paiement', METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod)}
    ${row('Statut', STATUS_LABEL[o.status] ?? o.status)}
  </table>

  <table>
    <tr><th>Article</th><th class="c">Qté</th><th class="r">Prix unitaire</th><th class="r">Montant</th></tr>
    ${lines}
  </table>

  <table>
    ${row('Sous-total articles', formatGNF(o.amountGnf))}
    ${row('Frais de service Linky', formatGNF(o.feesGnf))}
    ${delivery > 0 ? row('Livraison', formatGNF(delivery)) : ''}
    <tr class="total"><td class="k">Total payé</td><td class="v">${esc(formatGNF(o.totalGnf))}</td></tr>
  </table>

  <footer>
    Document généré par Linky — Marketplace &amp; Immobilier de Guinée.<br>
    ${o.paymentMethod === 'cod'
      ? 'Paiement en espèces à la remise de la commande.'
      : 'Le paiement est conservé en séquestre par Linky et versé au vendeur à la remise de la commande.'}
  </footer>
</body></html>`;
}

export async function shareOrderInvoicePdf(
  o: Order,
  parties: { shopName?: string; buyerName?: string },
): Promise<string | null> {
  return shareHtmlAsPdf(orderInvoiceHtml(o, parties), {
    dialogTitle: 'Facture Linky',
    failMessage: 'Impossible de générer la facture.',
    fileName: `Commande-${o.reference}.pdf`,
  });
}
