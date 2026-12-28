/** The tutorial: a card in the corner with one task at a time, a progress bar, and controls in the menu to skip, stop or start again. */
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { buttonControl, note, rowOf, unfoldGroup } from '../menu';
import { STEPS, TOTAL, freshTutorial, partOf, readTutorial, type Happening, type Look, type Saved } from '../tutorial-steps';
import { comparison } from './mode';
import { bagCount, bagIsOpen } from './survival';

const KEY = 'speech-craft-tutorial';
const WORLD_NAME = 'Tutorial world';
/** Time to see the tick, and what Pip just built, before the next task. */
const PAUSE = 1.6;
const PAUSE_BEFORE_ASKING = 3;

const progress: Saved = readTutorial(localStorage.getItem(KEY));
const save = () => localStorage.setItem(KEY, JSON.stringify(progress));

let first: Look | null = null;
let moveOnIn: number | null = null;
let redrawMenu = () => {};

const card = document.createElement('div');
card.id = 'tutorial';
card.hidden = true;
const part = document.createElement('small');
const bar = document.createElement('progress');
bar.max = TOTAL;
const title = document.createElement('b');
const text = document.createElement('p');
const help = document.createElement('small');
help.textContent = 'Esc: skip this or exit the tutorial';
title.setAttribute('aria-live', 'polite');
card.append(part, bar, title, text, help);

const here = (game: ClientGame) => progress.running && progress.world === game.worldId;
const look = ({ player, heldBlock, settings }: ClientGame): Look =>
  ({ pos: [...player.pos], yaw: player.yaw, onGround: player.onGround, flying: player.flying, heldBlock, survival: settings.mode === 'survival',
    logs: bagCount('log') + bagCount('jungle_log') + bagCount('amber_log'), planks: bagCount('planks'), bagOpen: bagIsOpen() });

function draw(game: ClientGame): void {
  card.hidden = !here(game);
  const step = STEPS[progress.at];
  if (step) {
    part.textContent = `Tutorial: ${partOf(progress.at).title} (${progress.at + 1} of ${TOTAL})`;
    bar.value = progress.at + (moveOnIn === null ? 0 : 1);
    title.textContent = moveOnIn === null ? step.title : `✓ ${step.title}`;
    text.textContent = moveOnIn === null ? step.text : 'Well done!';
  }
  redrawMenu();
}

function begin(game: ClientGame): void {
  first = look(game);
  moveOnIn = null;
  const mode = STEPS[progress.at]?.mode;
  if (mode && game.settings.mode !== mode) game.changeSettings({ mode });
  draw(game);
  if (STEPS[progress.at]?.id === 'compare') {
    game.openPanel(comparison(() => game.closePanel()), () => happened(game, { compared: true }));
  }
}

/** Whether the current task is one the tutorial itself puts in survival. */
const triedSurvival = () => STEPS[progress.at]?.id === 'creative' || STEPS[progress.at]?.mode === 'survival';

function stop(game: ClientGame): void {
  // Don't leave someone in survival because the tutorial asked them to try it.
  if (triedSurvival() && game.settings.mode === 'survival') game.changeSettings({ mode: 'creative' });
  progress.running = false;
  moveOnIn = null;
  save();
  draw(game);
}

/** On to the next task. At the start of a later part, the player chooses whether to go on. */
function advance(game: ClientGame): void {
  progress.at++;
  if (progress.at >= TOTAL) {
    progress.finished = true;
    progress.at = 0;
    stop(game);
    ask(game, 'You finished the tutorial!', 'You know how to build, how to ask Pip, and how to switch between creative and survival. Have fun!', [['Start building', () => game.closePanel()]]);
    return;
  }
  save();
  const next = partOf(progress.at);
  if (!next.starts) { begin(game); return; }
  draw(game);
  let going = true;
  ask(
    game, `Part ${next.index} done!`, `You have finished ${progress.at} of ${TOTAL} tasks. Next: ${next.title}. If you stop now, you can carry on later from the menu or the title screen.`,
    [['Continue tutorial', () => game.closePanel()], ['Exit tutorial', () => { going = false; game.closePanel(); }]],
    // Also when it is closed with Esc.
    () => { if (going) begin(game); else stop(game); },
  );
}

