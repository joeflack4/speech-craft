/** Hearts, hunger, the screen tint, and the "out of hearts" screen. */
import { freshVitals, type GameMode, type Vitals } from '@speech-craft/shared';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SHOW_AFTER_CHANGE = 6;

/** Hidden in creative until something hurts you, and again once you have recovered. */
export const vitalsMatter = (mode: GameMode, v: Vitals, sinceChange: number): boolean =>
  mode === 'survival' || v.dead || v.hp < v.maxHp || sinceChange < SHOW_AFTER_CHANGE;

/** How full each of the icons is: 0, 0.5 or 1. Two points an icon; anything left at all shows at least a half. */
export function icons(value: number, max: number): number[] {
  const points = Math.ceil(value);
  return Array.from({ length: Math.ceil(max / 2) }, (_, i) => Math.min(1, Math.max(0, points / 2 - i)));
}

export class VitalsHud {
  vitals: Vitals = freshVitals();
  private changedAt = -Infinity;
  private readonly tints = new Map<string, { colour: string; pulse: boolean }>();

  constructor(respawn: () => void) { $('respawn').onclick = respawn; }

  set(vitals: Vitals, first = false): void {
    if (!first && vitals.hp !== this.vitals.hp) this.changedAt = performance.now() / 1000;
    this.vitals = vitals;
    const bar = (id: string, values: number[]) => $(id).replaceChildren(...values.map((full) => {
      const icon = document.createElement('i');
      icon.className = full === 1 ? 'full' : full ? 'half' : '';
      return icon;
    }));
    bar('hearts', icons(vitals.hp, vitals.maxHp));
    $('hearts').setAttribute('aria-label', `Health: ${Math.ceil(vitals.hp)} of ${vitals.maxHp}`);
    $('hunger').hidden = vitals.hunger === null;
    bar('hunger', icons(vitals.hunger ?? 0, 20));
    $('hunger').setAttribute('aria-label', `Food: ${Math.ceil(vitals.hunger ?? 0)} of 20`);
  }

  update(mode: GameMode): void { $('vitals').hidden = !vitalsMatter(mode, this.vitals, performance.now() / 1000 - this.changedAt); }

  showDeath(cause: string | null): void {
    $('death').hidden = cause === null;
    if (cause === null) return;
    $('deathcause').textContent = `Ended by ${cause}.`;
    $('respawn').focus();
  }

  tint(id: string, colour: string | null, pulse = false): void {
    this.tints.delete(id);
    if (colour) this.tints.set(id, { colour, pulse });
    // One layer each, so they mix.
    $('tint').replaceChildren(...[...this.tints.values()].map((t) => {
      const layer = document.createElement('div');
      layer.style.background = t.colour;
      layer.classList.toggle('pulse', t.pulse);
      return layer;
    }));
  }

  flashHurt(): void {
    const flash = $('hurt');
    flash.classList.remove('on');
    void flash.offsetWidth; // restarts the animation
    flash.classList.add('on');
  }
}
