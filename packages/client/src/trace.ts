/** The "how did Pip decide that?" panel: every closed question, who answered it, and how sure they were. */
import type { CallResult } from '@speech-craft/shared';

interface Entry { stage?: string; step?: number; decider?: string; agent?: string; question?: string; answer?: unknown; probability?: number; ms?: number; costUsd?: number; options?: string[]; node?: string; hop?: number; request?: true; unused?: true; note?: string; rule?: string }

const el = (tag: string, text = '', className = '') => {
  const node = document.createElement(tag);
  node.textContent = text; // never HTML
  if (className) node.className = className;
  return node;
};

const short = (value: unknown): string => {
  if (value === undefined) return '';
  if (value === null) return 'not said';
  const s = Array.isArray(value) ? value.join(' | ') : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return s.length > 90 ? `${s.slice(0, 89)}…` : s;
};

export function renderTrace(panel: HTMLElement, turn: { text: string; reply: string; results: CallResult[]; trace: unknown[]; ms: number }): void {
  const entries = turn.trace as Entry[];
  const used = (list: Entry[]) => {
    const requests = list.filter((e) => e.request).length;
    const cost = list.reduce((sum, e) => sum + (e.costUsd ?? 0), 0);
    return `${requests} request${requests === 1 ? '' : 's'}${cost ? `, about $${cost.toFixed(6)}` : ''}`;
  };
  const style = entries.find((e) => e.stage === 'style');
  const paths = entries.filter((e) => e.stage === 'path').map((e) => (e.answer as string[]).join(' > '));
  const table = el('table');
  const head = el('tr');
  for (const title of ['stage', 'at', 'decider', 'question → answer', 'sure', 'ms']) head.append(el('th', title));
  table.append(head);
  for (const e of entries) {
    if (e.stage === 'style' || e.stage === 'path') continue;
    const row = el('tr', '', e.unused ? 'unused' : '');
    if (e.options) row.title = `Could choose from: ${e.options.join(', ')}`;
    const decider = e.decider ?? e.agent ?? '';
    const said = [e.question ?? e.rule, short(e.answer)].filter(Boolean).join(' → ');
    row.append(
      el('td', `${e.stage ?? ''}${e.step !== undefined ? ` ${e.step + 1}` : ''}`),
      el('td', `${e.hop !== undefined ? `${e.hop}. ` : ''}${(e.node ?? '').replace(/_/g, ' ')}`),
      el('td', decider, `who ${decider}`),
      el('td', [said, e.options && `${e.options.length} options`, e.note, e.unused && 'not needed'].filter(Boolean).join(' · ')),
      el('td', e.probability === undefined ? '' : `${Math.round(e.probability * 100)}%`),
      el('td', e.ms === undefined ? '' : String(e.ms)),
    );
    table.append(row);
  }
  panel.replaceChildren(
    el('h3', 'How Pip decided (F4 to close)'),
    el('p', `You: ${turn.text}`),
    el('p', `Pip: ${turn.reply}`),
    ...(style ? [
      el('p', `Style: ${short(style.answer)} (${style.note ?? ''})`),
      ...paths.map((path) => el('p', path, 'path')),
      el('p', `Deciding: ${style.ms ?? 0} ms, ${used(entries.filter((e) => ['segment', 'intent', 'params'].includes(e.stage ?? '')))}`),
    ] : []),
    el('p', `Everything: ${(turn.ms / 1000).toFixed(1)} s, ${used(entries)}. ${turn.results.map((r) => `${r.action}: ${r.ok ? 'done' : 'failed'}`).join(', ') || 'Nothing changed.'}`),
    table,
  );
}
