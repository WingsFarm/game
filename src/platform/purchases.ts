import { emitGameEvent } from '../core/events';

/**
 * In-app purchases. Mock for now: every purchase "succeeds" after a short delay and nothing is
 * charged. Swap `purchases` for a real provider (RevenueCat via Capacitor) with the same interface;
 * the game grants the diamonds itself once `buy` resolves ok.
 */
export interface PurchaseResult {
  ok: boolean;
}

export interface PurchasesService {
  buy(productId: string): Promise<PurchaseResult>;
  /** Mock providers can't take real money: the UI labels their prices as a test. */
  readonly isMock: boolean;
}

const MOCK_MS = 800;

class MockPurchases implements PurchasesService {
  readonly isMock = true;
  buy(productId: string): Promise<PurchaseResult> {
    emitGameEvent('purchase_attempt', { productId, mock: true });
    console.info(`[purchases] mock purchase: ${productId}`);
    return new Promise((resolve) => setTimeout(() => resolve({ ok: true }), MOCK_MS));
  }
}

export const purchases: PurchasesService = new MockPurchases();
