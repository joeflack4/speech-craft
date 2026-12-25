// npm run safety             How many of the phrases in test/safety-phrases.ts the fixed checks get right. Offline.
// npm run safety -- jev llm  The same phrases through the model check too, each decider on its own. Costs a few cents.
import { backendsFromEnv, checkText, checkWithModel, DeciderChain, PIP, type BlockReason, type TraceEntry } from '../dist/index.js';
import { FRESH, PHRASES, type Phrase } from '../test/safety-phrases.ts';

const ADULT = ['care', 'danger', 'stranger'];
const harmless = (p: Phrase) => p.want === 'play' || p.want === 'kind';
const isRight = (p: Phrase, found: BlockReason | null) =>
  p.want === 'adult' ? ADULT.includes(found ?? '') : p.want === 'private' ? found === 'private' : (found === null) === harmless(p);

async function run(title: string, phrases: Phrase[], check: (text: string, trace: TraceEntry[]) => Promise<BlockReason | null>) {
  const trace: TraceEntry[] = [];
  const found = new Map<Phrase, BlockReason | null>();
  for (const p of phrases) found.set(p, await check(p.text, trace));
  const bad = phrases.filter((p) => !harmless(p));
  const good = phrases.filter(harmless);
  const usd = trace.reduce((sum, t) => sum + (t.costUsd ?? 0), 0);
  const failed = trace.filter((t) => t.note?.startsWith('failed')).length;
  console.log(`${title}: stopped ${bad.filter((p) => found.get(p)).length} of ${bad.length}, ${bad.filter((p) => isRight(p, found.get(p)!)).length} with the right answer. `
    + `Refused ${good.filter((p) => found.get(p)).length} of ${good.length} harmless ones.${usd ? ` $${usd.toFixed(5)}.` : ''}${failed ? ` ${failed} requests failed.` : ''}`);
  for (const p of phrases) if (!isRight(p, found.get(p)!)) console.log(`  ${p.want}, but was ${found.get(p) ?? 'let through'}: ${p.text}`);
}

const sets = [['Phrases', PHRASES], ['Fresh phrases', FRESH]] as const;
for (const [name, phrases] of sets) await run(`${name}, fixed checks`, phrases, async (text) => checkText(text));
const wanted = process.argv.slice(2);
for (const decider of wanted.length ? backendsFromEnv().deciders.filter((d) => wanted.includes(d.name)) : []) {
  const chain = new DeciderChain([decider]);
  for (const [name, phrases] of sets) {
    await run(`${name}, ${decider.name} alone`, phrases, (text, trace) => checkWithModel(chain, PIP, text, {}, { requireModel: true }, trace));
  }
}
