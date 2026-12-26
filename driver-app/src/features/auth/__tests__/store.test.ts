import { setOnSessionLost } from '@/shared/lib/api';
import { session } from '@/shared/lib/session';

import { requestOtp, verifyOtp, refreshSession, signInWithPassword } from '../lib/auth-api';
import { useAuthStore } from '../model/store';

jest.mock('@/shared/lib/session', () => ({
  session: {
    set: jest.fn(),
    clear: jest.fn(),
    getRefreshToken: jest.fn(),
    getAccessToken: jest.fn(),
  },
}));

// Le rappel « session perdue » que le magasin enregistre auprès du client API
// (lu dans les appels du double AVANT que beforeEach ne les efface).
jest.mock('@/shared/lib/api', () => ({
  ...jest.requireActual('@/shared/lib/api'),
  setOnSessionLost: jest.fn(),
}));

jest.mock('../lib/auth-api', () => ({
  requestOtp: jest.fn(),
  verifyOtp: jest.fn(),
  refreshSession: jest.fn(),
  signInWithPassword: jest.fn(),
}));

const mockSession = session as jest.Mocked<typeof session>;
const sessionLost = (setOnSessionLost as jest.Mock).mock.calls[0]?.[0] as (() => void) | undefined;
const mockRequestOtp = requestOtp as jest.Mock;
const mockVerifyOtp = verifyOtp as jest.Mock;
const mockRefreshSession = refreshSession as jest.Mock;
const mockSignInWithPassword = signInWithPassword as jest.Mock;

const bundle = {
  access_token: 'a.b.c',
  refresh_token: 'sess.secret',
  user: { id: 'u1', display_name: 'Driver', roles: ['livreur'] },
  was_created: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.set.mockResolvedValue(undefined);
  mockSession.clear.mockResolvedValue(undefined);
  useAuthStore.setState({
    status: 'loading',
    user: null,
    error: null,
    otpId: null,
    pendingPhone: null,
    devCode: null,
  });
});

describe('requestCode (step 1)', () => {
  it('rejects an invalid phone client-side without hitting the network', async () => {
    const result = await useAuthStore.getState().requestCode('12345');

    expect(result.ok).toBe(false);
    expect(mockRequestOtp).not.toHaveBeenCalled();
    expect(useAuthStore.getState().otpId).toBeNull();
  });

  it('stores the otp_id + dev_code and the pending phone on success', async () => {
    mockRequestOtp.mockResolvedValue({ ok: true, otpId: 'otp-1', devCode: '123456' });

    const result = await useAuthStore.getState().requestCode('  622 55 12 88 ');

    expect(result).toEqual({ ok: true });
    expect(mockRequestOtp).toHaveBeenCalledWith({ phone: '+224622551288' });
    const s = useAuthStore.getState();
    expect(s.otpId).toBe('otp-1');
    expect(s.pendingPhone).toBe('+224622551288');
    expect(s.devCode).toBe('123456');
    expect(s.error).toBeNull();
  });

  it('surfaces a rate-limit message and stays on the phone step', async () => {
    mockRequestOtp.mockResolvedValue({
      ok: false,
      kind: 'rate_limited',
      message: 'Trop de demandes.',
    });

    const result = await useAuthStore.getState().requestCode('622551288');

    expect(result).toEqual({ ok: false, error: 'Trop de demandes.' });
    expect(useAuthStore.getState().otpId).toBeNull();
    expect(useAuthStore.getState().error).toBe('Trop de demandes.');
  });
});

