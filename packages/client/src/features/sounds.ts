/**
 * When each sound plays, worked out from what the game already knows: the server's messages, your own movement and the
 * mouse. It also shows on screen the warnings that come from out of view, so that nothing is told by sound alone.
 */
import { isFlow, isWet,
  ARROW, B, BLOCKS, HEIGHT, PUFF, bookRecipes, creature, digSeconds, entityKind, grows, itemDef, knowsRecipe, plant, raycast, seaLevel,
  type ServerMessage, type Stack, type Vec3, unturned,
} from '@speech-craft/shared';
import { registerClientFeature, type ClientGame } from '../hooks';
import { people } from '../remote';
import { materialOf } from '../sound-recipes';
import { asked, play, renderSound, setEars, soundNames } from '../sounds';

const now = () => performance.now() / 1000;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const middle = ([x, y, z]: Vec3): Vec3 => [x + 0.5, y + 0.5, z + 0.5];
const blockAt = (game: ClientGame, [x, y, z]: Vec3, up = 0) => game.world.getBlock(Math.floor(x), Math.floor(y + up), Math.floor(z));
const block = (game: ClientGame, kind: string, material: number, options?: { at?: Vec3; volume?: number }) => {
  const m = materialOf(material);
  if (m) play(`${kind}_${m}`, options);
};

// ---------- blocks that change ----------

/** Cells you changed yourself a moment ago, so that the server's answer makes no second sound. */
const mine = new Map<string, number>();

function changed(game: ClientGame, edits: readonly (readonly [number, number, number, number])[], source: 'player' | 'agent', own: boolean): void {
  if (source === 'agent') {
    const [x, y, z] = edits[0] ?? [];
    if (edits.length) play('pip_build', { at: middle([x, y, z]) });
    return;
  }
  // Many at once is a repair or the like, which has a sound of its own.
  if (edits.length > 6) return;
  for (const [x, y, z, next] of edits) {
    const old = game.world.getBlock(x, y, z);
    // Water running and drying makes no sound of its own.
    if (old === next || grows(old, next) || isFlow(next) || (isFlow(old) && next === B.air)) continue;
    const key = `${x},${y},${z}`;
    if (own) mine.set(key, now());
    else if (now() - (mine.get(key) ?? -9) < 1.5) continue;
    const at = middle([x, y, z]);
    const [a, b] = [BLOCKS[old]?.shape, BLOCKS[next]?.shape];
    if (a && b && a.family === b.family && a.open !== b.open) play(`${a.family}_${b.open ? 'open' : 'close'}`, { at });
    else if (unturned(next) === B.furnace_lit) play('furnace_light', { at });
    else if (unturned(old) === B.furnace_lit && unturned(next) === B.furnace) continue;
    else if (next === B.water) play('splash_in', { at, volume: 0.6 });
    else if (next === B.air) block(game, 'break', old, { at });
    else block(game, 'place', next, { at });
  }
}

// ---------- your bag ----------

let bag: (Stack | null)[] | null = null;
let seen: Set<string> | null = null;
const counts = (slots: (Stack | null)[]) => slots.reduce((all, s) => (s ? all.set(s.item, (all.get(s.item) ?? 0) + s.count) : all), new Map<string, number>());

function bagChanged(game: ClientGame, data: { slots: (Stack | null)[]; seen: string[] }): void {
  const [before, known] = [bag, seen];
  bag = data.slots.map((s) => (s ? { ...s } : null));
  seen = new Set(data.seen);
  if (!before || !known) return;
  before.forEach((old, i) => {
    const tool = old && itemDef(old.item)?.tool;
    if (!old || !tool) return;
    const used = old.used ?? 0, next = bag![i];
    const worn = tool.uses - Math.ceil(tool.uses / 10);
    if (used >= tool.uses - 1 && next?.item !== old.item) play('tool_broke');
    else if (next?.item === old.item && used < worn && (next.used ?? 0) >= worn) play('tool_worn');
  });
  const [had, has] = [counts(before), counts(bag)];
  const lost = [...had].filter(([item, n]) => (has.get(item) ?? 0) < n).map(([item]) => item);
  const gained = [...has].some(([item, n]) => n > (had.get(item) ?? 0));
  if (gained) play(lost.length && game.panelOpen ? 'craft' : 'pickup');
  else if (!game.panelOpen && !game.me.vitals.dead && lost.length === 1 && itemDef(lost[0])?.food) play('eat');
  if (bookRecipes(game.settings).some((r) => knowsRecipe(r, seen!) && !knowsRecipe(r, known))) play('new_recipe');
}

