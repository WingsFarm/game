import { GameContext } from './GameContext';

/** Dev-build-only console helpers: window.__game.give('wood', 100), .fast(10), .reset() */
export function installDevTools(ctx: GameContext) {
  (window as unknown as { __game: unknown }).__game = {
    ctx,
    get state() {
      return ctx.state;
    },
    give(resource: string, amount: number) {
      ctx.state.resources[resource] = (ctx.state.resources[resource] ?? 0) + amount;
    },
    fast(scale = 10) {
      ctx.sim.timeScale = scale;
    },
    save: () => ctx.save(),
    async reset() {
      await ctx.saves.clear();
      location.reload();
    },
  };
}
