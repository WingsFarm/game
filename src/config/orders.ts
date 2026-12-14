/**
 * Village order templates (the City screen is a village that grows with its level). An order asks for every item of its template; a template is only offered when
 * the player's City level is high enough and every item is unlocked and can be made right now (core/city.ts).
 * Quantities come from the player's production rate: making the order takes 50-80% of its deadline
 * (BALANCE.city.load), more for the rare stretch order. Reward multiplier and deadline ranges default to
 * BALANCE.city when omitted.
 */
export interface OrderTemplate {
  id: string;
  /** Who's ordering (card title). */
  customer: string;
  items: { res: string }[];
  minLevel: number;
  rewardMult?: [number, number];
  /** Seconds. */
  deadline?: [number, number];
}

export const ORDER_TEMPLATES: OrderTemplate[] = [
  { id: 'neighborChairs', customer: 'Neighbor', items: [{ res: 'chair' }], minLevel: 1 },
  { id: 'neighborStools', customer: 'Neighbor', items: [{ res: 'stool' }], minLevel: 1 },
  { id: 'cafe', customer: 'Tea Room', items: [{ res: 'chair' }, { res: 'stool' }], minLevel: 1, rewardMult: [1.8, 2.6] },
  { id: 'repairShop', customer: 'Wheelwright', items: [{ res: 'leg' }, { res: 'seat' }], minLevel: 2, rewardMult: [1.6, 2.2] },
  { id: 'school', customer: 'Village School', items: [{ res: 'chair' }, { res: 'table' }], minLevel: 2 },
  { id: 'diner', customer: 'Tavern', items: [{ res: 'table' }, { res: 'stool' }], minLevel: 2 },
  { id: 'park', customer: 'Village Green', items: [{ res: 'bench' }], minLevel: 2 },
  { id: 'farm', customer: 'Farm', items: [{ res: 'fence' }], minLevel: 3 },
  { id: 'porch', customer: "Grandma's Porch", items: [{ res: 'rockingChair' }, { res: 'bench' }], minLevel: 3, rewardMult: [2, 3] },
  { id: 'builder', customer: 'Barn Raisers', items: [{ res: 'roofKit' }, { res: 'fence' }], minLevel: 4, deadline: [300, 600] },
  { id: 'library', customer: 'Reading Room', items: [{ res: 'bookshelf' }, { res: 'table' }], minLevel: 4 },
  { id: 'hotel', customer: 'Coaching Inn', items: [{ res: 'dresser' }, { res: 'cabinet' }, { res: 'chair' }], minLevel: 5, deadline: [360, 720], rewardMult: [2.2, 3] },
  { id: 'campground', customer: 'Riverside Camp', items: [{ res: 'picnicTable' }, { res: 'bench' }], minLevel: 6, deadline: [360, 720] },
  // Giant Tree woods: offered once the giant that unlocks them has fallen (their items must be unlocked).
  { id: 'oakInn', customer: 'Oak Inn', items: [{ res: 'oakChair' }, { res: 'oakTable' }], minLevel: 2, rewardMult: [1.8, 2.6] },
  { id: 'manor', customer: 'Manor House', items: [{ res: 'cherryDresser' }, { res: 'bookshelf' }], minLevel: 3, deadline: [480, 900], rewardMult: [2.6, 3.6] },
];

export const ORDER_TEMPLATE_BY_ID: Record<string, OrderTemplate> = Object.fromEntries(ORDER_TEMPLATES.map((t) => [t.id, t]));

/** The guaranteed first order (tutorial): its numbers are in BALANCE.city.tutorialOrder. */
export const TUTORIAL_TEMPLATE = 'firstChair';
