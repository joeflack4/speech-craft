/** The weather of each world: clear most of the time, now and then rain, rarely a storm. It harms nothing. */
import {
  STORM_CHANCE, THUNDER_SECONDS, WEATHER_SECONDS, WEATHER_SETTINGS, fallsAt, skyOpen, type Weather,
} from '@speech-craft/shared';
import type { Game, GamePlayer } from '../game';
import { registerSystem } from '../hooks';

/** Every random choice comes from here, so that tests can settle them. */
export const weatherDice = { roll: () => Math.random() };
const between = ([from, to]: readonly [number, number]) => from + (to - from) * weatherDice.roll();

interface Scratch { sent: Weather; thunder: number }
const scratch = (game: Game) => game.scratch<Scratch>('weather', () => ({ sent: 'clear', thunder: 0 }));
const on = (game: Game) => game.options<{ on: boolean }>(WEATHER_SETTINGS).on;
/** What the sky is doing as far as anyone can tell. */
export const weatherNow = (game: Game): Weather => (on(game) ? game.state.weather.kind : 'clear');

/** Whether rain is falling on the block here. Snow waters nothing. */
export function rainedOn(game: Game, x: number, y: number, z: number): boolean {
  return weatherNow(game) !== 'clear' && skyOpen(game.state.wet, x, y + 1, z) && fallsAt(game.state.seed, game.state.gen, x, z) === 'rain';
}

function tell(game: Game, player?: GamePlayer): void {
  game.tell('weather:now', { kind: weatherNow(game) }, player);
}

registerSystem({
  id: 'weather',
  start(game) { game.state.weatherOn = on(game); },
  tick(game, dt) {
    const s = scratch(game);
    if (on(game)) {
      const sky = game.state.weather;
      sky.left ??= between(WEATHER_SECONDS[sky.kind]);
      if ((sky.left -= dt) <= 0) game.state.setWeather(sky.kind !== 'clear' ? 'clear' : weatherDice.roll() < STORM_CHANCE ? 'storm' : 'rain');
    }
    const kind = weatherNow(game);
    if (kind !== s.sent) {
      s.sent = kind;
      s.thunder = THUNDER_SECONDS[0] / 2;
      tell(game);
    }
    if (kind === 'storm' && (s.thunder -= dt) <= 0) {
      s.thunder = between(THUNDER_SECONDS);
      game.tell('weather:thunder', {});
    }
  },
  // One who comes back after a cut still shows the weather of then.
  playerJoined(game, player) { if (weatherNow(game) !== 'clear' || player.gone) tell(game, player); },
  settingsChanged(game) { game.state.weatherOn = on(game); },
});
