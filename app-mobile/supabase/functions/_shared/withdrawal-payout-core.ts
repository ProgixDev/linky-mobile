// Verser UNE demande de retrait par Lengopay — le cœur partagé par la console
// (withdrawal-payout, bouton « Verser ») et le versement AUTOMATIQUE à la
// demande (wallet-withdraw-request, client 2026-12-23 : « on avait dit qu'on
// automatise la demande de retrait »).
//
// ┌─ L'ORDRE DES GESTES, ET POURQUOI IL NE PEUT PAS CHANGER ────────────────┐
// L'API de versement de Lengopay n'a AUCUNE clé d'idempotence : un appel parti
// deux fois PAIE deux fois. Donc :
//
//   1. RÉSERVER d'abord, sous verrou  (claim_withdrawal_for_payout)
//   2. seulement ensuite, appeler Lengopay
//   3. rattacher leur pay_id          (attach_withdrawal_payout)
//
// Si l'appel échoue AVANT d'avoir un pay_id, on relâche la réservation pour
// que la demande reste re-essayable. S'il échoue APRÈS, on ne relâche PAS :
// Lengopay a peut-être payé malgré notre erreur, et le rattrapage s'en charge.
// └─────────────────────────────────────────────────────────────────────────┘
//
// Ce module NE marque PAS la demande payée : c'est le rappel, vérifié auprès de
// Lengopay, qui le fait (process_withdrawal). Il ne lève jamais : il rend un
// résultat, que chaque appelant traduit à sa façon.
import type { SupabaseClient } from '@shared/db.ts';
import { requestPayout, getAccountBalance } from '@shared/lengopay.ts';
import { parseWithdrawalDestination, expliquerRefus } from '@shared/withdrawal-destination.ts';

interface WithdrawalRow {
  id: string;
  user_id: string;
  currency: string;
  amount_minor: number | string;
  status: string;
  destination: string | null;
}

export type PayoutCode =
  | 'REQUEST_NOT_FOUND'
  | 'REQUEST_NOT_PAYABLE'
  | 'PAYOUT_ALREADY_CLAIMED'
  | 'DESTINATION_UNUSABLE'
  | 'INSUFFICIENT_FLOAT'
  | 'PAYOUT_FAILED'
  | 'ATTACH_FAILED'
  | 'INTERNAL_ERROR';

export type PayoutResult =
  | { ok: true; payId: string; status: string }
  | { ok: false; code: PayoutCode; message: string };

export async function payWithdrawal(sb: SupabaseClient, requestId: string, tag: string): Promise<PayoutResult> {
  // ── 1. RÉSERVER. Rien ne part avant que cette ligne soit verrouillée. ──
  const { data: claimed, error: claimErr } = await sb.rpc('claim_withdrawal_for_payout', {
    p_request_id: requestId,
  });
  if (claimErr) {
    const m = (claimErr as { message?: string } | null)?.message ?? '';
    console.error(`[${tag}] claim error:`, claimErr);
    if (m.includes('request_not_found'))      return { ok: false, code: 'REQUEST_NOT_FOUND', message: 'Demande de retrait introuvable.' };
    if (m.includes('request_not_payable'))    return { ok: false, code: 'REQUEST_NOT_PAYABLE', message: 'Cette demande n’attend pas de virement.' };
    if (m.includes('payout_already_claimed')) return { ok: false, code: 'PAYOUT_ALREADY_CLAIMED', message: 'Un versement est déjà parti pour cette demande.' };
    return { ok: false, code: 'INTERNAL_ERROR', message: 'Erreur réservation du versement' };
  }
  const row = (Array.isArray(claimed) ? claimed[0] : claimed) as WithdrawalRow | undefined;
  if (!row) return { ok: false, code: 'INTERNAL_ERROR', message: 'Erreur réservation du versement' };

  const montant = Number(row.amount_minor);

  // À partir d'ici, TOUT échec avant l'appel doit relâcher la réservation —
  // sinon la demande reste bloquée pour toujours, invisible dans la file.
  const relacher = async (motif: string) => {
    const { error } = await sb.rpc('release_withdrawal_payout_claim', {
      p_request_id: requestId,
      p_error: motif,
    });
    if (error) console.error(`[${tag}] release failed:`, error);
  };

  // ── 2. VERS OÙ ? Si on ne sait pas, on ne devine pas. ──────────────────
  const cible = parseWithdrawalDestination(row.destination);
  if (!cible.ok) {
    const motif = expliquerRefus(cible.reason);
    await relacher(motif);
    return { ok: false, code: 'DESTINATION_UNUSABLE', message: `Versement automatique impossible : ${motif}` };
  }

  // ── 3. LA CAISSE « PAY OUT » COUVRE-T-ELLE ? ───────────────────────────
  // ⚠ `payoutGnf` (Pay Out, la caisse qui paie) et non `amountGnf` (Pay In).
  // Un solde illisible n'est PAS un motif de blocage : on journalise et on
  // continue.
  try {
    const solde = await getAccountBalance();
    if (solde.available && solde.payoutGnf != null && solde.payoutGnf < montant) {
      await relacher(`Caisse Pay Out insuffisante : ${solde.payoutGnf} < ${montant}`);
      return {
        ok: false,
        code: 'INSUFFICIENT_FLOAT',
        message: 'La caisse de versement Lengopay ne couvre pas ce montant. Alimente-la puis réessaie.',
      };
    }
  } catch (e) {
    console.error(`[${tag}] solde illisible, on continue:`, e);
  }

  // ── 4. VERSER ──────────────────────────────────────────────────────────
  const base = Deno.env.get('SUPABASE_URL') ?? '';
  const callback = base ? `${base}/functions/v1/lengopay-payout-callback` : undefined;

  let payId: string;
  let statut: string;
  try {
    const rep = await requestPayout({
      amount_minor: montant,
      currency: row.currency,
      account: cible.target.account,
      type_account: cible.target.type_account,
      callback_url: callback,
    });
    payId = rep.pay_id;
    statut = rep.status;
  } catch (e) {
    // Échec AVANT d'avoir un pay_id : rien n'est parti, on relâche.
    const motif = (e as Error)?.message ?? 'appel Lengopay échoué';
    console.error(`[${tag}] requestPayout failed:`, e);
    await relacher(motif.slice(0, 400));
    return { ok: false, code: 'PAYOUT_FAILED', message: 'Lengopay a refusé le versement. La demande reste à traiter.' };
  }

  // ── 5. RATTACHER leur identifiant ──────────────────────────────────────
  // ⚠ À partir d'ici on ne relâche PLUS : le versement est parti.
  const { error: attachErr } = await sb.rpc('attach_withdrawal_payout', {
    p_request_id: requestId,
    p_pay_id: payId,
    p_status: statut,
  });
  if (attachErr) {
    console.error(`[${tag}] ATTACH FAILED — versement parti, pay_id non enregistre:`,
      { request_id: requestId, pay_id: payId, error: attachErr });
    return {
      ok: false,
      code: 'ATTACH_FAILED',
      message: 'Le versement est parti mais n’a pas pu être enregistré. Vérifie dans Lengopay avant toute nouvelle tentative.',
    };
  }

  return { ok: true, payId, status: statut };
}