// ---------- warnings from out of view ----------

/** Cracking blocks and winding-up creatures, until when. */
const dangers = new Map<string, { at: Vec3; until: number; mark: string }>();
const marks: HTMLElement[] = [];

/** A mark at the edge of the screen, toward each danger that is behind or off to a side. */
function pointOut(game: ClientGame): void {
  const { pos, yaw } = game.player;
  let shown = 0;
  for (const [key, d] of dangers) {
    if (d.until < now()) { dangers.delete(key); continue; }
    const [dx, dz] = [d.at[0] - pos[0], d.at[2] - pos[2]];
    const angle = Math.atan2(dx * Math.cos(yaw) - dz * Math.sin(yaw), -dx * Math.sin(yaw) - dz * Math.cos(yaw));
    if (Math.abs(angle) < 0.75 || Math.hypot(dx, dz) > 32 || shown >= 4 || game.menuOpen || game.panelOpen) continue;
    const el = (marks[shown] ??= (() => {
      const made = document.createElement('div');
      made.setAttribute('aria-hidden', 'true');
      made.style.cssText = 'transform:translate(-50%,-50%);width:38px;height:38px;line-height:34px;text-align:center;border-radius:50%;border:2px solid #1f2544;background:#ffd23c;color:#1f2544;font-weight:800;font-size:22px;pointer-events:none';
      document.getElementById('hud')!.append(made);
      return made;
    })());
    el.textContent = d.mark;
    el.style.left = `${50 + Math.sin(angle) * 40}%`;
    el.style.top = `${50 - Math.cos(angle) * 28}%`;
    el.hidden = false;
    shown++;
  }
  for (let i = shown; i < marks.length; i++) marks[i].hidden = true;
}

// ---------- the server's news ----------

let viewing = '';
let lastSwing = -9;

function news(game: ClientGame, msg: ServerMessage): void {
  switch (msg.type) {
    case 'edits': changed(game, msg.edits, msg.source, false); break;
    case 'entity_spawn':
      for (const e of msg.entities) {
        if (e.kind === ARROW && !e.state.stuck) play('bow_shot', { at: e.pos });
        else if (e.kind === PUFF) play('puff', { at: e.pos });
      }
      break;
    case 'entity_update':
      for (const c of msg.changes) {
        const e = game.entities.get(c.id);
        if (!e || !c.state) continue;
        const at = c.pos ?? e.pos;
        if (e.kind === ARROW && c.state.stuck && !e.state.stuck) play('arrow_land', { at });
        else if (creature(e.kind) && c.state.act === 'wind' && e.state.act !== 'wind') play(`${e.kind}_warn`, { at });
        else if (creature(e.kind) && c.state.act === 'strike' && e.state.act !== 'strike') play(`${e.kind}_attack`, { at });
        else if (plant(e.kind)?.role === 'bites' && c.state.act === 'go' && e.state.act !== 'go') play('pinch', { at });
        else if (plant(e.kind)?.role === 'makes' && Number(c.state.dew ?? 0) > Number(e.state.dew ?? 0)) play('dew', { at });
      }
      break;
    case 'entity_damage': {
      const e = game.entities.get(msg.id);
      if (!e || entityKind(e.kind)?.flies) break;
      // An arrow is still there when its damage arrives. Otherwise, how hard: a quick swing does little, a good tool much.
      if ([...game.entities.values()].some((a) => a.kind === ARROW && !a.state.stuck && flat(a.pos, e.pos) < 4)) play('arrow_hit', { at: e.pos });
      else if (now() - lastSwing < 0.6 && flat(e.pos, game.player.pos) < 7) play(msg.amount <= 2 ? 'hit_light' : msg.amount < 6 ? 'hit' : 'hit_heavy', { at: e.pos });
      if (creature(e.kind) && msg.hp > 0) play(`${e.kind}_hurt`, { at: e.pos });
      break;
    }
    case 'entity_remove':
      for (const id of msg.ids) {
        const e = game.entities.get(id);
        if (e && msg.died && creature(e.kind)) play(`${e.kind}_gone`, { at: e.pos });
        dangers.delete(id);
      }
      break;
    case 'player_damage': {
      const at = people.get(msg.id)?.group.position;
      if (msg.id === game.me.id) play('hurt');
      else if (at) play('hurt', { at: at.toArray() });
      break;
    }
    case 'player_death': if (msg.id === game.me.id) play('fainted'); break;
    case 'player_respawn': if (msg.id === game.me.id) play('revive'); break;
    case 'vitals': {
      const [before, after] = [game.me.vitals.hunger, msg.vitals.hunger];
      if (before !== null && after !== null && before > 6 && after <= 6) play('hungry');
      break;
    }
    case 'world_event': if (msg.name === 'raid' && msg.active && msg.elapsed < 3) play('raid_start'); break;
    case 'agent_event':
      if (msg.requesterId !== game.me.id) break;
      if (msg.stage === 'thinking') play('pip_think');
      else if (msg.stage === 'result' && (msg.emote === 'happy' || msg.emote === 'excited')) play('pip_happy');
      else if (msg.stage === 'result' && (msg.emote === 'sorry' || msg.emote === 'confused')) play('pip_sad');
      break;
    case 'feature': feature(game, msg.name, msg.data as any); break;
  }
}

