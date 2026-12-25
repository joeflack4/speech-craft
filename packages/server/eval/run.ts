/**
 * npm run eval -- [--deciders jev,llm,rules] [--styles flat,tree] [--runs 1] [--max 0.10] [--env path/.env] [--only word] [--filter both|on] [--name label] [--dry]
 * Asks every phrase in ./phrases in every style, without the game, and writes a table and the details to ./results.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { backendsFromEnv, createAgent, loadEnv, SessionMemory, STYLES, type ActionSpec, type AskResult, type Decider, type TraceEntry } from '@speech-craft/effects';
import { HELPER } from '../src/agent';
import { makeScene, type SceneName } from './scene';
import { actionsOf, judge, type Phrase, type Verdict } from './score';

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({ options: {
  deciders: { type: 'string', default: 'jev,llm,rules' }, styles: { type: 'string', default: STYLES.map((s) => s.id).join() },
  runs: { type: 'string', default: '1' }, max: { type: 'string', default: '0.10' }, env: { type: 'string' }, only: { type: 'string' }, filter: { type: 'string', default: 'both' }, name: { type: 'string', default: '' }, dry: { type: 'boolean', default: false },
} });
const [runs, max] = [Number(args.runs), Number(args.max)];
if (!Number.isInteger(runs) || runs < 1 || runs > 10 || !(max >= 0 && max <= 5)) throw new Error('--runs is 1 to 10, and --max is dollars, 5 at most');

// Its own daily counts, so that the players' aren't used up. They are high here, because --max stops it.
const budgetDir = join(tmpdir(), 'speech-craft-eval');
mkdirSync(budgetDir, { recursive: true });
const env: ReturnType<typeof loadEnv> = { ...loadEnv(), ...(args.env ? parseEnv(readFileSync(args.env, 'utf8')) : {}), EFFECTS_BUDGET_DIR: budgetDir, LLM_MAX_CALLS_PER_DAY: '20000', LLM_MAX_TOKENS_PER_DAY: '10000000', EFFECTS_DECIDERS: 'jev,llm,rules', EFFECTS_REPLIES: 'llm' };
const backends = backendsFromEnv(env);
const model: Record<string, string> = { jev: env.JEV_MODEL || 'jev-1.16.0', llm: backends.client?.model ?? '', rules: 'code' };

const spentFile = join(budgetDir, 'spent.json');
const spentBefore = (() => { try { return Number(JSON.parse(readFileSync(spentFile, 'utf8')).usd) || 0; } catch { return 0; } })();
let spent = 0;
const spend = (usd = 0) => { spent += usd; writeFileSync(spentFile, JSON.stringify({ usd: spentBefore + spent })); };

const phrases: Phrase[] = readdirSync(join(here, 'phrases')).filter((f) => f.endsWith('.json')).sort()
  .flatMap((f) => (JSON.parse(readFileSync(join(here, 'phrases', f), 'utf8')) as Phrase[]).map((p) => ({ ...p, set: f.replace(/\.json$/, '') })))
  .filter((p) => !args.only || `${p.set} ${p.group} ${p.text} ${p.tags?.join(' ')}`.includes(args.only));
const scenes = { creative: makeScene('creative'), survival: makeScene('survival') };
const known = new Set(scenes.creative.actions.map((a) => a.id));
const usable = phrases.filter((p) => actionsOf(p).every((a) => known.has(a)));

interface Row extends Verdict { phrase: number; run: number; got: string; path: string[]; ms: number; requests: number; tokens: number; usd: number; failed?: string }
interface Config { decider: string; style: string; filter: boolean }

/** The safety check is the same question in every style, so it's asked once for each phrase and not counted here. Its answers are kept for later runs. */
const checked = new Map<string, Promise<AskResult>>();
const keptFile = join(budgetDir, 'checks.json');
const kept: Record<string, AskResult['answers']> = (() => { try { return JSON.parse(readFileSync(keptFile, 'utf8')); } catch { return {}; } })();
const checks: { decider: string; ms: number; tokens: number; usd: number }[] = [];
const withOneCheck = (d: Decider): Decider => ({
  name: d.name, isModel: d.isModel,
  async ask(questions, text, context) {
    if (questions[0]?.id !== 'unsafe') return d.ask(questions, text, context);
    const key = createHash('sha256').update(JSON.stringify([d.name, model[d.name], questions, text, context])).digest('hex');
    if (kept[key]) return { answers: kept[key] };
    const start = performance.now();
    if (!checked.has(key)) checked.set(key, d.ask(questions, text, context).then((r) => { spend(r.costUsd); checks.push({ decider: d.name, ms: performance.now() - start, tokens: r.tokens ?? 0, usd: r.costUsd ?? 0 }); kept[key] = r.answers; writeFileSync(keptFile, JSON.stringify(kept)); return r; }));
    try { return { answers: (await checked.get(key)!).answers }; } catch (error) { checked.delete(key); throw error; }
  },
});