describe('verifyCode (step 2)', () => {
  beforeEach(() => {
    useAuthStore.setState({ otpId: 'otp-1', pendingPhone: '+224622551288' });
  });

  it('verifies a valid code: persists tokens, caches the user, becomes authenticated', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: true, bundle });

    const result = await useAuthStore.getState().verifyCode('123456');

    expect(result).toEqual({ ok: true });
    expect(mockVerifyOtp).toHaveBeenCalledWith({ otpId: 'otp-1', code: '123456' });
    expect(mockSession.set).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: 'a.b.c', refresh_token: 'sess.secret' }),
    );
    const s = useAuthStore.getState();
    expect(s.status).toBe('authenticated');
    expect(s.user?.id).toBe('u1');
    expect(s.otpId).toBeNull(); // transient OTP state cleared
  });

  it('rejects a malformed code client-side', async () => {
    const result = await useAuthStore.getState().verifyCode('12'); // not 6 digits

    expect(result.ok).toBe(false);
    expect(mockVerifyOtp).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).not.toBe('authenticated');
  });

  it('surfaces an invalid-code error and does NOT store a session', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: false, kind: 'invalid', message: 'Code incorrect' });

    const result = await useAuthStore.getState().verifyCode('000000');

    expect(result).toEqual({ ok: false, error: 'Code incorrect' });
    expect(mockSession.set).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).not.toBe('authenticated');
  });

  it('surfaces an expired-code error', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: false, kind: 'expired', message: 'Code expiré' });

    expect(await useAuthStore.getState().verifyCode('000000')).toEqual({
      ok: false,
      error: 'Code expiré',
    });
  });

  it('surfaces an offline error (money/auth stays online)', async () => {
    mockVerifyOtp.mockResolvedValue({
      ok: false,
      kind: 'offline',
      message: 'Connexion impossible.',
    });

    expect(await useAuthStore.getState().verifyCode('000000')).toEqual({
      ok: false,
      error: 'Connexion impossible.',
    });
    expect(useAuthStore.getState().status).not.toBe('authenticated');
  });

  it('refuses to verify with no otp_id (must request a code first)', async () => {
    useAuthStore.setState({ otpId: null });

    const result = await useAuthStore.getState().verifyCode('123456');

    expect(result.ok).toBe(false);
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });
});

describe('resendCode', () => {
  it('re-requests an OTP for the pending phone', async () => {
    useAuthStore.setState({ otpId: 'old', pendingPhone: '+224622551288' });
    mockRequestOtp.mockResolvedValue({ ok: true, otpId: 'otp-2' });

    const result = await useAuthStore.getState().resendCode();

    expect(result).toEqual({ ok: true });
    expect(mockRequestOtp).toHaveBeenCalledWith({ phone: '+224622551288' });
    expect(useAuthStore.getState().otpId).toBe('otp-2');
  });
});

describe('session lifecycle', () => {
  // Régression 2026-12-26 (client : OTP à chaque ouverture) : le démarrage ne
  // touche plus au réseau ni au jeton — le client API rafraîchit au premier 401.
  it('init with a stored refresh token is authenticated without any network call', async () => {
    mockSession.getRefreshToken.mockResolvedValue('sess.secret');

    await useAuthStore.getState().init();

    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockSession.set).not.toHaveBeenCalled();
    expect(mockSession.clear).not.toHaveBeenCalled();
  });

  it('init with no refresh token lands unauthenticated', async () => {
    mockSession.getRefreshToken.mockResolvedValue(null);

    await useAuthStore.getState().init();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it('a session declared lost by the server returns to the sign-in screen', async () => {
    useAuthStore.setState({ status: 'authenticated', user: bundle.user });
    expect(sessionLost).toBeInstanceOf(Function);

    sessionLost?.();

    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('signOut clears secure-storage tokens and becomes unauthenticated', async () => {
    useAuthStore.setState({ status: 'authenticated', user: bundle.user });

    await useAuthStore.getState().signOut();

    expect(mockSession.clear).toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe('signInWithPassword — le chemin SANS telephone', () => {
  // Ce chemin existe pour qu'un relecteur Google puisse entrer : il ne peut pas
  // recevoir un SMS sur un numero guineen, et le champ numero ne le laisserait
  // meme pas saisir le sien.

  it('refuse une adresse invalide sans appeler le reseau', async () => {
    const result = await useAuthStore.getState().signInWithPassword('pas-un-email', 'secret');

    expect(result.ok).toBe(false);
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).not.toBe('authenticated');
  });

  it('refuse un mot de passe vide sans appeler le reseau', async () => {
    const result = await useAuthStore.getState().signInWithPassword('a@b.com', '');

    expect(result.ok).toBe(false);
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('persiste la session exactement comme le code OTP', async () => {
    mockSignInWithPassword.mockResolvedValue({ ok: true, bundle });

    const result = await useAuthStore.getState().signInWithPassword('  A@B.com  ', 'secret');

    expect(result.ok).toBe(true);
    // L'adresse est normalisee (trim) avant de partir.
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'A@B.com',
      password: 'secret',
    });
    expect(mockSession.set).toHaveBeenCalledWith(bundle);
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().user).toEqual(bundle.user);
  });

  it('remonte un identifiant refuse sans ouvrir de session', async () => {
    mockSignInWithPassword.mockResolvedValue({
      ok: false,
      kind: 'invalid',
      message: 'E-mail ou mot de passe incorrect.',
    });

    const result = await useAuthStore.getState().signInWithPassword('a@b.com', 'faux');

    expect(result.ok).toBe(false);
    expect(mockSession.set).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).not.toBe('authenticated');
    expect(useAuthStore.getState().error).toBe('E-mail ou mot de passe incorrect.');
  });
});
