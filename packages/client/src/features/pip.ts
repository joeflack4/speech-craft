/** Pip on this screen: the player's own switches for it, its part in fights, and other players' Pips. */
import { entityKind, type Vec3 } from '@speech-craft/shared';
import type { Avatar } from '../avatar';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { OtherPips, type PipLook } from '../other-pips';
import type { Settings } from '../settings';

let mine: Avatar | undefined;
let game: ClientGame | undefined;
let prefs: { fights: boolean; shown: boolean; look: PipLook } = { fights: true, shown: true, look: 'lantern' };
let showOthers = true;
/** What each player's Pip is after, by player id. */
const targets = new Map<string, string>();
const others = new OtherPips();

/** Takes on the player's options, at the start and whenever one changes. */
export function setPipOptions(settings: Settings, avatar: Avatar): void {
  mine = avatar;
  avatar.look = settings.pipLook;
  prefs = { fights: settings.pipFights, shown: settings.avatar, look: settings.pipLook };
  showOthers = settings.otherPips;
  game?.tell('pip:options', prefs);
}

function foe(g: ClientGame, player: string): { at: Vec3 } | null {
  const entity = g.entities.get(targets.get(player) ?? '');
  if (!entity) return null;
  return { at: [entity.pos[0], entity.pos[1] + (entityKind(entity.kind)?.height ?? 1) * 0.6, entity.pos[2]] };
}

/** A player's Pip, if it is here to be seen. */
export const pipAvatar = (player: string, me: string): Avatar | undefined => (player === me ? mine : others.get(player));
export const pipFighting = (player: string): boolean => targets.has(player);

registerServerMessage('pip:aim', (_game, data: { id: string; target: string | null }) => {
  if (data.target) targets.set(data.id, data.target);
  else targets.delete(data.id);
});

registerServerMessage('pip:strike', (g, data: { id: string; target: string }) => {
  targets.set(data.id, data.target);
  const pip = data.id === g.me.id ? mine : others.get(data.id);
  if (pip) { pip.fighting = foe(g, data.id); pip.strike(); }
});

registerServerMessage('pip:look', (g, data: { id: string; look: PipLook | null }) => {
  if (data.id !== g.me.id) others.look(data.id, data.look);
});

registerServerMessage('pip:point', (_game, data: { id: string; at: Vec3 }) => others.point(data.id, data.at));

registerClientFeature({
  id: 'pip',
  entered(g) {
    game = g;
    targets.clear();
    others.clear(g.batch);
    g.tell('pip:options', prefs);
  },
  frame(g, dt) {
    if (mine) mine.fighting = foe(g, g.me.id);
    others.update(dt, g.scene, g.batch, g.world, g.player.pos, showOthers, (id) => foe(g, id));
  },
});
