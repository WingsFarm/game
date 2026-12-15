import Phaser from 'phaser';
import { crewTotal } from '../core/crew';
import { onGameEvent } from '../core/events';
import { GameState } from '../core/types';
import { audio, readAudioSettings } from '../platform/audio/AudioService';
import { playSfx, setMusic } from '../platform/sound';

/**
 * Sounds that follow the game state rather than a tap: watches a few totals every frame (coins,
 * workers, upgrade levels, truck trips) and the game events, and picks the music for the open screen.
 * Taps (chop, crit, collect, bird catch, UI clicks) play their sound where they happen.
 * Presentation only: never changes the state.
 */
export class SoundDirector {
  private coins: number;
  private workers: number;
  private levels: number;
  private trips: number;
  private lastCoin = 0;
  private lastHorn = -1e9;
  private off: () => void;

  constructor(private game: Phaser.Game, private state: GameState) {
    audio.install();
    audio.apply(readAudioSettings(state.meta.settings));
    this.coins = state.coins;
    this.workers = crewTotal(state);
    this.levels = this.levelSum();
    this.trips = state.truck.trips;
    this.off = onGameEvent((name) => {
      if (name === 'order_delivered' || name === 'big_order_completed') playSfx('delivered');
      else if (name === 'mission_claimed') playSfx('mission');
      else if (name === 'giant_felled') playSfx('giantFall');
      else if (name === 'city_level_up') playSfx('mission');
      else if (name === 'diamonds_earned') playSfx('diamond');
    });
  }

  /** Every upgrade level the player owns (coin, station and diamond upgrades): a rise = a purchase. */
  private levelSum() {
    const s = this.state;
    let n = 0;
    for (const v of Object.values(s.upgrades)) n += v;
    for (const st of s.stations) n += st.level;
    for (const v of Object.values(s.meta.global ?? {})) n += v;
    return n;
  }

  update(now: number) {
    const s = this.state;
    // Music: the Village has its own tune; everywhere else the calm base loop.
    setMusic(this.game.scene.isActive('city') ? 'village' : 'base');

    const workers = crewTotal(s);
    const levels = this.levelSum();
    if (workers > this.workers) playSfx('hire');
    else if (levels > this.levels) playSfx('purchase');
    this.workers = workers;
    this.levels = levels;

    // Truck: a honk when it leaves, only where you can see it, at most every 25 s.
    if (s.truck.trips > this.trips) {
      const seen = this.game.scene.isActive('warehouse') || this.game.scene.isActive('map');
      if (seen && now - this.lastHorn > 25000) {
        playSfx('horn');
        this.lastHorn = now;
      }
    }
    this.trips = s.truck.trips;

    // Coins coming in (sales, rewards): a coin, at most every 1.5 s so passive income doesn't chatter.
    if (s.coins > this.coins + 0.5 && now - this.lastCoin > 1500) {
      playSfx('coin');
      this.lastCoin = now;
    }
    this.coins = s.coins;
  }

  destroy() {
    this.off();
  }
}
