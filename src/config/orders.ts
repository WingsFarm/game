/**
 * Village order templates (the City screen is a village that grows with its level). An order asks for every item of its template; a template is only offered when
 * the player's City level is high enough and every item is unlocked (core/city.ts). Quantities are
 * rolled from `qty`, grow with City level and are then capped to what the player can make before the
 * deadline. Reward multiplier and deadline ranges default to BALANCE.city when omitted.
 */
export interface OrderTemplate {
  id: string;
  /** Who's ordering (card title). */
  customer: string;
  items: { res: string; qty: [number, number] }[];
  minLevel: number;
  rewardMult?: [number, number];
  /** Seconds. */
  deadline?: [number, number];
}

export const ORDER_TEMPLATES: OrderTemplate[] = [
  { id: 'neighborChairs', customer: 'Neighbor', items: [{ res: 'chair', qty: [2, 4] }], minLevel: 1 },
  { id: 'neighborStools', customer: 'Neighbor', items: [{ res: 'stool', qty: [2, 5] }], minLevel: 1 },
  { id: 'cafe', customer: 'Tea Room', items: [{ res: 'chair', qty: [3, 6] }, { res: 'stool', qty: [2, 4] }], minLevel: 1, rewardMult: [1.8, 2.6] },
  { id: 'repairShop', customer: 'Wheelwright', items: [{ res: 'leg', qty: [8, 16] }, { res: 'seat', qty: [3, 6] }], minLevel: 2, rewardMult: [1.6, 2.2] },
  { id: 'school', customer: 'Village School', items: [{ res: 'chair', qty: [6, 10] }, { res: 'table', qty: [1, 3] }], minLevel: 2 },
  { id: 'diner', customer: 'Tavern', items: [{ res: 'table', qty: [2, 4] }, { res: 'stool', qty: [4, 8] }], minLevel: 2 },
  { id: 'park', customer: 'Village Green', items: [{ res: 'bench', qty: [2, 4] }], minLevel: 2 },
  { id: 'farm', customer: 'Farm', items: [{ res: 'fence', qty: [2, 5] }], minLevel: 3 },
  { id: 'porch', customer: "Grandma's Porch", items: [{ res: 'rockingChair', qty: [1, 3] }, { res: 'bench', qty: [1, 2] }], minLevel: 3, rewardMult: [2, 3] },
  { id: 'builder', customer: 'Barn Raisers', items: [{ res: 'roofKit', qty: [1, 2] }, { res: 'fence', qty: [2, 4] }], minLevel: 4, deadline: [300, 600] },
  { id: 'library', customer: 'Reading Room', items: [{ res: 'bookshelf', qty: [2, 4] }, { res: 'table', qty: [1, 3] }], minLevel: 4 },
  { id: 'hotel', customer: 'Coaching Inn', items: [{ res: 'dresser', qty: [1, 3] }, { res: 'cabinet', qty: [1, 2] }, { res: 'chair', qty: [4, 8] }], minLevel: 5, deadline: [360, 720], rewardMult: [2.2, 3] },
  { id: 'campground', customer: 'Riverside Camp', items: [{ res: 'picnicTable', qty: [2, 4] }, { res: 'bench', qty: [2, 4] }], minLevel: 6, deadline: [360, 720] },
  // Giant Tree woods: offered once the giant that unlocks them has fallen (their items must be unlocked).
  { id: 'oakInn', customer: 'Oak Inn', items: [{ res: 'oakChair', qty: [2, 4] }, { res: 'oakTable', qty: [1, 2] }], minLevel: 2, rewardMult: [1.8, 2.6] },
  { id: 'manor', customer: 'Manor House', items: [{ res: 'cherryDresser', qty: [1, 2] }, { res: 'bookshelf', qty: [1, 2] }], minLevel: 3, deadline: [480, 900], rewardMult: [2.6, 3.6] },
];

export const ORDER_TEMPLATE_BY_ID: Record<string, OrderTemplate> = Object.fromEntries(ORDER_TEMPLATES.map((t) => [t.id, t]));

/** The guaranteed first order (tutorial): its numbers are in BALANCE.city.tutorialOrder. */
export const TUTORIAL_TEMPLATE = 'firstChair';
