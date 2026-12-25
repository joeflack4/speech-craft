/**
 * "Keys for Pip's helper", in "For parents" of the desktop app. A key that is typed here goes to the app and never comes
 * back: the page is only told whether one is set.
 */
import { buttonControl, note, rowOf } from './menu';

type KeyId = 'typesafe' | 'huggingface';

export interface KeyState {
  /** Saved here, in the app. */
  saved: boolean;
  /** Saved, but it can't be decrypted. */
  unreadable: boolean;
  /** Removed, but the game started with it. */
  stillUsed?: boolean;
  /** Another variable is used in its place (LLM_API_KEY). */
  overridden?: boolean;
  /** Where else one comes from. */
  other: 'environment' | 'env-file' | 'hf-login' | null;
}

export interface KeyStatus {
  /** This computer can encrypt. Without that nothing is saved. */
  available: boolean;
  /** Changed since the game started. */
  restart: boolean;
  keys: Record<KeyId, KeyState>;
  problem?: string;
}

/** What the desktop app's preload offers. */
export interface DesktopKeys {
  status(): Promise<KeyStatus | null>;
  set(id: KeyId, key: string): Promise<KeyStatus | null>;
  remove(id: KeyId): Promise<KeyStatus | null>;
}

declare global { interface Window { speechCraftKeys?: DesktopKeys } }

const LABELS: [KeyId, string][] = [['typesafe', 'TypeSafe key (Jev)'], ['huggingface', 'Hugging Face token']];
const FROM = { environment: "this computer's environment variables", 'env-file': 'a .env file', 'hf-login': 'the Hugging Face login on this computer' };

export function keyText({ saved, unreadable, other, stillUsed, overridden }: KeyState, available: boolean): string {
  const said = [];
  if (unreadable) {
    said.push(available ? "A key is saved here, but it can't be read, so it isn't used. Enter it again." : "A key is saved here, but this computer can't decrypt it, so it isn't used.");
    if (other) said.push(`The one from ${FROM[other]} is used.`);
  } else if (saved) {
    said.push('Set: saved here.');
    if (other) said.push(`If you remove it, the one from ${FROM[other]} is used.`);
  } else {
    said.push(other ? `Set: it comes from ${FROM[other]}. One that you save here is used instead.` : 'Not set.');
    if (stillUsed) said.push('The old key is still in use until you close the game.');
  }
  if (overridden) said.push('LLM_API_KEY is set on this computer, and it is used instead of this token.');
  return said.join(' ');
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  made.textContent = text;
  return made;
};

export function drawKeys(card: HTMLElement, desktop: DesktopKeys, back: () => void): void {
  const list = el('div');
  const restart = note('');
  restart.setAttribute('role', 'status');
  const problem = el('p');
  problem.className = 'wrong';
  problem.setAttribute('role', 'alert');
  const done = buttonControl('Back', back);
  done.classList.add('big');
  card.replaceChildren(
    el('h2', "Keys for Pip's helper"),
    note("With keys, Pip can use an online helper in this computer's worlds. A key is never shown again once it is saved. Saving one doesn't switch the helper on: the switches and the notice still decide."),
    list, restart, problem, done,
  );

  const show = (status: KeyStatus | null) => {
    if (!status) { problem.textContent = "The keys couldn't be reached. Close the game and open it again."; return; }
    problem.textContent = status.problem ?? (status.available ? '' : "This computer can't encrypt keys, so none can be saved here. A .env file still works.");
    restart.textContent = status.restart ? 'Close the game and open it again to use the change.' : '';
    list.replaceChildren(...LABELS.map(([id, label]) => row(id, label, status)));
  };
  const ask = (answer: Promise<KeyStatus | null>) => { void answer.then(show, () => show(null)); };

  function row(id: KeyId, label: string, status: KeyStatus): HTMLElement {
    const { available, keys } = status;
    const form = el('form');
    form.className = 'key';
    form.id = `key-${id}`;
    const input = el('input');
    Object.assign(input, { type: 'password', autocomplete: 'off', placeholder: 'Paste a key', disabled: !available });
    input.setAttribute('aria-label', label);
    const save = el('button', keys[id].saved ? 'Replace' : 'Save');
    save.disabled = !available;
    const controls = rowOf(input, save);
    if (keys[id].saved) {
      controls.append(buttonControl('Remove', () => {
        const keep = buttonControl('Keep it', () => show(status));
        controls.replaceChildren(el('span', 'Remove this key?'), buttonControl('Yes, remove', () => ask(desktop.remove(id))), keep);
        keep.focus();
      }));
    }
    form.append(el('h3', label), el('p', keyText(keys[id], available)), controls);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const key = input.value;
      if (!key.trim()) return;
      input.value = '';
      ask(desktop.set(id, key));
    });
    return form;
  }

  ask(desktop.status());
}