function feature(game: ClientGame, name: string, data: any): void {
  if (name === 'survival:bag') bagChanged(game, data);
  else if (name === 'containers:view') {
    const kind: string = data?.kind ?? '';
    // Late news of a window that is shut again opens nothing.
    if (!data?.opened && kind !== viewing) return;
    if (kind !== viewing) {
      if (kind === 'chest') play('chest_open');
      else if (kind === 'furnace') play('furnace_open');
      else if (kind === 'workbench') play('place_wood', { volume: 0.5 });
    }
    viewing = kind;
  } else if (name === 'raid:crack') {
    const at = middle(data.at);
    const key = data.at.join(',');
    if (data.stage >= 1) {
      // What gave way, by its kind.
      const family = BLOCKS[data.block]?.shape?.family;
      if (family === 'door' || family === 'gate' || family === 'trapdoor') play('door_break', { at });
      else if (family === 'fence') play('fence_break', { at });
      else { play('raid_break', { at }); block(game, 'break', data.block, { at }); }
    } else if (data.stage > 0) {
      // Each blow, louder as it gets nearer to breaking.
      play('raid_crack', { at, volume: 0.7 + 0.3 * data.stage });
      dangers.set(key, { at, until: now() + 1.5, mark: '⚒' });
    }
    if (data.stage <= 0 || data.stage >= 1) dangers.delete(key);
  } else if (name === 'raid:result') play(data.outcome === 'won' ? 'raid_won' : 'raid_over');
  else if (name === 'raid:hint' && String(data).startsWith('Put back')) play('raid_repair');
}

// ---------- moving, digging and the world around ----------

let last: { pos: Vec3; water: boolean; vy: number; jumps: number; landings: number } | null = null;
let walked = 0;
let climbed = 0;
let swimAt = 0;
let digging = false;
let digAt = 0;

function move(game: ClientGame): void {
  const { player } = game;
  const pos: Vec3 = [...player.pos];
  const water = isWet(blockAt(game, pos, 0.4));
  const step = last ? flat(last.pos, pos) : 0;
  const rise = last ? Math.abs(pos[1] - last.pos[1]) : 0;
  if (last && step < 2 && !player.flying && !game.me.vitals.dead) {
    const ladder = BLOCKS[blockAt(game, pos, 0.01)]?.shape?.family === 'ladder';
    if (water !== last.water) play(water ? 'splash_in' : 'splash_out', { volume: water && last.vy < -8 ? 1 : 0.6 });
    else if (water) {
      if ((step > 0.01 || rise > 0.01) && now() > swimAt) { swimAt = now() + 0.75; play('swim'); }
    } else if (ladder) {
      if ((climbed += rise) > 0.7) { climbed = 0; play('ladder'); }
    } else {
      if (player.jumps > last.jumps) play('jump');
      if (player.landings > last.landings) play('land', { volume: Math.min(1, player.landSpeed / 20) });
      if (player.onGround && (walked += step) > 2) {
        walked = 0;
        block(game, 'step', blockAt(game, pos, -0.1));
      }
    }
  }
  last = { pos, water, vy: player.vel[1], jumps: player.jumps, landings: player.landings };
}

