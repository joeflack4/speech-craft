/** Pip's voice in the menu, and "let me think" when an answer takes long. */
import { buttonControl, choiceControl, note, numberControl } from '../menu';
import { registerClientFeature, registerMenuSection } from '../hooks';
import { fill, loadVoice, pickVoice, ranked, saveVoice, speak, voices, VOICE_DEFAULTS } from '../say';
import { loadSettings } from '../settings';

/** Only a really long wait is worth a word. */
const LONG_MS = 3500;
const FILLERS = ['Hmm, let me think!', 'One moment!', 'Let me see!'];
let timer: ReturnType<typeof setTimeout> | undefined;
let said = 0;

function stop(): void {
  clearTimeout(timer);
  timer = undefined;
}

registerClientFeature({
  id: 'pip-voice',
  entered: stop,
  message(game, msg) {
    if (msg.type !== 'agent_event' || msg.requesterId !== game.me.id) return;
    if (msg.stage === 'result') stop();
    else if (msg.stage === 'thinking') {
      timer ??= setTimeout(() => {
        const { helperVoice, voiceVolume } = loadSettings();
        if (helperVoice) fill(FILLERS[said++ % FILLERS.length]!, voiceVolume);
      }, LONG_MS);
    }
  },
});

const TRY = "Hi! I'm Pip. Shall we build a house with 4 windows?";
const tryIt = () => speak(TRY, loadSettings().voiceVolume);

/** English and the computer's own language: some browsers have hundreds. */
function choices() {
  const all = voices();
  const mine = navigator.language.slice(0, 2);
  const near = all.filter((v) => v.lang.startsWith('en') || v.lang.startsWith(mine));
  const list = ranked(near.length ? near : all, navigator.language).sort((a, b) => Number(b.localService) - Number(a.localService));
  const best = pickVoice(all, '', navigator.language);
  return [
    { id: '', label: best ? `The best on this computer (${best.name})` : 'The best on this computer (none found)' },
    ...list.map((v) => ({ id: v.voiceURI, label: `${v.name}${v.localService ? '' : ' (online)'}` })),
  ];
}

registerMenuSection({
  id: 'pip-voice', title: "Pip's voice", group: 'voice', order: 6,
  render(root) {
    if (!('speechSynthesis' in window)) { root.append(note("This browser can't speak.")); return; }
    const box = document.createElement('div');
    const draw = () => {
      const prefs = loadVoice();
      const list = choices();
      const chosen = list.some((c) => c.id === prefs.voice) ? prefs.voice : '';
      const slider = (label: string, key: 'rate' | 'pitch', min: number, max: number) =>
        numberControl(label, prefs[key], { min, max, step: 0.05 }, (n) => { saveVoice({ [key]: n }); tryIt(); });
      box.replaceChildren(
        choiceControl('Voice', chosen, list, (voice) => { saveVoice({ voice }); draw(); tryIt(); }),
        ...(list.some((c) => c.label.endsWith('(online)')) ? [note("An (online) voice sends Pip's words over the internet to the company that made it. The others stay on this computer.")] : []),
        slider('Speed', 'rate', 0.7, 1.4),
        slider('How high', 'pitch', 0.7, 1.6),
        buttonControl('Try it', tryIt),
        buttonControl('Back to the usual', () => { saveVoice(VOICE_DEFAULTS); draw(); }),
      );
    };
    draw();
    // Some browsers list their voices a moment later. A box that was drawn over stops listening.
    const later = () => { if (box.isConnected) draw(); else speechSynthesis.removeEventListener('voiceschanged', later); };
    speechSynthesis.addEventListener?.('voiceschanged', later);
    root.append(box);
  },
});