function ask(game: ClientGame, heading: string, message: string, buttons: [string, () => void][], closed?: () => void): void {
  const root = document.createElement('div');
  const h = document.createElement('h2');
  h.textContent = heading;
  const p = document.createElement('p');
  p.className = 'lead';
  p.textContent = message;
  const meter = document.createElement('progress');
  meter.max = TOTAL;
  meter.value = progress.at || TOTAL;
  meter.className = 'wide';
  const row = rowOf(...buttons.map(([label, press]) => { const b = buttonControl(label, press); b.className = 'big'; return b; }));
  root.append(h, meter, p, row);
  game.openPanel(root, closed);
  row.querySelector('button')?.focus();
}

function done(game: ClientGame): void {
  moveOnIn = partOf(progress.at + 1).starts || progress.at + 1 === TOTAL ? PAUSE_BEFORE_ASKING : PAUSE;
  draw(game);
}

function happened(game: ClientGame, what: Happening): void {
  if (here(game) && moveOnIn === null && first && STEPS[progress.at]?.hear?.(what)) done(game);
}

function start(game: ClientGame, again = false): void {
  if (again) progress.at = 0;
  progress.running = true;
  progress.world = game.worldId;
  save();
  begin(game);
}

registerClientFeature({
  id: 'tutorial',
  entered(game) {
    document.getElementById('hud')!.append(card);
    if (here(game)) begin(game);
    else draw(game);
  },
  frame(game, dt) {
    if (!here(game) || !first) return;
    // Not while a menu or window is open, so nothing pops up over it.
    if (moveOnIn !== null) {
      if (game.panelOpen || game.menuOpen || game.me.vitals.dead) return;
      moveOnIn -= dt;
      if (moveOnIn <= 0) { moveOnIn = null; first = null; advance(game); }
      return;
    }
    if (STEPS[progress.at]?.see?.(look(game), first)) done(game);
  },
  edited(game, edit) { happened(game, { edit }); },
  pipDid(game, results) { happened(game, { pip: results }); },
});

registerMenuSection({
  id: 'tutorial', title: 'Tutorial', group: 'play',
  render(root, game) {
    const fill = () => {
      root.querySelectorAll(':scope > :not(legend)').forEach((el) => el.remove());
      const press = (label: string, run: () => void) => buttonControl(label, () => { run(); game.closeMenu(); });
      if (here(game)) {
        // Skip and Exit are wanted while it runs.
        unfoldGroup(root);
        const step = STEPS[progress.at];
        const meter = document.createElement('progress');
        meter.max = TOTAL;
        meter.value = progress.at;
        meter.className = 'wide';
        root.append(note(`${progress.at} of ${TOTAL} tasks done. Now: ${step.title}. ${step.text}`), meter, rowOf(
          press('Skip this task', () => { if (step.id === 'creative') game.changeSettings({ mode: 'creative' }); first = null; moveOnIn = null; advance(game); }),
          press('Exit tutorial', () => stop(game)),
        ));
      } else if (progress.at > 0) {
        root.append(note(`${progress.at} of ${TOTAL} tasks done.`), rowOf(press('Continue tutorial here', () => start(game)), press('Start again', () => start(game, true))));
      } else root.append(note(progress.finished ? 'You have finished it. You can do it again.' : `${TOTAL} short tasks that show what you can do.`), rowOf(press('Start tutorial', () => start(game, true))));
    };
    redrawMenu = fill;
    fill();
  },
});

// ---------- title screen ----------

export function tutorialLabel(): string {
  if (progress.at > 0) return `Continue tutorial (${progress.at} of ${TOTAL})`;
  return progress.finished ? 'Tutorial ✓' : 'Tutorial';
}

/** Finds or makes the world the tutorial runs in, and gets it ready to start there. Returns the world's id. */
export async function openTutorial(): Promise<string> {
  const worlds = (await (await fetch('/api/worlds')).json()) as { id: string; name: string }[];
  // Carry on where it was left, unless that was in a friend's world or one that has gone.
  let world = progress.at > 0 ? worlds.find((w) => w.id === progress.world) : undefined;
  world ??= worlds.find((w) => w.name === WORLD_NAME);
  if (!world) {
    const res = await fetch('/api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: WORLD_NAME }) });
    if (!res.ok) throw new Error(`could not make the tutorial world (${res.status})`);
    world = (await res.json()) as { id: string; name: string };
  }
  Object.assign(progress, { ...freshTutorial(), at: progress.at, finished: progress.finished, running: true, world: world.id });
  save();
  return world.id;
}
