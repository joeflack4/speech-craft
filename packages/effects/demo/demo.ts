// npm run demo -- "build me a house here"
import { backendsFromEnv, createAgent } from '../dist/index.js';
import { turn, VOXEL_ACTIONS } from './voxel.ts';

const backends = backendsFromEnv();
const agent = createAgent({ actions: VOXEL_ACTIONS, execute: () => ({ ok: true }), deciders: backends.deciders, client: backends.client, engine: backends.service });
console.log(`Deciders: ${backends.deciders.map((d) => d.name).join(' -> ')}. Replies: ${backends.client?.model ?? 'templates'}.`);
const texts = process.argv.slice(2);
for (const text of texts.length ? texts : ['build me a house here']) {
  const start = performance.now();
  const { trace, ...result } = await agent.handle(turn(text), (e) => console.log(`  ... ${e.stage}${e.detail ? `: ${e.detail}` : ''}`));
  console.log(`\n"${text}" (${Math.round(performance.now() - start)} ms)`);
  console.log(JSON.stringify(result, null, 2));
  console.table(trace.map(({ stage, step, decider, question, answer, probability, ms, costUsd, note }) => ({ stage, step, decider, question, answer: typeof answer === 'object' ? JSON.stringify(answer) : answer, p: probability, ms, usd: costUsd?.toFixed(7), note })));
}
