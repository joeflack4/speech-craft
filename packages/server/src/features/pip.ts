/**
 * Pip in the game: fighting beside the player and crafting for them. The server decides all of it.
 * Its own things are in pip-gear.ts, and its hearts, when it can get hurt, in pip-hearts.ts.
 */
import {
  B, PIP_CRAFT_REACH, PIP_FIGHT, PIP_WEAPON_SHARE, blockName, bookRecipes, catalogueFor, creature, itemDef, rayToEntity,
  type ActionSpec, type Candidate, type Vec3, unturned,
} from '@speech-craft/shared';
import { timeName, type TurnContext } from '../context';
import type { Entity, Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { bagOf, sendBag, type Slots } from '../inventory';
import { addLimits, type Limits } from '../limits';
import { amount, missingWords, planCraft, type Plan } from '../pip-craft';
import { listed, name, source } from '../recipe-help';
import { gearWords, type GearWords } from '../pip-words';
import { animalAct, animalCandidates } from './animals';
import { findPlace } from './find';
import { fighterOf, willing, type Fighter } from './pip-fighter';
import { asleep, gearByWords, gearIds, wearPip } from './pip-gear';
import { drawToPip } from './pip-hearts';
import { heldSlot } from './survival';

/** Whose last request was something that can't be undone, so that "undo" doesn't reach past it. By name. */
const lasting = (game: Game) => game.scratch('pip-lasting', () => ({ now: new Map<string, string>() })).now;

// ---------- fighting ----------

const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hostile = (e: Entity) => e.faction === 'hostile' && !e.def.flies && !e.def.item && !e.def.planted && e.hp > 0;
const inSight = (game: Game, player: GamePlayer, e: Entity) => game.canSee(game.eyes(player), game.eyes(e));
/** Close enough that the player could reach it soon. */
const fair = (game: Game, player: GamePlayer, e: Entity | undefined): e is Entity =>
  !!e && game.entity(e.id) === e && hostile(e) && apart(player.pos, e.pos) <= PIP_FIGHT.reach && inSight(game, player, e);
const nearest = (game: Game, player: GamePlayer, match: (e: Entity) => boolean = () => true) =>
  game.nearestEntity(player.pos, 'hostile', PIP_FIGHT.reach, (e) => match(e) && fair(game, player, e));
const called = (e: Entity) => e.def.name.toLowerCase();

/**
 * A share of what the player's own hit would be with what is in their hand. With a sword of its own, a bigger share of
 * that sword's, if that is more.
 */
export function strength(game: Game, player: GamePlayer, target: Entity): number {
  const item = game.settings.mode === 'survival' ? bagOf(game, player)[heldSlot(player)]?.item : undefined;
  const night = target.faction === 'hostile' && timeName(game.state.time) === 'night';
  const damage = (id: string | undefined, bare: number) => {
    const tool = id ? itemDef(id)?.tool : undefined;
    return (tool?.damage ?? bare) + (night ? tool?.nightDamage ?? 0 : 0);
  };
  return Math.max(PIP_FIGHT.least, damage(item, 2) * PIP_FIGHT.share, damage(gearIds(game, player)[0], 0) * PIP_WEAPON_SHARE);
}

function aim(game: Game, player: GamePlayer, f: Fighter, target?: Entity): void {
  if (f.told === target?.id) return;
  f.told = target?.id;
  game.tell('pip:aim', { id: player.id, target: target?.id ?? null });
}

function fight(game: Game, player: GamePlayer): void {
  const f = fighterOf(player);
  let target: Entity | undefined;
  if (!player.vitals.dead && willing(f) && !f.stopped && !asleep(game, player)) {
    const current = f.target ? game.entity(f.target) : undefined;
    target = fair(game, player, current) ? current : f.guard ? nearest(game, player) : undefined;
  }
  f.target = target?.id;
  if (target && f.told !== target.id) f.readyAt = Math.max(f.readyAt, game.clock + PIP_FIGHT.first);
  aim(game, player, f, target);
  if (!target || game.clock < f.readyAt) return;
  f.readyAt = game.clock + PIP_FIGHT.every;
  game.tell('pip:strike', { id: player.id, target: target.id });
  // It counts as the player's, without turning the creature round, stopping its blow or shoving it: Pip is no shield.
  game.damageEntity(target, strength(game, player, target), { player, pip: true });
  // Its sword wears half as fast as a player's.
  if (game.settings.mode === 'survival' && gearIds(game, player)[0] && (f.swings = (f.swings ?? 0) + 1) % 2 === 0) wearPip(game, player, 0);
  drawToPip(game, player, target);
}

registerClientMessage('pip:options', (game, player, data) => {
  const { fights, shown, look } = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const f = fighterOf(player);
  if (typeof fights === 'boolean') f.fights = fights;
  if (typeof shown === 'boolean') f.shown = shown;
  if (look === 'lantern' || look === 'friend') f.look = look;
  // Where it is follows from where the player is, so only this has to be sent.
  const seenAs = f.shown && f.look ? f.look : null;
  if (seenAs === (f.seenAs ?? null)) return;
  f.seenAs = seenAs;
  game.tell('pip:look', { id: player.id, look: seenAs });
});

/** Shows the others where this player's Pip has just made something. No words go with it. */
export function pointOut(game: Game, player: GamePlayer, results: readonly { ok: boolean; action: string; position?: Vec3 }[]): void {
  const at = [...results].reverse().find((r) => r.ok && r.position && !r.action.startsWith('find_'))?.position;
  if (at) for (const other of game.players) if (other !== player) game.tell('pip:point', { id: player.id, at }, other);
}

registerSystem({
  id: 'pip',
  tick(game) { for (const player of game.players) fight(game, player); },
  playerAttacks(game, player, entity) {
    if (entity && hostile(entity) && fair(game, player, entity)) fighterOf(player).target = entity.id;
  },
  playerHurt(game, player, _amount, cause) {
    const f = fighterOf(player);
    // Only a creature's blow or shot: not a fall or an empty tummy.
    const by = creature(cause.replace(/^a /, ''));
    if (by && !fair(game, player, f.target ? game.entity(f.target) : undefined)) f.target = (nearest(game, player, (e) => e.kind === by.kind) ?? nearest(game, player))?.id;
  },
  playerDied(_game, player) { Object.assign(fighterOf(player), { guard: false, target: undefined }); },
  playerJoined(game, player) {
    for (const other of game.players) {
      const { told, seenAs } = fighterOf(other);
      if (other === player) continue;
      if (seenAs) game.tell('pip:look', { id: other.id, look: seenAs }, player);
      if (told) game.tell('pip:aim', { id: other.id, target: told }, player);
    }
  },
});

type Done = { ok: boolean; message: string; give?: number; position?: Vec3 };
const yes = (message: string, give?: number): Done => ({ ok: true, message, ...(give === undefined ? {} : { give }) });
const no = (message: string): Done => ({ ok: false, message });

function attack(game: Game, player: GamePlayer, wanted: string | null, ctx: TurnContext): Done {
  const f = fighterOf(player);
  if (wanted?.startsWith('foe:player:')) return no(`${ctx.pip!.foes.get(wanted)} is a friend! I only fight creatures`);
  if (wanted?.startsWith('foe:animal:')) return no('I never hurt animals. I only fight creatures');
  if (wanted?.startsWith('foe:thing:')) return no(`I only fight creatures, so I won't hit the ${ctx.pip!.foes.get(wanted)}`);
  if (!f.fights) return no('"Pip helps in fights" is switched off. You can turn it on in the menu');
  if (!f.shown) return no("I'm hiding. Press H so I can come out and help");
  const named = wanted ? game.entity(wanted) : undefined;
  if (wanted && !named) return no("That one isn't here any more");
  if (named && apart(player.pos, named.pos) > PIP_FIGHT.reach) return no(`That ${called(named)} is too far away. I stay close to you`);
  if (named && !inSight(game, player, named)) return no(`I can't get to that ${called(named)} from here`);
  const target = named ?? nearest(game, player);
  Object.assign(f, { stopped: false, guard: !named, target: target?.id });
  if (asleep(game, player)) return no("Zzz... I'm still sleepy. Give me something to eat, or let me rest a moment");
  if (named) return yes(`I'm helping you fight the ${called(named)}`);
  return yes(target ? `I'll protect you from the ${called(target)}` : "I don't see any creatures close by, so I'll keep watch");
}

function stop(player: GamePlayer): Done {
  Object.assign(fighterOf(player), { stopped: true, guard: false, target: undefined });
  return yes('I stopped fighting, until you ask me again');
}

// ---------- crafting ----------

const BENCHES: Record<number, string> = { [B.workbench]: 'workbench', [B.furnace]: 'furnace' };
/** The places for making things that are close to a player. */
function placesBy(game: Game, player: GamePlayer): Set<string> {
  const found = new Set<string>();
  const [px, py, pz] = player.pos;
  const r = PIP_CRAFT_REACH;
  for (let x = Math.floor(px - r); x <= px + r; x++) {
    for (let y = Math.floor(py - r); y <= py + r; y++) {
      for (let z = Math.floor(pz - r); z <= pz + r; z++) {
        const place = BENCHES[unturned(game.getBlock(x, y, z))];
        if (place && Math.hypot(x + 0.5 - px, y - py, z + 0.5 - pz) <= r) found.add(place);
      }
    }
  }
  return found;
}
const envOf = (game: Game, player: GamePlayer) => ({ recipes: bookRecipes(game.settings), places: placesBy(game, player) });

/** What making this from the bag would leave in it, and what to call it, or null if it can't be made now. */
export function couldCraft(game: Game, player: GamePlayer, item: string, count: number): { bag: Slots; what: string } | null {
  const plan = planCraft(envOf(game, player), bagOf(game, player), item, count);
  return plan.ok ? { bag: plan.bag, what: amount(plan.item, plan.count) } : null;
}

/** Makes it in `bag`, a copy, to see what a build would then have to work with. */
export function craftInto(game: Game, player: GamePlayer, bag: Slots, item: string, count: number): boolean {
  const plan = planCraft(envOf(game, player), bag, item, count);
  if (plan.ok) bag.splice(0, bag.length, ...plan.bag);
  return plan.ok;
}

/** Why a plan didn't work, to say after "you need" or alone. */
function short(game: Game, plan: Plan & { ok: false }): { needs: string } | { other: string } {
  const recipes = bookRecipes(game.settings).filter((r) => r.output.item === plan.item);
  // Ores and the like are dug up, not made.
  if (recipes.every((r) => r.id.endsWith('_from_block'))) return { other: source(plan.item, recipes)?.replace(/\.$/, '') ?? "that can't be made" };
  const needs = missingWords(plan.missing);
  return needs ? { needs } : { other: 'your bag is too full' };
}

function craft(game: Game, player: GamePlayer, item: string, count: number): Done {
  if (game.settings.mode !== 'survival') {
    const block = itemDef(item)?.block;
    if (block === undefined) return yes('In creative everything is free already, so there is nothing to make. Just build!');
    return yes(`In creative everything is free already. I put ${blockName(block).toLowerCase()} in your hand`, block);
  }
  if (player.vitals.dead) return no("I can't make things while you are out of hearts");
  const bag = bagOf(game, player);
  const plan = planCraft(envOf(game, player), bag, item, count);
  if (!plan.ok) {
    const why = short(game, plan);
    return no('needs' in why ? `To make ${amount(plan.item, count)} I need ${why.needs}` : why.other);
  }
  bag.splice(0, bag.length, ...plan.bag);
  sendBag(game, player);
  const steps = plan.steps.map((step) => name(step, 2));
  return yes(`I made ${amount(plan.item, plan.count)} for your bag${steps.length ? `, making ${listed(steps)} on the way` : ''}`);
}

addLimits((game, player): Limits => {
  const why: Record<string, string> = {};
  if (game.settings.mode !== 'survival') return {};
  const env = envOf(game, player);
  const bag = bagOf(game, player);
  const spec = catalogueFor(game.settings).find((a) => a.id === 'craft_item')!.params.item;
  for (const { id } of spec.kind === 'choice' ? spec.options : []) {
    const plan = planCraft(env, bag, id, 1);
    if (plan.ok) continue;
    const reason = short(game, plan);
    why[id] = 'needs' in reason ? `you need ${reason.needs}` : reason.other;
  }
  return { 'craft_item.item': why };
});

// ---------- its own things ----------

/** A request about its things, noted so that "undo" doesn't reach past it. */
export function gearRequest(game: Game, player: GamePlayer, words: GearWords): Done {
  const done = gearByWords(game, player, words);
  if (done.ok) lasting(game).set(player.name, 'giving things');
  return done;
}

/** What was asked, filled in from the words themselves where the helper left it open. */
function gear(game: Game, player: GamePlayer, params: Record<string, string | number | boolean | null>, ctx: TurnContext): Done {
  const heard = gearWords(ctx.said ?? '');
  const pick = (key: keyof GearWords, open: string) => (params[key] && params[key] !== open ? String(params[key]) : heard?.[key] ?? open);
  return gearRequest(game, player, { do: pick('do', 'take') as GearWords['do'], thing: pick('thing', 'this'), material: pick('material', 'any') });
}

// ---------- one request ----------

export interface PipTurn {
  catalogue: ActionSpec[];
  /** Candidates that aren't creatures, by id, with their names. */
  foes: Map<string, string>;
  act(action: string, params: Record<string, string | number | boolean | null>): Done;
  /** Why "undo" or "redo" can't be done just now, or null. Says it once. */
  refuseUndo(): string | null;
  /** Something that can be undone was done. */
  moved(): void;
}

const VIOLENT = /\b(attack|fight|hit|kill|hurt|punch|zap)\w*/i;

/** Adds to what the player sees what can be fought, and gives the turn Pip's own actions. */
export function pipTurn(game: Game, player: GamePlayer, ctx: TurnContext, text: string): TurnContext {
  const { view } = ctx;
  const eye: Vec3 = [view.pos[0], view.pos[1] + 1.62, view.pos[2]];
  const dir: Vec3 = [-Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), -Math.cos(view.yaw) * Math.cos(view.pitch)];
  const near = game.entities.filter((e) => hostile(e) && apart(player.pos, e.pos) <= PIP_FIGHT.hear)
    .sort((a, b) => apart(player.pos, a.pos) - apart(player.pos, b.pos)).slice(0, 8);
  const pointed = near.map((e) => ({ e, d: rayToEntity(e, eye, dir) })).filter((x) => x.d !== null && inSight(game, player, x.e)).sort((a, b) => a.d! - b.d!)[0]?.e;
  // Without a position, so that Pip doesn't fly off to "work" at a creature.
  const add = (c: Candidate) => ctx.candidates.push(c);
  for (const e of near) {
    const d = Math.round(apart(player.pos, e.pos));
    add({ id: e.id, refType: 'creature', label: `a ${called(e)}, ${d} blocks away`, distance: d, focused: e === pointed });
  }
  const animals = animalCandidates(game, player, text);
  animals.forEach(add);
  const foes = new Map<string, string>();
  // So that "attack the house" is understood, and refused. Only then: these would get in the way of building.
  if (VIOLENT.test(text)) {
    for (const other of game.players) {
      if (other === player) continue;
      // This can go to a model, so a name is only in it if the message has it already.
      const named = text.toLowerCase().includes(other.name.toLowerCase());
      foes.set(`foe:player:${other.id}`, named ? other.name : 'That');
      add({ id: `foe:player:${other.id}`, refType: 'creature', label: named ? `${other.name}, a player` : 'another player' });
    }
    for (const a of animals) add({ id: `foe:animal:${a.id}`, refType: 'creature', label: a.label });
    for (const [id, o] of ctx.objects) {
      foes.set(`foe:thing:${id}`, o.name);
      add({ id: `foe:thing:${id}`, refType: 'creature', label: `the ${o.name}`, focused: !pointed && !!ctx.candidates.find((c) => c.id === id)?.focused });
    }
  }
  ctx.said = text;
  ctx.pip = {
    catalogue: catalogueFor(game.settings), foes,
    act(action, params) {
      if (action === 'bring_animal' || action === 'find_animal') return animalAct(game, player, action, params.animal === null ? null : String(params.animal));
      if (action === 'find_place') return findPlace(game, player, String(params.place));
      if (action === 'pip_gear') return gear(game, player, params, ctx);
      const done = action === 'craft_item' ? craft(game, player, String(params.item), Number(params.count))
        : action === 'attack' ? attack(game, player, params.target === null ? null : String(params.target), ctx) : stop(player);
      if (done.ok) lasting(game).set(player.name, action === 'craft_item' ? 'crafting' : 'fighting');
      return done;
    },
    refuseUndo() {
      const what = lasting(game).get(player.name);
      if (!what) return null;
      lasting(game).delete(player.name);
      return `I can't undo ${what}. Ask me again if you want me to take back my building before that`;
    },
    moved: () => { lasting(game).delete(player.name); },
  };
  return ctx;
}
