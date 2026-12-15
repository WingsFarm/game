/**
 * Today's market (core/market.ts): which products can be in it and how it reads on screen. The numbers
 * (how many, price multipliers) are in BALANCE.market.
 */
export interface MarketKind {
  label: string;
  /** Text color on paper (chips, cards) and on the dark sheet rows. */
  paper: string;
  dark: string;
}

export const MARKET_KINDS: Record<'demand' | 'over', MarketKind> = {
  demand: { label: 'In demand', paper: '#3e6e34', dark: '#8fd16a' },
  over: { label: 'Oversupplied', paper: '#b3261e', dark: '#f08a72' },
};

/** Products that never get a market price (resource ids). */
export const MARKET_EXCLUDED: string[] = [];
