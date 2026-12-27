import { fireEvent, render, screen, waitFor } from '@/shared/testing/render';

import { fetchOwnGnPhone } from '../lib/wallet-api';
import { useWalletStore } from '../model/store';
import { WithdrawScreen } from '../ui/withdraw-screen';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('../lib/wallet-api', () => ({
  fetchOwnGnPhone: jest.fn(),
  requestWithdrawal: jest.fn(),
}));
const mockOwn = fetchOwnGnPhone as jest.Mock;

beforeEach(() => {
  mockOwn.mockReset();
  useWalletStore.setState({
    wallet: { balance_minor: 20000, entries: [], withdrawals: [] },
    load: jest.fn(),
  } as never);
});

// Client 2026-12-27 : le numéro de connexion sert au retrait.
describe('<WithdrawScreen /> — numéro pré-rempli', () => {
  it('pre-fills the login number and picks its operator (MTN)', async () => {
    mockOwn.mockResolvedValue('661234567');
    render(<WithdrawScreen />);

    await waitFor(() =>
      expect(screen.getByTestId('withdraw-phone').props.value).toBe('661 23 45 67'),
    );
    expect(screen.getByTestId('withdraw-phone-prefilled')).toBeOnTheScreen();
    expect(screen.getByTestId('withdraw-operator-MTN').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('leaves the field empty when no number is known', async () => {
    mockOwn.mockResolvedValue(null);
    render(<WithdrawScreen />);
    await waitFor(() => expect(mockOwn).toHaveBeenCalled());
    expect(screen.getByTestId('withdraw-phone').props.value).toBe('');
    expect(screen.queryByTestId('withdraw-phone-prefilled')).toBeNull();
  });

  it('hides the hint once the courier types another number', async () => {
    mockOwn.mockResolvedValue('621234567');
    render(<WithdrawScreen />);
    await waitFor(() => expect(screen.getByTestId('withdraw-phone-prefilled')).toBeOnTheScreen());

    fireEvent.changeText(screen.getByTestId('withdraw-phone'), '622000000');

    expect(screen.queryByTestId('withdraw-phone-prefilled')).toBeNull();
  });
});
