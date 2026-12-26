/** The compass in the corner, which everyone has: it points to your bed, or to where you started. */
import type { ClientGame } from '../hooks';
import { data } from './map-state';

export const compass = document.createElement('div');
compass.id = 'compass';
compass.innerHTML = '<div class="face"><i></i></div><span></span>';
const needle = compass.querySelector('i')!;
const words = compass.querySelector('span')!;

export function point(game: ClientGame): void {
  const [px, , pz] = game.player.pos;
  const dx = data.home.at[0] + 0.5 - px;
  const dz = data.home.at[2] + 0.5 - pz;
  const far = Math.hypot(dx, dz);
  // Clockwise from straight ahead.
  needle.style.transform = `rotate(${Math.atan2(dx, -dz) + game.player.yaw}rad)`;
  compass.classList.toggle('there', far < 4);
  const text = `${data.home.bed ? 'Bed' : 'Start'}${far < 12 ? '' : ` · ${Math.round(far / 5) * 5}`}`;
  if (words.textContent !== text) words.textContent = text;
}
