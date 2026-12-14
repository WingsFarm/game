import { GameContext } from './GameContext';
import * as actions from './core/actions';
import { stepWorld } from './core/Simulation';
import { buyStationUpgrade, buyUpgrade } from './core/systems/upgradeSystem';
import { setRecipe, stationStatus } from './core/systems/stationSystem';
import { changeRole } from './core/GameState';
import { storageCap } from './core/storage';
import { weatherNow } from './core/systems/weatherSystem';
import { WeatherKind } from './core/types';

/** Dev-build-only console helpers: window.__game.give(100), .fast(10), .step(60), .buy('hireWorker'), .reset() */
export function installDevTools(ctx: GameContext) {
  (window as unknown as { __game: unknown }).__game = {
    ctx,
    get state() {
      return ctx.state;
    },
    give(coins: number) {
      ctx.state.coins += coins;
    },
    fast(scale = 10) {
      ctx.sim.timeScale = scale;
    },
    /** Run `seconds` of simulation instantly (fixed steps). */
    step(seconds: number, dt = 1 / 60) {
      for (let t = 0; t < seconds; t += dt) stepWorld(ctx.state, dt);
    },
    buy: (id: string) => buyUpgrade(ctx.state, id),
    buyStation: (id: string) => buyStationUpgrade(ctx.state, id),
    role: (id: string, delta: number) => changeRole(ctx.state, id, delta),
    recipe: (stationId: string, recipeId: string) => setRecipe(ctx.state, stationId, recipeId),
    status: () => Object.fromEntries(ctx.state.stations.map((s) => [s.id, stationStatus(ctx.state, s)])),
    cap: (res: string) => storageCap(ctx.state, res),
    act: actions,
    save: () => ctx.save(),
    /** Weather now (weatherNow), or start a spell of `kind` (fading in from the current one). */
    weather(kind?: WeatherKind) {
      const w = ctx.state.weather;
      if (kind) {
        w.prev = w.kind;
        w.kind = kind;
        w.t = 0;
      }
      return weatherNow(ctx.state);
    },
    async reset() {
      await ctx.saves.clear();
      location.reload();
    },
  };
}
