/** Sitting and lying down, the "let it be morning?" question, and using beds and seats. */
import { B, FURNITURE_BLOCKS, facingFromYaw, furnitureOf, isBed, isSeat, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { ask, withdraw } from '../questions';
import { poses } from '../remote';
import { usableBlocks } from './survival';

type Kind = 'sit' | 'lie';
interface Pose { id: string; kind: Kind | null; cell: Vec3; yaw: number; eye: Vec3 }
/** `ids` are those of `waiting`, in the same order. */
interface Night { sleepers: string[]; waiting: string[]; ids: string[] }

const usable = (block: number) => isBed(block) || isSeat(block);
for (const block of FURNITURE_BLOCKS) if (usable(block.id)) usableBlocks.add(block.id);

/** Moving gets you up. */
const MOVES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF']);
let mine: Kind | null = null;
/** Set while somebody is in bed and it is up to this player to say yes. */
let asked = false;

const banner = document.createElement('div');
banner.id = 'bedtime';
banner.style.cssText = 'position:absolute;left:50%;bottom:150px;transform:translateX(-50%);max-width:min(560px,90vw);padding:10px 16px;border-radius:14px;background:rgba(31,37,68,0.92);color:#fff;font-weight:700;text-align:center;pointer-events:auto';
const words = document.createElement('div');
const yes = document.createElement('button');
yes.className = 'big';
yes.textContent = 'Yes, let it be morning (Y)';
// The button's own style would show it even when hidden.
const offer = (on: boolean) => { yes.hidden = !on; yes.style.display = on ? '' : 'none'; };
banner.append(words, yes);
banner.hidden = true;

function rest(game: ClientGame, pose: Pose | null): void {
  mine = pose?.kind ?? null;
  game.player.rest = pose?.kind ? pose.eye : undefined;
  if (pose?.kind) {
    game.player.vel = [0, 0, 0];
    game.player.yaw = pose.yaw;
    game.player.pitch = pose.kind === 'lie' ? -0.3 : -0.1;
    game.hint(pose.kind === 'lie' ? 'Snug in bed. Press Space to get up.' : 'Sitting. Walk or jump to get up.', 5);
  }
  game.tint('furniture', mine === 'lie' ? 'rgba(20, 24, 70, 0.35)' : null);
}

registerServerMessage('furniture:pose', (game, pose: Pose) => {
  if (pose.id === game.me.id) rest(game, pose);
  else if (pose.kind) poses.set(pose.id, { kind: pose.kind, cell: pose.cell, yaw: pose.yaw });
  else poses.delete(pose.id);
});

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
let agreed = false;
registerServerMessage('furniture:night', (game, night: Night | null) => {
  banner.hidden = !night?.waiting.length;
  if (!night) agreed = false;
  asked = false;
  if (!night || banner.hidden) return withdraw('bedtime');
  const me = mine === 'lie';
  // A yes takes your name off the list.
  const name = list(night.waiting.map((n, i) => (night.ids[i] === game.me.id ? 'you' : n)));
  asked = !me && !agreed;
  if (!asked) words.textContent = `Waiting for ${name} to go to bed or say yes.`;
  else words.textContent = `${list(night.sleepers)} ${night.sleepers.length > 1 ? 'are' : 'is'} in bed. Still up: ${name}. Skip to morning?`;
  offer(asked);
  if (asked) ask({ id: 'bedtime', card: banner, key: (code) => code === 'KeyY' && (agree(game), true) });
  else withdraw('bedtime');
});

function agree(game: ClientGame): void {
  agreed = true;
  asked = false;
  offer(false);
  withdraw('bedtime');
  words.textContent = 'You said yes. Sweet dreams, everyone!';
  game.tell('furniture:agree');
}

registerClientFeature({
  id: 'furniture',
  entered(game) {
    document.getElementById('hud')!.append(banner);
    banner.hidden = true;
    withdraw('bedtime');
    mine = null;
    asked = agreed = false;
    poses.clear();
    yes.onclick = () => agree(game);
  },
  key(game, code, down) {
    if (!down) return;
    if (mine && MOVES.has(code)) {
      // Not held back: the same key press walks off.
      game.tell('furniture:up');
      rest(game, null);
    }
  },
  mouse(game, button, down, aim) {
    // In survival, the bag's own use of the right button does this.
    if (button !== 2 || !down || aim.entity || !aim.block || game.settings.mode === 'survival') return;
    if (!usable(game.world.getBlock(...aim.block.block))) return;
    game.send({ type: 'interact', block: aim.block.block });
    return true;
  },
  // A bed's foot says nothing about where its head goes, so the server is told first.
  editing(game, [, , , block]) {
    if (block !== B.air && furnitureOf(block)?.piece === 'bed') game.tell('furniture:facing', { facing: facingFromYaw(game.player.yaw) });
  },
  died(game) { rest(game, null); },
});
