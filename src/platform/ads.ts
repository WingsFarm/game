/**
 * Ads service. Mock for now: a rewarded ad "plays" for `MOCK_AD_MS` and always rewards.
 * Swap `ads` for a real SDK wrapper (AdMob via Capacitor, etc.) with the same interface.
 */
export interface AdsService {
  /** Show a rewarded ad; resolves true if the player earned the reward. */
  showRewarded(placement: string): Promise<boolean>;
}

const MOCK_AD_MS = 1200;

class MockAds implements AdsService {
  showRewarded(placement: string): Promise<boolean> {
    console.info(`[ads] mock rewarded ad: ${placement}`);
    return new Promise((resolve) => setTimeout(() => resolve(true), MOCK_AD_MS));
  }
}

export const ads: AdsService = new MockAds();
