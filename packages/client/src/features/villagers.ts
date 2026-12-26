/** How villagers look and sound: people in short capes of their own colour, and a bubble with what they say. */
import * as THREE from 'three';
import { LOOK_PARTS, VILLAGER, VILLAGER_LOOKS, VILLAGER_VOICES, VILLAGER_WAYS, readLook, type Look } from '@speech-craft/shared';
import { registerEntityModel, registerServerMessage } from '../hooks';
import { Person } from '../person';
import { coloursOf, type Shape } from '../person-shape';
import type { Layer } from '../sound-recipes';
import { play, registerSound } from '../sounds';

// ---------- voices ----------

/** A short babble in syllables: soft tones with a second one above, sliding as speech does. */
function babble(voice: number, way: number): Layer[] {
  const base = 150 * 2 ** (voice / 4.5);
  const tunes = [[1, 1.25, 1.12], [1.2, 1, 1.35, 1.05], [1, 1.1, 0.9], [1.3, 1.45, 1.15, 1.25]];
  let at = 0;
  return tunes[way].flatMap((step, i) => {
    const f = base * step;
    const length = i === tunes[way].length - 1 ? 0.16 : 0.09;
    const made: Layer[] = [
      { wave: 'triangle', freq: f, to: f * (i % 2 ? 0.88 : 1.1), length, at, attack: 0.015, gain: 0.12, flutter: [14, 0.3] },
      { wave: 'sine', freq: f * 2.7, to: f * (i % 2 ? 2.3 : 3), length: length * 0.8, at, attack: 0.02, gain: 0.035 },
    ];
    at += length + 0.02;
    return made;
  });
}
for (let voice = 0; voice < VILLAGER_VOICES; voice++) {
  for (let way = 0; way < VILLAGER_WAYS; way++) registerSound(`villager_voice_${voice}_${way}`, { layers: babble(voice, way), gap: 0.5, far: 20, vary: 0.04 });
}

// ---------- looks ----------

/** A short cape over the shoulders with a clasp, so that they are told from players. */
const cape = (look: Look) => (s: Shape): void => {
  const colour = new THREE.Color(LOOK_PARTS.colour[look.extra].colour);
  const dark = colour.clone().multiplyScalar(0.75);
  s.turned('body', 0, 0, [[0.945, 0.13, dark], [0.925, 0.215, colour], [0.86, 0.27, colour], [0.76, 0.3, colour], [0.72, 0.305, dark], [0.715, 0.27, dark]], { deep: 0.9, fine: 30, ripple: (a, y) => 1 + 0.035 * Math.sin(a * 9) * (0.95 - y) * 3 });
  s.egg('body', [0, 0.885, -0.235], [0.034, 0.034, 0.02], new THREE.Color(0xe8b84b), { fine: 10 });
};

interface Bubble { text: string; until: number }
const said = new Map<string, Bubble>();
const LASTS = 6000;

/** What is said, on as many lines as it takes. */
function bubble(name: string, text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (bold: boolean) => `${bold ? 'bold ' : ''}34px system-ui, sans-serif`;
  ctx.font = font(false);
  const rows: string[] = [];
  for (const word of text.split(' ')) {
    const more = rows.length ? `${rows.at(-1)} ${word}` : word;
    if (rows.length && ctx.measureText(more).width <= 420) rows[rows.length - 1] = more;
    else rows.push(word);
  }
  ctx.font = font(true);
  const wide = Math.max(ctx.measureText(name).width, ...rows.map((r) => { ctx.font = font(false); return ctx.measureText(r).width; }));
  canvas.width = Math.ceil(wide) + 40;
  canvas.height = 44 * (rows.length + 1) + 24;
  ctx.fillStyle = 'rgba(255, 250, 238, 0.95)';
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 22);
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  [name, ...rows].forEach((row, i) => {
    ctx.font = font(i === 0);
    ctx.fillStyle = i === 0 ? '#8a4a2f' : '#2a2430';
    ctx.fillText(row, canvas.width / 2, 34 + i * 44);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false }));
  const unit = 0.0042;
  sprite.scale.set(canvas.width * unit, canvas.height * unit, 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 10;
  return sprite;
}

registerEntityModel(VILLAGER, (entity) => {
  const index = Number(entity.state.look ?? 0) % VILLAGER_LOOKS.length;
  const look = readLook(VILLAGER_LOOKS[index]);
  const person = new Person(look, { name: `villager-${index}`, colours: coloursOf(look), more: cape(look) });
  const object = new THREE.Group();
  object.add(person.root);
  let tag: THREE.Sprite | undefined;
  let shown: Bubble | undefined;
  const drop = () => {
    if (!tag) return;
    object.remove(tag);
    tag.material.map?.dispose();
    tag.material.dispose();
    tag = undefined;
  };
  return {
    object,
    dispose() { drop(); person.dispose(); said.delete(entity.id); },
    update(view, dt, { speed }) {
      person.live(dt, { speed });
      const now = said.get(view.id);
      if (now !== shown) {
        drop();
        shown = now;
        if (now) {
          tag = bubble(String(view.state.name ?? ''), now.text);
          tag.position.y = 2.05;
          object.add(tag);
        }
      }
      if (now && performance.now() > now.until) said.delete(view.id);
    },
  };
});

registerServerMessage('villagers:say', (game, data: { id: string; text: string; voice: number; way: number }) => {
  const entity = game.entities.get(data.id);
  if (!entity) return;
  said.set(data.id, { text: data.text, until: performance.now() + LASTS });
  play(`villager_voice_${data.voice}_${data.way}`, { at: entity.pos });
});
