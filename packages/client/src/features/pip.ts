/** Pip on this screen: the player's own switches for it, its part in fights, and other players' Pips while they help. */
import { EYE_HEIGHT, entityKind, type Vec3 } from '@speech-craft/shared';
import { Avatar } from '../avatar';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { hands } from '../remote';
import type { Settings } from '../settings';

let mine: Avatar | undefined;
let game: ClientGame | undefined;
let prefs = { fights: true, shown: true };
/** What each player's Pip is after, by player id. */
const targets = new Map<string, string>();
/** Other players' Pips, drawn only while they are helping, and a moment after to fly back. */
const others = new Map<string, { pip: Avatar; idle: number }>();

/** Takes on the player's options, at the start and whenever one changes. */
export function setPipOptions(settings: Settings, avatar: Avatar): void {
  mine = avatar;
  avatar.look = settings.pipLook;
  prefs = { fights: settings.pipFights, shown: settings.avatar };
  game?.tell('pip:options', prefs);
}

function foe(g: ClientGame, player: string): { at: Vec3 } | null {
  const entity = g.entities.get(targets.get(player) ?? '');
  if (!entity) return null;
  return { at: [entity.pos[0], entity.pos[1] + (entityKind(entity.kind)?.height ?? 1) * 0.6, entity.pos[2]] };
}

registerServerMessage('pip:aim', (_game, data: { id: string; target: string | null }) => {
  if (data.target) targets.set(data.id, data.target);
  else targets.delete(data.id);
});

registerServerMessage('pip:strike', (g, data: { id: string; target: string }) => {
  targets.set(data.id, data.target);
  const pip = data.id === g.me.id ? mine : others.get(data.id)?.pip;
  if (pip) { pip.fighting = foe(g, data.id); pip.strike(); }
});

registerClientFeature({
  id: 'pip',
  entered(g) {
    game = g;
    targets.clear();
    g.tell('pip:options', prefs);
  },
  frame(g, dt) {
    if (mine) mine.fighting = foe(g, g.me.id);
    for (const id of targets.keys()) {
      if (id !== g.me.id && !others.has(id) && hands.has(id)) others.set(id, { pip: new Avatar(g.scene), idle: 0 });
    }
    for (const [id, other] of others) {
      // The hand hangs on the player's figure.
      const figure = hands.get(id)?.parent;
      other.pip.fighting = foe(g, id);
      other.idle = other.pip.fighting ? 0 : other.idle + dt;
      if (!figure || other.idle > 1.5) {
        other.pip.dispose();
        others.delete(id);
        continue;
      }
      other.pip.visible = prefs.shown;
      const eye = figure.position.clone();
      eye.y += EYE_HEIGHT;
      other.pip.update(dt, eye, figure.rotation.y);
    }
  },
});
