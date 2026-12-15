/**
 * Big Order templates: one large Village order a day (core/daily.ts rolls it, core/bigOrder.ts runs it).
 * `weight` = the item's share of the production time, so quantities follow what the player can make.
 * Offered when the Village level is reached and every item can be made right now. Sizes, window and
 * rewards are in BALANCE.bigOrder.
 */
export interface BigOrderTemplate {
  id: string;
  /** Card title (Timber font: ASCII only, keep it short). */
  title: string;
  items: { res: string; weight: number }[];
  minLevel: number;
}

export const BIG_ORDERS: BigOrderTemplate[] = [
  { id: 'barnDance', title: 'Barn Dance', items: [{ res: 'stool', weight: 1 }], minLevel: 1 },
  { id: 'schoolDay', title: 'School Opening', items: [{ res: 'stool', weight: 1 }], minLevel: 1 },
  { id: 'harvestSupper', title: 'Harvest Supper', items: [{ res: 'chair', weight: 1 }], minLevel: 1 },
  { id: 'villageFair', title: 'Village Fair', items: [{ res: 'stool', weight: 1 }, { res: 'chair', weight: 2 }], minLevel: 1 },
  { id: 'wedding', title: 'Wedding Feast', items: [{ res: 'stool', weight: 1 }, { res: 'table', weight: 2 }], minLevel: 2 },
  { id: 'banquet', title: 'Grand Banquet', items: [{ res: 'chair', weight: 1 }, { res: 'table', weight: 1 }], minLevel: 2 },
  { id: 'summerConcert', title: 'Summer Concert', items: [{ res: 'bench', weight: 1 }], minLevel: 2 },
  { id: 'oakHall', title: 'Oak Hall', items: [{ res: 'oakChair', weight: 1 }, { res: 'oakTable', weight: 1 }], minLevel: 2 },
  { id: 'porchContest', title: 'Porch Contest', items: [{ res: 'rockingChair', weight: 1 }], minLevel: 3 },
  { id: 'cattleShow', title: 'Cattle Show', items: [{ res: 'fence', weight: 2 }, { res: 'bench', weight: 1 }], minLevel: 3 },
  { id: 'manorBall', title: 'Manor Ball', items: [{ res: 'cherryDresser', weight: 1 }], minLevel: 3 },
  { id: 'barnRaising', title: 'Barn Raising', items: [{ res: 'roofKit', weight: 2 }, { res: 'fence', weight: 1 }], minLevel: 4 },
  { id: 'newLibrary', title: 'New Library', items: [{ res: 'bookshelf', weight: 2 }, { res: 'table', weight: 1 }], minLevel: 4 },
  { id: 'newInn', title: 'New Inn', items: [{ res: 'dresser', weight: 1 }, { res: 'cabinet', weight: 1 }], minLevel: 5 },
  { id: 'riverPicnic', title: 'River Picnic', items: [{ res: 'picnicTable', weight: 1 }], minLevel: 6 },
];
