/** The menu's "Talking to Pip": which microphone, and a try that shows how loud it is and what was understood. */
import { registerMenuSection } from './hooks';
import { buttonControl, choiceControl, note, rowOf } from './menu';
import { microphones } from './mic';
import { saveSettings, type Settings } from './settings';
import { VoiceInput } from './voice';

const TRY_SECONDS = 5;
/** Speech is quiet by the numbers: this makes the bar move well. */
export const barWidth = (level: number): string => `${Math.round(Math.min(1, Math.sqrt(level) * 1.4) * 100)}%`;

/** `pick` is asked how to listen; it may show the notice first, and then calls `ready` after a yes. */
export function voiceSetup(settings: Settings, pick: (tell: (message: string) => void, ready: () => void) => 'local' | 'browser' | null): void {
  registerMenuSection({
    id: 'voice-input', title: 'Talking to Pip', group: 'voice', order: 5,
    render(root) {
      const result = note('Hold V, or the Talk button, while you speak. Try it here first.');
      result.id = 'voicetried';
      result.setAttribute('aria-live', 'polite');
      const bar = document.createElement('div');
      bar.className = 'micbar';
      const fill = bar.appendChild(document.createElement('i'));
      const list = document.createElement('div');
      const draw = async () => {
        const all = await microphones();
        const chosen = all.some((m) => m.id === settings.microphone) ? settings.microphone : '';
        list.replaceChildren(choiceControl('Microphone', chosen, [{ id: '', label: "The computer's usual one" }, ...all], (id) => { settings.microphone = id; saveSettings(settings); }));
        list.querySelector('select')!.id = 'microphone';
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tell = (message: string) => { result.textContent = message; };
      const voice: VoiceInput = new VoiceInput({
        listening(active) {
          button.textContent = active ? 'Listening… say something' : 'Test my microphone';
          clearTimeout(timer);
          if (active) { tell(''); timer = setTimeout(() => voice.stop(), TRY_SECONDS * 1000); }
          // It has names now that it was allowed.
          else void draw();
        },
        interim: (text) => { if (text) tell(text); },
        final: (text) => tell(`I heard: "${text}". It works! Hold V in the game to talk.`),
        problem: tell,
        level: (now) => { fill.style.width = barWidth(now); },
      }, () => pick(tell, () => voice.start()), () => settings.microphone);
      const button = buttonControl('Test my microphone', () => (voice.active ? voice.stop() : voice.start()));
      button.id = 'voicetest';
      root.append(list, rowOf(button, bar), result);
      void draw();
    },
  });
}