function dig(game: ClientGame): void {
  if (!digging || game.settings.mode !== 'survival' || game.menuOpen || game.panelOpen || now() < digAt) return;
  const hit = raycast(game.world, game.player.eye, game.player.direction, 6, false);
  if (!hit || hit.block[1] <= 1) return;
  const id = game.world.getBlock(...hit.block);
  const held = bag?.[game.selectedSlot];
  if (!Number.isFinite(digSeconds(id, held ? itemDef(held.item) : undefined))) return;
  digAt = now() + 0.26;
  block(game, 'dig', id, { at: middle(hit.block) });
}

const ROCK = new Set([B.stone, B.cobble, B.dirt, B.grass, B.sand, B.mud, B.moss_grass, B.litter, B.coal_ore, B.iron_ore, B.diamond_ore, B.lanternstone_ore, B.breezestone_ore]);
/** Three or more of the land's blocks overhead. */
function inCave(game: ClientGame): boolean {
  let above = 0;
  for (let y = Math.floor(game.player.pos[1]) + 2; y < HEIGHT && above < 3; y++) if (ROCK.has(blockAt(game, [game.player.pos[0], y, game.player.pos[2]]))) above++;
  return above >= 3;
}

/** A few random looks for water close by. */
function waterNear(game: ClientGame): Vec3 | null {
  const [px, py, pz] = game.player.pos;
  for (let i = 0; i < 60; i++) {
    const at: Vec3 = [px + Math.random() * 14 - 7, py + Math.random() * 4 - 3, pz + Math.random() * 14 - 7];
    if (isWet(blockAt(game, at))) return at;
  }
  return null;
}

let cave = false;
let lookAt = 0;
let ambientAt = 8;
let idleAt = 0;

/** Now and then, something of where you are. */
function around(game: ClientGame): void {
  if (now() < lookAt) return;
  lookAt = now() + 1;
  cave = inCave(game);
  const { pos } = game.player;
  const beside = (far: number): Vec3 => {
    const angle = Math.random() * Math.PI * 2;
    return [pos[0] + Math.cos(angle) * far, pos[1] + 1, pos[2] + Math.sin(angle) * far];
  };
  for (const e of game.entities.values()) {
    if (now() > idleAt && creature(e.kind) && !e.state.act && flat(e.pos, pos) < 18 && Math.random() < 0.15) {
      idleAt = now() + 2.5;
      play(`${e.kind}_idle`, { at: e.pos });
    }
  }
  if (now() < ambientAt) return;
  ambientAt = now() + 12 + Math.random() * 20;
  const water = !cave && waterNear(game);
  if (cave) play('amb_drip', { at: beside(3 + Math.random() * 5) });
  else if (water) play('amb_water', { at: water });
  else if (game.dayTime < 0.22 || game.dayTime > 0.8) play('amb_cricket', { at: beside(6) });
  else if (pos[1] > seaLevel(game.world.gen) + 14) play('amb_wind', { at: beside(5) });
}

addEventListener('mouseup', (e) => { if (e.button === 0) digging = false; });

registerClientFeature({
  id: 'sounds',
  entered() {
    bag = seen = last = null;
    viewing = '';
    lastSwing = -9;
    mine.clear();
    dangers.clear();
  },
  message: news,
  editing(game, edit) { changed(game, [edit], 'player', true); },
  frame(game) {
    if (viewing && !game.panelOpen) {
      if (viewing === 'chest') play('chest_close');
      viewing = '';
    }
    setEars(game.player.eye, game.player.yaw, cave);
    move(game);
    dig(game);
    around(game);
    for (const e of game.entities.values()) if (creature(e.kind) && e.state.act === 'wind') dangers.set(e.id, { at: e.pos, until: now() + 0.2, mark: '!' });
    pointOut(game);
  },
  mouse(game, button, down, aim) {
    if (!down) return;
    const survival = game.settings.mode === 'survival';
    if (button === 0) {
      digging = survival && !aim.entity && !aim.player;
      lastSwing = now();
      if (aim.entity || !aim.block) play('swing');
    } else if (button === 2 && survival && bag?.[game.selectedSlot]?.item === 'bow' && bag.some((s) => s?.item === 'arrow')) play('bow_draw');
  },
  died() { digging = false; },
});

/** For checking by script: what was asked for, and each sound rendered without playing it. */
(window as any).sounds = { asked, names: soundNames, render: renderSound };
