/**
 * Weapons and what others see in your hand. How hard a swing hits and the bow are decided here; the client only says
 * what it is doing.
 */
import {
  ARROW, ARROW_GRAVITY, KINDS, LEVELS, MIN_DRAW, blockItem, bowShot, forwardFromYaw, isBlockId, itemDef, swingDamage, upgradedId, weaponShare,
  type HandKind, type Vec3,
} from '@speech-craft/shared';
import { timeName } from '../context';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { bagOf, sendBag, takeItems } from '../inventory';
import { launch, registerProjectile } from '../projectiles';
import { hittable } from './friendly-fire';
import { heldSlot, wear } from './survival';

export type Act = '' | 'dig' | 'draw';
interface Hand {
  act: Act;
  /** The creative hotbar's block. */
  block: number;
  drawn?: { slot: number; at: number };
  swung: number;
  /** What the others were last told. */
  shown: { item: string; act: Act };
}
const hands = new WeakMap<GamePlayer, Hand>();
function handOf(player: GamePlayer): Hand {
  let hand = hands.get(player);
  if (!hand) hands.set(player, (hand = { act: '', block: 0, swung: -Infinity, shown: { item: '', act: '' } }));
  return hand;
}

const survival = (game: Game) => game.settings.mode === 'survival';
const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const others = (game: Game, player: GamePlayer) => game.players.filter((p) => p !== player);
/** The survival item in hand, always read from the server's own copy of the bag. */
const inHand = (game: Game, player: GamePlayer) => bagOf(game, player)[heldSlot(player)]?.item ?? '';

function stop(hand: Hand): void {
  hand.act = '';
  hand.drawn = undefined;
}

registerProjectile(ARROW);

// Developer: one tool of each level on the ground in front, of a kind picked at random.
registerClientMessage('tools:drop_upgrades', (game, player) => {
  const kinds = Object.keys(KINDS) as HandKind[];
  const [fx, fz] = forwardFromYaw(player.yaw);
  for (const level of LEVELS) {
    const item = upgradedId('stone', kinds[Math.floor(Math.random() * kinds.length)], level);
    const side = level - 2.5;
    dropItem(game, [player.pos[0] + fx * 3 - fz * side, player.pos[1] + 0.5, player.pos[2] + fz * 3 + fx * side], { item, count: 1 });
  }
}, { host: true });

registerClientMessage('tools:act', (_game, player, data) => {
  const { act } = object(data);
  const hand = handOf(player);
  stop(hand);
  if (act === 'dig' && !player.vitals.dead) hand.act = 'dig';
});

registerClientMessage('tools:show', (game, player, data) => {
  const { block } = object(data);
  if (!survival(game) && isBlockId(block)) handOf(player).block = block;
});

registerClientMessage('tools:draw', (game, player) => {
  if (!survival(game) || player.vitals.dead || inHand(game, player) !== 'bow') return;
  const hand = handOf(player);
  hand.act = 'draw';
  hand.drawn = { slot: heldSlot(player), at: Date.now() };
});

registerClientMessage('tools:shoot', (game, player, data) => {
  const { yaw, pitch } = object(data);
  const hand = handOf(player);
  const { drawn } = hand;
  stop(hand);
  if (!drawn || !survival(game) || player.vitals.dead || drawn.slot !== heldSlot(player) || inHand(game, player) !== 'bow') return;
  if (typeof yaw !== 'number' || typeof pitch !== 'number' || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
  // A little extra, because messages don't all take as long.
  const seconds = (Date.now() - drawn.at) / 1000 + 0.05;
  const bag = bagOf(game, player);
  if (seconds < MIN_DRAW || !takeItems(bag, 'arrow', 1)) return;
  const { speed, damage } = bowShot(seconds);
  const up = Math.max(-1.55, Math.min(1.55, pitch));
  const dir: Vec3 = [-Math.sin(yaw) * Math.cos(up), Math.sin(up), -Math.cos(yaw) * Math.cos(up)];
  const eye = game.eyes(player);
  const shot = launch(game, ARROW, [eye[0], eye[1] - 0.12, eye[2]], dir.map((v) => v * speed) as Vec3, {
    damage, by: { player, cause: `${player.name}'s arrow` }, gravity: ARROW_GRAVITY, pickup: 'arrow', playerBody: (g, other) => hittable(g, player, other),
  });
  if (shot) wear(game, player);
  sendBag(game, player);
});

registerSystem({
  id: 'tools',
  // Runs after survival's, which gives the damage of what is in hand.
  playerAttacks(game, player, entity, amount) {
    for (const other of others(game, player)) game.tell('tools:swing', { id: player.id }, other);
    if (!survival(game)) return;
    const hand = handOf(player);
    const since = game.clock - hand.swung;
    hand.swung = game.clock;
    const night = entity?.faction === 'hostile' && timeName(game.state.time) === 'night';
    const tool = itemDef(inHand(game, player))?.tool;
    const extra = night ? tool?.nightDamage ?? 0 : 0;
    // Ticks are coarse, so allow one.
    const full = swingDamage(amount + extra, since + 1 / 15, tool);
    // Monsters shrug off what isn't a weapon.
    return entity?.faction === 'hostile' ? Math.max(0.1, Math.round(full * weaponShare(tool) * 100) / 100) : full;
  },
  edited(game, player) {
    // Creative breaks and places at a click.
    if (!survival(game)) for (const other of others(game, player)) game.tell('tools:swing', { id: player.id }, other);
  },
  playerJoined(game, player) {
    for (const other of others(game, player)) {
      const { item, act } = handOf(other).shown;
      if (item) game.tell('tools:held', { id: other.id, item, act }, player);
    }
  },
  playerDied(_game, player) { stop(handOf(player)); },
  settingsChanged(game, before) {
    if (before.mode !== game.settings.mode) for (const player of game.players) stop(handOf(player));
  },
  tick(game) {
    for (const player of game.players) {
      const hand = handOf(player);
      const item = survival(game) ? inHand(game, player) : (hand.block && blockItem(hand.block)) || '';
      if (hand.act === 'draw' && item !== 'bow') stop(hand);
      if (item === hand.shown.item && hand.act === hand.shown.act) continue;
      hand.shown = { item, act: hand.act };
      for (const other of others(game, player)) game.tell('tools:held', { id: player.id, ...hand.shown }, other);
    }
  },
});
