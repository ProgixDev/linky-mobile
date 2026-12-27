import { z } from 'zod';

import { apiPost } from '@/shared/lib/api';

import { isValidGnPhone, normalizeGnPhone } from './money';

import { WalletWireSchema, type Wallet } from '../model/schema';

/**
 * The signed-in courier's wallet: balance, recent movements, withdrawals. The
 * request carries no identity — the function reads the JWT and only ever touches
 * the 'livreur' wallet (delivery earnings), never the courier's Linky wallets.
 */
export async function fetchWallet(): Promise<Wallet> {
  const data = await apiPost<unknown>({ path: '/livreur-wallet' });
  const parsed = WalletWireSchema.safeParse(data);
  if (!parsed.success) throw new Error('Unexpected wallet response');
  return parsed.data;
}

const MePhoneSchema = z.object({
  user: z.object({ phone: z.string().nullish() }).passthrough(),
});

/**
 * Le numéro guinéen VÉRIFIÉ du livreur (celui de sa connexion), en chiffres
 * locaux « 6XXXXXXXX », ou null. Sert à pré-remplir le retrait (client
 * 2026-12-27 : « le numéro […] permettra d'utiliser celui-ci pour les
 * retraits »). Ne lève jamais : sans numéro, le champ reste simplement vide.
 */
export async function fetchOwnGnPhone(): Promise<string | null> {
  try {
    const parsed = MePhoneSchema.safeParse(await apiPost<unknown>({ path: '/get-me' }));
    const e164 = parsed.success ? parsed.data.user.phone : null;
    if (!e164 || !e164.startsWith('+224')) return null;
    const local = normalizeGnPhone(e164);
    return isValidGnPhone(local) ? local : null;
  } catch {
    return null;
  }
}

/**
 * Ask for a withdrawal. The server holds the money at once (status 'approved')
 * and refuses anything above the balance. Errors surface as ApiError with a
 * French message (INSUFFICIENT_FUNDS, DESTINATION_REQUIRED…).
 */
export async function requestWithdrawal(amountMinor: number, destination: string): Promise<void> {
  await apiPost<unknown>({
    path: '/livreur-wallet-withdraw',
    body: { amount_minor: amountMinor, destination },
  });
}

/**
 * Cancel a withdrawal while the money has not left. Shared with the Linky app:
 * the database lock refuses once a payout is reserved or in flight.
 */
export async function cancelWithdrawal(requestId: string): Promise<void> {
  await apiPost<unknown>({ path: '/wallet-withdraw-cancel', body: { request_id: requestId } });
}
