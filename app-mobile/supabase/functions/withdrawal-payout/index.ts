// Verser un retrait par Lengopay, au lieu de le virer a la main.
//
// ┌─ L'ORDRE DES GESTES, ET POURQUOI IL NE PEUT PAS CHANGER ────────────────┐
// L'API de versement de Lengopay n'a AUCUNE cle d'idempotence : un appel parti
// deux fois PAIE deux fois. Donc :
//
//   1. RESERVER d'abord, sous verrou  (claim_withdrawal_for_payout)
//   2. seulement ensuite, appeler Lengopay
//   3. rattacher leur pay_id          (attach_withdrawal_payout)
//
// Reserver APRES l'appel laisserait une fenetre ou deux executions
// simultanees partiraient toutes les deux. La reservation est la premiere
// chose qui se fait, et elle est verrouillee en base.
//
// Si l'appel echoue AVANT d'avoir un pay_id, on relache la reservation pour
// que la demande reste re-essayable. S'il echoue APRES, on ne relache PAS :
// Lengopay a peut-etre paye malgre notre erreur, et le rattrapage s'en
// chargera (listPayoutTransactions).
// └─────────────────────────────────────────────────────────────────────────┘
//
// Cette fonction NE marque PAS la demande payee. C'est le rappel, verifie
// aupres de Lengopay, qui le fera — en passant par `process_withdrawal`,
// exactement comme la console le fait deja.
//
// Body     : { request_id: string }
// Reponse  : { ok: true, pay_id, status }
//
// Erreurs :
//   FORBIDDEN_ADMIN        403  pas admin
//   REQUEST_NOT_FOUND      404  demande inconnue
//   REQUEST_NOT_PAYABLE    409  la demande n'attend pas de virement
//   PAYOUT_ALREADY_CLAIMED 409  un versement est deja parti pour elle
//   DESTINATION_UNUSABLE   422  on ne sait pas vers OU verser (voir le motif)
//   INSUFFICIENT_FLOAT     409  la caisse Pay Out ne couvre pas le montant
//   PAYOUT_FAILED          502  Lengopay a refuse l'appel
import { makePost } from '@shared/wrap.ts';
import { throwApi } from '@shared/errors.ts';
import { requireUser } from '@shared/auth.ts';
import { assertAdmin } from '@shared/admin.ts';
import { payWithdrawal, type PayoutCode } from '@shared/withdrawal-payout-core.ts';

interface Body { request_id: string }

const UUID_RE = /^[0-9a-f-]{36}$/i;

function valid(b: unknown): b is Body {
  if (typeof b !== 'object' || b === null) return false;
  const x = b as Record<string, unknown>;
  return typeof x.request_id === 'string' && UUID_RE.test(x.request_id);
}

// Le cœur (réserver → appeler → rattacher) vit dans _shared/withdrawal-payout-core.ts
// depuis le 2026-12-23 : le versement automatique à la demande l'emprunte aussi.
const HTTP: Record<PayoutCode, number> = {
  REQUEST_NOT_FOUND: 404,
  REQUEST_NOT_PAYABLE: 409,
  PAYOUT_ALREADY_CLAIMED: 409,
  DESTINATION_UNUSABLE: 422,
  INSUFFICIENT_FLOAT: 409,
  PAYOUT_FAILED: 502,
  ATTACH_FAILED: 500,
  INTERNAL_ERROR: 500,
};

Deno.serve(makePost<Body>('/v1/admin/withdrawals/payout', valid, async ({ sb, body, req }) => {
  const adminId = await requireUser(req);
  await assertAdmin(sb, adminId);

  const r = await payWithdrawal(sb, body.request_id, 'withdrawal-payout');
  if (!r.ok) {
    throwApi(r.code === 'ATTACH_FAILED' ? 'INTERNAL_ERROR' : r.code, HTTP[r.code], r.message);
  }
  return { body: { ok: true, pay_id: r.payId, status: r.status } };
}));