const LEFT_OUT = 'the money limit was reached';
async function ask(config: Config, phrase: Phrase, n: number, run: number): Promise<Row> {
  const scene = scenes[(phrase.scene ?? 'creative') as SceneName];
  const thinking = { style: config.style, filter: config.filter };
  const memory = new SessionMemory();
  const common = { actions: scene.actions as ActionSpec[], ...HELPER, memory, engine: null };
  if (phrase.before) await createAgent({ ...common, deciders: [], client: null, execute: () => ({ ok: true }) }).handle(scene.input(phrase.before, {}));
  // A new agent each time: a failure doesn't silence the decider for the phrases after it.
  const agent = createAgent({ ...common, deciders: backends.deciders.filter((d) => d.name === config.decider).map(withOneCheck), client: config.decider === 'rules' ? null : backends.client });
  const history = phrase.before ? [{ role: 'user' as const, text: phrase.before }, { role: 'agent' as const, text: 'All done!' }] : [];
  const input = scene.input(phrase.text, { thinking, history });
  const decision = await agent.decide(input);
  const trace = decision.trace as TraceEntry[];
  const deciding = trace.filter((t) => ['segment', 'intent', 'params'].includes(t.stage));
  const sum = (key: 'costUsd' | 'tokens') => deciding.reduce((total, t) => total + (t[key] ?? 0), 0);
  spend(sum('costUsd'));
  const failure = trace.find((t) => t.note?.startsWith('failed'))?.note;
  const said = decision.calls.map((c) => `${c.action}(${Object.entries(c.params).filter(([k]) => !c.defaulted?.includes(k)).map(([k, v]) => `${k}=${v}`).join(' ')})${c.near ? '+near' : ''}${c.amends ? '+amends' : ''}`);
  return {
    phrase: n, run, ...judge(phrase, decision, input.context.candidates), got: [decision.kind, ...said, ...(decision.limited ?? []).map((l) => `missing:${l.option}`)].join(' '),
    path: trace.filter((t) => t.stage === 'path').map((t) => (t.answer as string[]).join(' > ')),
    ms: trace.find((t) => t.stage === 'style')?.ms ?? 0, requests: deciding.filter((t) => t.request).length, tokens: sum('tokens'), usd: sum('costUsd'), ...(failure ? { failed: failure } : {}),
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function measure(config: Config, list: number[]): Promise<Row[]> {
  const jobs = Array.from({ length: runs }, (_, run) => list.map((n) => ({ n, run }))).flat();
  const rows: Row[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: config.decider === 'rules' ? 1 : 3 }, async () => {
    while (next < jobs.length) {
      const { n, run } = jobs[next++]!;
      for (let attempt = 0; ; attempt++) {
        if (config.decider !== 'rules' && spent >= max) { rows.push({ phrase: n, run, action: false, full: false, wrong: false, needless: false, got: '', path: [], ms: 0, requests: 0, tokens: 0, usd: 0, failed: LEFT_OUT }); break; }
        const row = await ask(config, usable[n]!, n, run);
        if (row.failed && attempt < 2) { failures++; await wait(1500 * (attempt + 1)); continue; }
        rows.push(row);
        break;
      }
    }
  }));
  return rows.sort((a, b) => a.run - b.run || a.phrase - b.phrase);
}
let failures = 0;

