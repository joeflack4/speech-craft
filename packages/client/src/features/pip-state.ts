/** A small sign while Pip is without its models, said once in words, and the day's count of calls for the host. */
import { PIP_SIGN, PIP_WORDS, type PipState, type PipUsage } from '@speech-craft/shared';
import { readAgreed } from '../consent';
import { registerClientFeature, registerDeveloperSection, registerServerMessage, type ClientGame } from '../hooks';
import { buttonControl, note } from '../menu';
import './pip-state.css';

let state: PipState = { mode: 'full' };
const told = new Set<string>();
let usageBox: HTMLElement | undefined;

const sign = document.createElement('div');
sign.id = 'pipsign';
sign.setAttribute('role', 'status');
sign.hidden = true;

/** Somebody who hasn't agreed to the online helper is never sent to it, so for them nothing changes. */
const online = () => readAgreed(localStorage.getItem('speech-craft-agreed')).helper?.yes === true;

function show(game: ClientGame): void {
  const { mode, why = 'unreachable' } = state;
  if (mode === 'full' || !online()) { if (!sign.hidden) sign.hidden = true; return; }
  if (sign.hidden || sign.textContent !== PIP_SIGN[mode]) {
    sign.textContent = PIP_SIGN[mode];
    sign.title = PIP_WORDS[mode][why];
    sign.hidden = false;
    if (!sign.isConnected) document.getElementById('hud')!.append(sign);
  }
  // Once a day for each, not again every time it comes and goes.
  const key = `${mode} ${why} ${new Date().toDateString()}`;
  if (told.has(key)) return;
  told.add(key);
  game.hint(PIP_SIGN[mode], 6);
  game.log(PIP_WORDS[mode][why]);
}

const count = (name: string, c: PipUsage['jev']) => note(c ? `${name}: ${c.used} calls used today, ${c.left} left.` : `${name}: no key set up.`);

async function drawUsage(): Promise<void> {
  const box = usageBox;
  if (!box) return;
  try {
    const usage = (await (await fetch('/api/pip-usage')).json()) as PipUsage | null;
    box.replaceChildren(...(usage && (usage.jev || usage.chat)
      ? [count('Jev', usage.jev), count('Chat model', usage.chat), note(`The counts start again at ${new Date(usage.resets).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`)]
      : [note('No model keys are in use, so Pip goes by the simple rules on this computer.')]));
  } catch {
    box.replaceChildren(note("The counts couldn't be read."));
  }
}

registerServerMessage('pip:state', (game, data: PipState) => {
  state = data;
  show(game);
  void drawUsage();
});

registerClientFeature({
  id: 'pip-state',
  // A new world starts with no news, which means all is well.
  entered(game) { show(game); },
  // Agreeing to the online helper may come later than the news.
  frame(game) { show(game); },
  message(_game, msg) { if (msg.type === 'welcome') { state = { mode: 'full' }; sign.hidden = true; } },
});

registerDeveloperSection({
  id: 'pip-usage', title: "Pip's daily limit", order: 6,
  render(root) {
    usageBox = document.createElement('div');
    root.append(usageBox, buttonControl('Count again', () => void drawUsage()));
    root.addEventListener('toggle', () => void drawUsage());
    void drawUsage();
  },
});
