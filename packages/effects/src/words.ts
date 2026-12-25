/** Small language tools, for the parts that work without a model. English only. */

const SAME_SIZE: Record<string, string> = {
  big: 'large', bigger: 'large', larger: 'large', tall: 'large', taller: 'large',
  little: 'small', smaller: 'small', tiny: 'small', mini: 'small', wee: 'small',
  giant: 'huge', gigantic: 'huge', enormous: 'huge', massive: 'huge', humongous: 'huge', ginormous: 'huge',
};

export const SIZES: ReadonlySet<string> = new Set(['large', 'small', 'huge']);

const STOP = new Set(
  `a an the this that these those it its them they here there over up down out of off to in on at by for from with and or then now please just some any me my mine you your we us our i
  is are be do does did can could will would should one ones thing things stuff object item place spot block right left really very so too also again back way more as into onto next near another even`.split(/\s+/),
);

const singular = (w: string) =>
  w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w;

/** Keeps what was last worked out: one message is read many times over, once for each option there is. */
function kept<T>(work: (text: string) => T): (text: string) => T {
  const done = new Map<string, T>();
  return (text) => {
    let found = done.get(text);
    if (found === undefined) {
      if (done.size > 4000) done.clear();
      done.set(text, (found = work(text)));
    }
    return found;
  };
}

export const clean = kept((text: string) => text.toLowerCase().normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim());
export const words = (text: string): string[] => clean(text).split(' ').filter(Boolean);
export const same = (word: string) => { const s = singular(word); return SAME_SIZE[s] ?? s; };
/** The words that carry meaning, in one form each. */
export const content = (text: string): string[] => words(text).filter((w) => !STOP.has(w)).map(same);

export function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length]!;
}

const OWN = new Set<string>();
/** Words that the app itself uses. One of these is never a spelling mistake for another: a "storm" is no "store". */
export function learn(texts: readonly string[]): void {
  for (const w of texts.flatMap(words)) OWN.add(same(w));
}

/** 1 for the same word, a little less for "wooden" and "wood" or a typo in a long word, otherwise 0. */
export function alike(a: string, b: string): number {
  if (a === b) return 1;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length >= 4 && long.startsWith(short) && /^(y|en|ed|er|ing|ish)$/.test(long.slice(short.length))) return 0.9;
  // The first letter has to agree, or "stone" would be "phone". A word that the app itself uses is what it says.
  if (!(OWN.has(a) && OWN.has(b)) && short.length >= 5 && a[0] === b[0] && distance(a, b) <= (short.length >= 8 ? 2 : 1)) return 0.75;
  return 0;
}

/** Like `alike`, and "towr" for "tower": for the name of something that is there, where there is little to mistake it for. */
export function nearly(a: string, b: string): number {
  const fits = alike(a, b);
  if (fits || a.length < 4 || b.length !== a.length + 1 || a[0] !== b[0]) return fits;
  return [...b].some((c, i) => /[aeiou]/.test(c) && b.slice(0, i) + b.slice(i + 1) === a) ? 0.75 : 0;
}

const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** A number the text states, as digits or a word. "One" doesn't count: "that one". */
export function statedNumber(text: string): number | null {
  const digits = /(?<![\w.])-?\d{1,6}(?![\w.]*\d)/.exec(text)?.[0];
  if (digits) return Number(digits);
  const word = words(text).find((w) => NUMBERS.indexOf(w) >= 2);
  return word ? NUMBERS.indexOf(word) : null;
}

const VERB_CLASSES: Record<string, string> = {
  construct: 'build', create: 'build', erect: 'build', make: 'build', put: 'add', place: 'add', plant: 'add', spawn: 'add', insert: 'add', light: 'build', paint: 'set',
  delete: 'remove', destroy: 'remove', erase: 'remove', demolish: 'remove', smash: 'remove', shift: 'move', relocate: 'move', drag: 'move', slide: 'move',
  revert: 'undo', turn: 'set', change: 'set', switch: 'set', give: 'add', draw: 'add',
};
/** Verbs that say little about which action is meant. The noun decides. */
export const PLAIN_VERBS = new Set(['build', 'add', 'set', 'go', 'do', 'get']);

/** Turns phrases that mean one verb into that verb. */
const phrases = kept((text: string) =>
  clean(text)
    .replace(/\b(get rid of|take away|take down|knock down|tear down|blow up)\b/g, 'remove')
    .replace(/\b(take (it|that|this) (away|down))\b/g, 'remove $2')
    .replace(/\b(take (it|that|this) back|put (it|that|this) back( how it was)?|go back|oops)\b/g, 'undo that')
    .replace(/\bbring (it|that|this) back\b/g, 'redo that')
    .replace(/\btake (?!me\b|us\b)((?:the|that|this|my) \w+(?: \w+)?) (away|down)\b/g, 'remove $1')
    .replace(/\bmake (it|this|that|the)\b/g, 'set $1')
    // "Turn the house left" turns it round. "Turn the house purple" changes it.
    .replace(/\bturn\b(?=(?: \w+){0,4} (?:left|right|around|round)\b)/g, 'rotate')
    .replace(/\bturn(?= (?:it|(?:the|this|that|my) \w+)(?: please| now)?$)/g, 'rotate'));