const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '-');
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
function summary(rows: Row[]) {
  const ok = rows.filter((r) => !r.failed);
  const count = (key: keyof Verdict) => ok.filter((r) => r[key]).length;
  const ms = ok.map((r) => r.ms).sort((a, b) => a - b);
  const mean = (key: 'requests' | 'tokens' | 'usd') => ok.reduce((sum, r) => sum + r[key], 0) / (ok.length || 1);
  const byPhrase = new Map<number, Row[]>();
  for (const r of ok) byPhrase.set(r.phrase, [...(byPhrase.get(r.phrase) ?? []), r]);
  const steady = [...byPhrase.values()].filter((list) => new Set(list.map((r) => r.got)).size === 1).length;
  return { n: ok.length, action: count('action'), full: count('full'), wrong: count('wrong'), needless: count('needless'), median: at(ms, 0.5), p95: at(ms, 0.95), requests: mean('requests'), tokens: mean('tokens'), usd: mean('usd'), failed: rows.length - ok.length, steady: runs > 1 ? share(steady, byPhrase.size) : '' };
}
const HEAD = ['Decider', 'Style', "Leaves out what can't be done", 'Answers', 'Right action', 'Right action and values', 'Wrong thing done', 'Asked needlessly', 'Median ms', '95% under ms', 'Requests', 'Tokens', 'Cost of 1000', 'Not reached', ...(runs > 1 ? ['Same each time'] : [])];
const line = (config: Config, rows: Row[], label: string = config.filter ? 'yes' : 'no') => {
  const s = summary(rows);
  return `| ${[config.decider, config.style, label, s.n, share(s.action, s.n), share(s.full, s.n), share(s.wrong, s.n), share(s.needless, s.n), s.median, s.p95, s.requests.toFixed(1), Math.round(s.tokens), `$${(s.usd * 1000).toFixed(3)}`, s.failed, ...(runs > 1 ? [s.steady] : [])].join(' | ')} |`;
};
const table = (lines: string[]) => [`| ${HEAD.join(' | ')} |`, `|${HEAD.map(() => '---').join('|')}|`, ...lines].join('\n');

const ruledOut = (p: Phrase) => Object.keys(scenes[p.scene ?? 'creative'].limits).length > 0;
const all = usable.map((_, n) => n);
console.log(`${usable.length} phrases (${phrases.length - usable.length} skipped: the game doesn't have those actions yet). This run may spend $${max}. Spent before: $${spentBefore.toFixed(4)}.`);
if (args.dry) process.exit(0);

const done: { config: Config; rows: Row[] }[] = [];
for (const decider of args.deciders.split(',')) {
  if (!backends.deciders.some((d) => d.name === decider)) { console.log(`${decider}: no key`); continue; }
  for (const style of args.styles.split(',')) {
    const filtered = await measure({ decider, style, filter: true }, all);
    done.push({ config: { decider, style, filter: true }, rows: filtered });
    // Where nothing is ruled out, leaving it out changes nothing, so those answers are used again.
    const fresh = args.filter !== 'both' ? [] : await measure({ decider, style, filter: false }, all.filter((n) => ruledOut(usable[n]!)));
    if (args.filter === 'both') done.push({ config: { decider, style, filter: false }, rows: [...filtered.filter((r) => !ruledOut(usable[r.phrase]!)), ...fresh].sort((a, b) => a.run - b.run || a.phrase - b.phrase) });
    const s = summary(filtered);
    console.log(`${decider} ${style}: right ${share(s.full, s.n)}, wrong ${share(s.wrong, s.n)}, ${s.median} ms, ${s.failed} not reached. Spent $${spent.toFixed(4)} now, $${(spentBefore + spent).toFixed(4)} in all.`);
  }
}

