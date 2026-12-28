import { Linking } from 'react-native';

import { act, fireEvent, render, screen, waitFor } from '@/shared/testing/render';

import {
  confirmHandoff,
  fetchDeliveries,
  getDelivery,
  markPickup,
  reportIssue,
} from '../lib/deliveries-api';
import type { Delivery, DeliveryDetail } from '../model/schema';
import { useDeliveriesStore } from '../model/store';
import { DeliveryDetailScreen } from '../ui/delivery-detail-screen';

jest.mock('../lib/deliveries-api', () => ({
  getDelivery: jest.fn(),
  confirmHandoff: jest.fn(),
  markPickup: jest.fn(),
  reportIssue: jest.fn(),
  // The detail screen reconciles the worklist with a background refresh on success.
  fetchDeliveries: jest.fn(),
}));

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));

// Controllable expo-camera mock. `mock`-prefixed so jest allows the factory to close
// over it; tests flip the permission and fire a scan through the captured
// onBarcodeScanned handler.
const mockCamera = {
  permission: { granted: true, canAskAgain: true } as {
    granted: boolean;
    canAskAgain: boolean;
    status?: string;
  } | null,
  requestPermission: jest.fn(),
  onBarcodeScanned: undefined as ((e: { data: string }) => void) | undefined,
};

// CameraView returns null (we only need to capture onBarcodeScanned). It must NOT
// require react-native here — that pulls NativeWind's _ReactNativeCSSInterop global,
// which the jest.mock hoist guard rejects. The scanner SCREEN (deliveries-scanner)
// still renders around it, so tests assert on that.
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockCamera.permission, mockCamera.requestPermission],
  CameraView: (props: { onBarcodeScanned?: (e: { data: string }) => void }) => {
    mockCamera.onBarcodeScanned = props.onBarcodeScanned;
    return null;
  },
}));

const mockGet = getDelivery as jest.Mock;
const mockConfirm = confirmHandoff as jest.Mock;
const mockPickup = markPickup as jest.Mock;
const mockReportIssue = reportIssue as jest.Mock;

const ORDER_UUID = '11111111-1111-4111-8111-111111111111';
const TOKEN_UUID = '22222222-2222-4222-8222-222222222222';
const OTHER_ORDER_UUID = '33333333-3333-4333-8333-333333333333';
const VALID_QR = `linky://order/${ORDER_UUID}/confirm?token=${TOKEN_UUID}`;
const OTHER_QR = `linky://order/${OTHER_ORDER_UUID}/confirm?token=${TOKEN_UUID}`;

const DETAIL: DeliveryDetail = {
  id: 'd1',
  orderId: ORDER_UUID,
  orderRef: 'LK-2026-00042',
  amountGnf: 150000,
  cashToCollectGnf: null,
  itemTitle: 'Blue mug',
  itemPhoto: '',
  addressCity: 'Conakry',
  addressDistrict: 'Kaloum',
  addressDetails: '12 Rue de la Paix',
  buyerName: 'Mariama',
  buyerPhone: null,
  status: 'assigned',
  clientLocation: null,
  pickup: null,
};

const listItem = (over: Partial<Delivery> = {}): Delivery => ({
  id: 'd1',
  orderRef: 'LK-2026-00042',
  itemTitle: 'Blue mug',
  itemPhoto: '',
  shopName: 'TechShop',
  dropoffCity: 'Conakry',
  dropoffDistrict: 'Kaloum',
  status: 'assigned',
  createdAt: 1000,
  ...over,
});

const initial = useDeliveriesStore.getState();

beforeEach(() => {
  mockGet.mockReset();
  mockConfirm.mockReset();
  mockPickup.mockReset().mockResolvedValue(true);
  mockReportIssue.mockReset().mockResolvedValue(true);
  (fetchDeliveries as jest.Mock).mockReset().mockResolvedValue([]);
  mockCamera.permission = { granted: true, canAskAgain: true };
  mockCamera.requestPermission.mockReset();
  mockCamera.onBarcodeScanned = undefined;
  useDeliveriesStore.setState(initial, true);
  useDeliveriesStore.setState({ items: [listItem()], status: 'success', error: null });
});

afterEach(() => jest.restoreAllMocks());