export const verbOf = (word: string) => VERB_CLASSES[word] ?? word;

const POLITE = /^(ok(ay)?|hey|hi|hello|well|so|now|then|also|and|please|pls|just|maybe|um+|uh+|er+|hmm+|first|next|finally|after that|(when|once) (you('ve| have| are|'re)|that('s| is)|it('s| is)) (done|finished)( (that|it|this))?|when you (do|did|finish) that)\b\s*/;
const ASKING = /^((can|could|would|will) (you|we|i|u)( please)?( (have|get|see))?|i (want|need|wanna)( you)?( to( (have|see))?)?|i('d| would) (like|love)( you)?( to( (have|see))?)?|we (want|need)( you)?( to)?|let's( (have|get))?|how about|what about|help me( to)?|try to|go ahead and)\b\s*/;

/** Takes "Hey Pip, could you please" off the front. `asked`: it was phrased as a wish. */
export function core(text: string, name?: string): { text: string; asked: boolean } {
  let rest = phrases(text);
  let asked = false;
  const called = name ? clean(name) : '';
  for (let before = ''; before !== rest; ) {
    before = rest;
    if (called && (rest === called || rest.startsWith(`${called} `))) rest = rest.slice(called.length).trimStart();
    rest = rest.replace(POLITE, '');
    const without = rest.replace(ASKING, '');
    if (without !== rest) asked = true;
    rest = without;
  }
  return { text: rest.replace(/\s+(please|now|pls)$/, ''), asked };
}

/** The verb that an example such as "build me a house" starts with. "I want a farm" has none. */
export function leadVerb(text: string): string {
  const first = words(core(text).text)[0] ?? '';
  return STOP.has(first) && !PLAIN_VERBS.has(first) ? '' : verbOf(first);
}

const WHERE = /\b(next to|near(?:by)?|close to|beside|behind|in front of|in(?=\s+(?:the|my|our|your|this|that)\b)|on top of|on|under|above|over|around|at|by|inside|between|to|into)\s+(?!(?:me|us)\b)/;
const MADE_OF = /\b(out of|made (?:out )?of|made from|using|with)\b/;

/** Splits "a tower next to the pond out of wood" into what ("a tower out of wood"), where ("the pond") and whether it's a plain "to". */
export function parts(text: string): { what: string; where: string; to: boolean } {
  const t = clean(text).replace(/\b(neer|nere|neir)\b/g, 'near').replace(/\bnex to\b/g, 'next to').replace(/\b(behine|behin|beind)\b/g, 'behind');
  const found = WHERE.exec(t);
  if (!found || found.index === 0) return { what: t, where: '', to: false };
  const after = t.slice(found.index + found[0].length);
  const more = MADE_OF.exec(after);
  return {
    what: `${t.slice(0, found.index)}${more ? after.slice(more.index) : ''}`.trim(),
    where: (more ? after.slice(0, more.index) : after).trim(),
    to: found[1] === 'to' || found[1] === 'into',
  };
}

export const BIGGER = /\b(bigger|larger|taller|higher|longer|wider|deeper|louder|faster)\b/;
export const SMALLER = /\b(smaller|shorter|tinier|lower|narrower|shallower|quieter|slower)\b/;
export const AGAIN = /\b(another( one)?|again|one more)\b/;
/** A sentence that says how things are, and asks for nothing by itself. */
export const REMARK = /^(it('s| is|s| must)|that('s| is|s)|there('s| is)|i('m| am|'ve| have| think| can't| cannot| can not| cant)|see|look|you know|because|so that|(the|my) \w+ (is|are)) /;
/** It goes on about what was just made: "that's too big", "blue instead", "bigger". */
export const carries = (text: string) => {
  const said = clean(text);
  return /\b(it|its|it's|that's|thats|instead)\b/.test(said) || (words(said).length <= 3 && (BIGGER.test(said) || SMALLER.test(said)));
};
/** It reads as something to do, not as a remark or a chat. */
export function isRequest(text: string, name?: string): boolean {
  const { text: rest, asked } = core(text, name);
  const first = words(rest)[0] ?? '';
  return !REFUSES.test(rest) && !REMARK.test(clean(text)) && (asked || /^(build|add|set|make|put|plant|remove|move|get|give|take|craft|bring|turn|rotate|copy|dig|grow|attack|fill|clear|a|an|some|another)$/.test(verbOf(first)) || /^(make|put|plant|craft|give|take|bring|turn|dig|grow|get)\b/.test(first));
}

/** How often to do it, in "undo twice" or "undo the last three things". */
export function timesSaid(text: string): number {
  const t = clean(text);
  if (/\btwice\b/.test(t)) return 2;
  const said = /\b(\w+) (?:more )?(?:times|things|steps|changes|builds)\b/.exec(t)?.[1];
  const n = said === undefined ? 1 : /^\d+$/.test(said) ? Number(said) : NUMBERS.indexOf(said);
  return Math.min(10, Math.max(1, n));
}

export const YES = /^(yes|yeah|yep|yup|ye|sure|ok|okay|please|please do|do it|go ahead|of course|sounds good|good idea|yes do it|yes do that|do that)( (please|pip|yes|do it|do that|go ahead|you can|make (it|them)))*$/;
export const REFUSES = /^(don't|dont|do not|never|stop|no don't|please don't)\b/;