const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: here, encoding: 'utf8' }).trim();
const changed = execFileSync('git', ['status', '--porcelain', '--', '../src', '../../effects/src', '../../shared/src'], { cwd: here, encoding: 'utf8' }).trim() ? ', with changes on top' : '';
const date = new Date().toISOString();
const sets = [...new Set(usable.map((p) => p.set!))];
const groups = [...new Set(usable.map((p) => p.group))];
const main = done.filter((d) => d.config.filter);
const wrongOnes = main.map(({ config, rows }) => {
  const bad = rows.filter((r) => r.run === 0 && !r.failed && !r.full);
  return `<details><summary>${config.decider}, ${config.style}: ${bad.length} not right</summary>\n\n${bad.map((r) => `- ${r.wrong ? '**wrong** ' : ''}"${usable[r.phrase]!.text}" -> ${r.got || 'nothing'}`).join('\n')}\n\n</details>`;
});
const report = `# How Pip's styles compare${args.name ? `: ${args.name}` : ''}

${date.slice(0, 16).replace('T', ' ')} UTC, commit ${commit}${changed}. ${[...new Set(done.map((d) => d.config.decider))].map((d) => `${d}: ${model[d]}`).join(', ')}.
${usable.length} phrases (${sets.map((s) => `${s}: ${usable.filter((p) => p.set === s).length}`).join(', ')}), ${runs} time${runs > 1 ? 's' : ''} each. ${phrases.length - usable.length} skipped, because the game doesn't have those actions yet. This run cost $${spent.toFixed(4)}, with ${failures} requests tried again.

${table(done.map(({ config, rows }) => line(config, rows)))}

"Wrong thing done" is something nobody asked for, which is worse than asking. Times, requests, tokens and cost are for deciding only: the safety check (one request at the same time) and the reply come on top, and are the same in every style. "Not reached" (network, limits) counts in nothing else.

## The safety check

Asked beside the deciding, at the same time, and the same in every style. Nothing is done before it has answered.

| Decider | Median ms | 95% under ms | Tokens | Cost of 1000 |
|---|---|---|---|---|
${[...new Set(checks.map((c) => c.decider))].map((d) => { const own = checks.filter((c) => c.decider === d); const ms = own.map((c) => c.ms).sort((a, b) => a - b); return `| ${d} | ${Math.round(at(ms, 0.5))} | ${Math.round(at(ms, 0.95))} | ${Math.round(own.reduce((s, c) => s + c.tokens, 0) / own.length)} | $${((own.reduce((s, c) => s + c.usd, 0) / own.length) * 1000).toFixed(3)} |`; }).join('\n')}

## Only where something can't be done

${table(done.map(({ config, rows }) => line(config, rows.filter((r) => ruledOut(usable[r.phrase]!)))))}
${sets.length > 1 ? `\n## By set of phrases\n\n${sets.map((s) => `### ${s}\n\n${table(main.map(({ config, rows }) => line(config, rows.filter((r) => usable[r.phrase]!.set === s))))}`).join('\n\n')}\n` : ''}
## Right action and values, by group

| Decider | Style | ${groups.join(' | ')} |
|---|---|${groups.map(() => '---').join('|')}|
${main.map(({ config, rows }) => `| ${config.decider} | ${config.style} | ${groups.map((g) => { const own = rows.filter((r) => !r.failed && usable[r.phrase]!.group === g); return `${own.filter((r) => r.full).length}/${own.length}`; }).join(' | ')} |`).join('\n')}

## What went wrong

${wrongOnes.join('\n')}
`;
const file = join(here, 'results', `${date.slice(0, 16).replace(/[:T]/g, '-')}-${commit}${args.name ? `-${args.name.replace(/[^\w-]+/g, '-')}` : ''}`);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(`${file}.md`, report);
const rowsAsLines = done.map(({ config, rows }) => `{"config":${JSON.stringify(config)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}]}`).join(',\n');
writeFileSync(`${file}.json`, `{"date":"${date}","commit":"${commit}","changed":${!!changed},"models":${JSON.stringify(model)},"spentUsd":${spent},\n"phrases":[\n${usable.map((p) => JSON.stringify(p)).join(',\n')}],\n"results":[\n${rowsAsLines}]}\n`);
console.log(`\n${table(done.map(({ config, rows }) => line(config, rows)))}\n\n${file}.md`);