// Drive the screen to the `review` phase via a valid scan of THIS order's QR.
async function reachReview() {
  // DETAIL starts 'assigned' → pick up first, which reveals the scan button.
  fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
  fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));
  await screen.findByTestId('deliveries-scanner');
  act(() => mockCamera.onBarcodeScanned?.({ data: VALID_QR }));
  await screen.findByTestId('delivery-detail-review');
}

describe('<DeliveryDetailScreen />', () => {
  it('loads and shows ref, item, full street address, buyer name, status (AC-1)', async () => {
    mockGet.mockResolvedValue(DETAIL);

    render(<DeliveryDetailScreen id="d1" />);
    expect(screen.getByTestId('delivery-detail-loading')).toBeOnTheScreen();

    expect(await screen.findByTestId('delivery-detail')).toBeOnTheScreen();
    expect(screen.getByText('LK-2026-00042')).toBeOnTheScreen();
    expect(screen.getByText('Blue mug')).toBeOnTheScreen();
    expect(screen.getByText('Mariama')).toBeOnTheScreen();
    // Detail reveals the FULL street address (unlike the list's area-only view).
    expect(screen.getByTestId('delivery-detail-address')).toHaveTextContent(/12 Rue de la Paix/);
    expect(screen.getByTestId('delivery-detail-status')).toHaveTextContent('Assignée');
    expect(mockGet).toHaveBeenCalledWith('d1');
  });

  // Régression 2026-12-24 : sur une commande payée à la livraison, l'écran
  // montrait le prix des articles seuls (150 000) au lieu du TOTAL dû (172 500).
  it('cash on delivery: shows the TOTAL to collect, not the articles-only amount', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, amountGnf: 150000, cashToCollectGnf: 172500 });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-cash')).toBeOnTheScreen();
    expect(screen.getByTestId('delivery-detail-amount')).toHaveTextContent(/172\s?500 GNF/);
    expect(screen.queryByText(/150\s?000 GNF/)).toBeNull();
  });

  // Régression 2026-12-28 : une course close n'affiche plus « À encaisser ».
  it('closed delivery (cancelled order): no amount to collect', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, status: 'cancelled', cashToCollectGnf: 172500 });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-closed')).toHaveTextContent(
      /Commande annulée/,
    );
    expect(screen.queryByTestId('delivery-detail-cash')).toBeNull();
    expect(screen.queryByText(/172\s?500 GNF/)).toBeNull();
  });

  it('paid online: says there is nothing to collect', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, cashToCollectGnf: 0 });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-paid')).toBeOnTheScreen();
    expect(screen.queryByTestId('delivery-detail-amount')).toBeNull();
  });

  it('shows the pickup step first and reveals the scan step after pickup (assigned → in_transit)', async () => {
    mockGet.mockResolvedValue(DETAIL); // status 'assigned'

    render(<DeliveryDetailScreen id="d1" />);
    // Assigned ⇒ the scan is gated behind the pickup step.
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    expect(mockPickup).toHaveBeenCalledWith('d1');

    // After pickup the status flips to in_transit and the scan step appears.
    expect(await screen.findByTestId('delivery-detail-scan-button')).toBeOnTheScreen();
    expect(screen.getByTestId('delivery-detail-status')).toHaveTextContent('En cours');
  });

  it('keeps the pickup step and shows a retry note when pickup fails', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockPickup.mockResolvedValueOnce(false);

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));

    expect(await screen.findByTestId('delivery-detail-pickup-error')).toBeOnTheScreen();
    expect(screen.queryByTestId('delivery-detail-scan-button')).toBeNull();
  });

  // Client 2026-12-27 : « appels avec les clients ».
  it('offers to call the customer on a live delivery with a verified number', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    mockGet.mockResolvedValue({ ...DETAIL, buyerPhone: '+224610000036' });
    render(<DeliveryDetailScreen id="d1" />);

    fireEvent.press(await screen.findByTestId('delivery-detail-call-buyer'));

    expect(open).toHaveBeenCalledWith('tel:+224610000036');
  });

  it('shows no call button when the customer has no verified number', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, buyerPhone: null });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail')).toBeOnTheScreen();
    expect(screen.queryByTestId('delivery-detail-call-buyer')).toBeNull();
  });

  it('shows no call button once the delivery is closed', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, status: 'delivered', buyerPhone: '+224610000036' });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-closed')).toBeOnTheScreen();
    expect(screen.queryByTestId('delivery-detail-call-buyer')).toBeNull();
  });

  // Régression 2026-12-25 : une course annulée (annulation acheteur avant la remise)
  // affichait encore « Scanner la livraison ».
  it('a cancelled delivery shows a closed note and no action buttons', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, status: 'cancelled' });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-closed')).toHaveTextContent(
      /Commande annulée/,
    );
    expect(screen.getByTestId('delivery-detail-status')).toHaveTextContent('Annulée');
    expect(screen.queryByTestId('delivery-detail-scan-button')).toBeNull();
    expect(screen.queryByTestId('delivery-detail-pickup-button')).toBeNull();
    expect(screen.queryByTestId('delivery-detail-issue-button')).toBeNull();
  });

  it('a delivered delivery shows a closed note, not the scan step', async () => {
    mockGet.mockResolvedValue({ ...DETAIL, status: 'delivered' });
    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-closed')).toHaveTextContent(
      /Livraison terminée/,
    );
    expect(screen.queryByTestId('delivery-detail-scan-button')).toBeNull();
  });

  it('a pickup refused because the order was cancelled meanwhile shows the cancelled note, not a network error', async () => {
    mockGet.mockResolvedValueOnce(DETAIL).mockResolvedValueOnce({ ...DETAIL, status: 'cancelled' });
    mockPickup.mockResolvedValueOnce(false);

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));

    expect(await screen.findByTestId('delivery-detail-closed')).toHaveTextContent(
      /Commande annulée/,
    );
    expect(screen.queryByTestId('delivery-detail-pickup-error')).toBeNull();
    expect(screen.queryByTestId('delivery-detail-pickup-button')).toBeNull();
  });

  it('reports a delivery problem (→ failed) and drops it from the active list', async () => {
    mockGet.mockResolvedValue(DETAIL); // assigned

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-issue-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-issue-client_absent'));
    fireEvent.press(screen.getByTestId('delivery-detail-issue-confirm'));

    await waitFor(() => expect(mockReportIssue).toHaveBeenCalledWith('d1', 'client_absent'));
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeUndefined();
  });

  it('opens the camera scanner from the detail screen (AC-2)', async () => {
    mockGet.mockResolvedValue(DETAIL);

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));

    expect(await screen.findByTestId('deliveries-scanner')).toBeOnTheScreen();
  });

  it('a valid scan shows a review and does NOT release until Confirm is tapped (AC-3)', async () => {
    mockGet.mockResolvedValue(DETAIL);

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();

    // The scan alone must not call the server.
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId('delivery-detail-confirm-button')).toBeOnTheScreen();
  });

  it('confirming releases payment, shows success, and drops it from the list (AC-4)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockConfirm.mockResolvedValue({ kind: 'success', orderStatus: 'released' });

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));

    expect(await screen.findByTestId('delivery-detail-success')).toBeOnTheScreen();
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: ORDER_UUID, scanToken: TOKEN_UUID }),
    );
    // A stable idempotency key is minted once at scan time and threaded to confirm.
    expect((mockConfirm.mock.calls[0]?.[0] as { idempotencyKey?: string })?.idempotencyKey).toEqual(
      expect.any(String),
    );
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeUndefined();
  });

  it('ignores a double-tap on Confirm — releases exactly once (debounce, P1)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    let resolveConfirm: (v: unknown) => void = () => {};
    mockConfirm.mockReturnValue(
      new Promise((r) => {
        resolveConfirm = r;
      }),
    );

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    // First tap → confirming; the button swaps to a disabled no-op. A second tap must
    // not fire a second release (server is idempotent, but the client guards too).
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));
    expect(mockConfirm).toHaveBeenCalledTimes(1);

    resolveConfirm({ kind: 'success', orderStatus: 'released' });
    expect(await screen.findByTestId('delivery-detail-success')).toBeOnTheScreen();
  });

  it('a QR for another order is rejected and releases nothing (AC-5)', async () => {
    mockGet.mockResolvedValue(DETAIL);

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));
    await screen.findByTestId('deliveries-scanner');
    act(() => mockCamera.onBarcodeScanned?.({ data: OTHER_QR }));

    expect(await screen.findByTestId('delivery-detail-mismatch')).toBeOnTheScreen();
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeDefined();
  });

  it('a server-rejected token shows the mismatch state, releasing nothing (AC-5)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockConfirm.mockResolvedValue({ kind: 'mismatch' });

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));

    expect(await screen.findByTestId('delivery-detail-mismatch')).toBeOnTheScreen();
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeDefined();
  });

  it('explains and offers enable/retry when camera permission is denied — no dead end (AC-6)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockCamera.permission = { granted: false, canAskAgain: true };

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));

    expect(await screen.findByTestId('deliveries-scanner-permission')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('deliveries-scanner-enable'));
    expect(mockCamera.requestPermission).toHaveBeenCalled();
    // Not a dead end — a cancel path is always present.
    expect(screen.getByTestId('deliveries-scanner-cancel')).toBeOnTheScreen();
  });

  it('points a permanently-denied driver to Settings (AC-6)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockCamera.permission = { granted: false, canAskAgain: false };

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));

    expect(await screen.findByTestId('deliveries-scanner-settings')).toBeOnTheScreen();
  });

  it('asks the OS first on an undetermined permission — no gate shown first (Fix 2)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockCamera.permission = { granted: false, canAskAgain: true, status: 'undetermined' };

    render(<DeliveryDetailScreen id="d1" />);
    fireEvent.press(await screen.findByTestId('delivery-detail-pickup-button'));
    fireEvent.press(await screen.findByTestId('delivery-detail-scan-button'));

    // Happy path: request the OS permission immediately + show loading — never the
    // « Accès caméra requis » fallback first.
    await waitFor(() => expect(mockCamera.requestPermission).toHaveBeenCalled());
    expect(screen.queryByTestId('deliveries-scanner-permission')).toBeNull();
    expect(screen.getByTestId('deliveries-scanner-loading')).toBeOnTheScreen();
  });

  it('blocks confirm when offline and retries on reconnect (AC-7)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockConfirm.mockResolvedValueOnce({ kind: 'offline' });

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));

    expect(await screen.findByTestId('delivery-detail-offline')).toBeOnTheScreen();
    // Nothing released while offline.
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeDefined();

    // Reconnect → retry succeeds.
    mockConfirm.mockResolvedValueOnce({ kind: 'success', orderStatus: 'released' });
    fireEvent.press(screen.getByTestId('delivery-detail-offline-retry'));

    expect(await screen.findByTestId('delivery-detail-success')).toBeOnTheScreen();
    expect(mockConfirm).toHaveBeenCalledTimes(2);
  });

  it('tells the driver when the delivery is already completed (AC-8)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    mockConfirm.mockResolvedValue({ kind: 'already_done' });

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));

    expect(await screen.findByTestId('delivery-detail-already-done')).toBeOnTheScreen();
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeDefined();
  });

  it('a lost-response retry after the release already happened lands on already-done, never a second release (AC-8)', async () => {
    mockGet.mockResolvedValue(DETAIL);
    // The first confirm actually releases server-side but the response is dropped → offline.
    mockConfirm.mockResolvedValueOnce({ kind: 'offline' });

    render(<DeliveryDetailScreen id="d1" />);
    await reachReview();
    fireEvent.press(screen.getByTestId('delivery-detail-confirm-button'));
    expect(await screen.findByTestId('delivery-detail-offline')).toBeOnTheScreen();

    // Reconnect → the retry hits the idempotent server, which reports the order is already
    // released (INVALID_STATUS → already_done). It must NOT show success or remove the item
    // a second time — the money action stays released-once.
    mockConfirm.mockResolvedValueOnce({ kind: 'already_done' });
    fireEvent.press(screen.getByTestId('delivery-detail-offline-retry'));

    expect(await screen.findByTestId('delivery-detail-already-done')).toBeOnTheScreen();
    expect(screen.queryByTestId('delivery-detail-success')).toBeNull();
    expect(useDeliveriesStore.getState().items.find((d) => d.id === 'd1')).toBeDefined();
    expect(mockConfirm).toHaveBeenCalledTimes(2);
  });

  it('shows a load error with retry when the detail fetch fails', async () => {
    mockGet.mockRejectedValueOnce(new Error('down'));

    render(<DeliveryDetailScreen id="d1" />);
    expect(await screen.findByTestId('delivery-detail-load-error')).toBeOnTheScreen();

    mockGet.mockResolvedValueOnce(DETAIL);
    fireEvent.press(screen.getByTestId('delivery-detail-load-retry'));
    expect(await screen.findByTestId('delivery-detail')).toBeOnTheScreen();
  });
});
