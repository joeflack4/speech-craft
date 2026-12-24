/** The "how did Pip decide that?" panel: every closed question, who answered it, and how sure they were. */
import type { CallResult } from '@speech-craft/shared';

interface Entry { stage?: string; step?: number; decider?: string; agent?: string; question?: string; answer?: unknown; probability?: number; ms?: number; costUsd?: number; note?: string; rule?: string }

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
  const cost = entries.reduce((sum, e) => sum + (e.costUsd ?? 0), 0);
  const table = el('table');
  const head = el('tr');
  for (const title of ['stage', 'decider', 'question → answer', 'sure', 'ms']) head.append(el('th', title));
  table.append(head);
  for (const e of entries) {
    const row = el('tr');
    const decider = e.decider ?? e.agent ?? '';
    const said = [e.question ?? e.rule, short(e.answer)].filter(Boolean).join(' → ');
    row.append(
      el('td', `${e.stage ?? ''}${e.step !== undefined ? ` ${e.step + 1}` : ''}`),
      el('td', decider, `who ${decider}`),
      el('td', [said, e.note].filter(Boolean).join(' · ')),
      el('td', e.probability === undefined ? '' : `${Math.round(e.probability * 100)}%`),
      el('td', e.ms === undefined ? '' : String(e.ms)),
    );
    table.append(row);
  }
  panel.replaceChildren(
    el('h3', 'How Pip decided (F4 to close)'),
    el('p', `You: ${turn.text}`),
    el('p', `Pip: ${turn.reply}`),
    el('p', `${(turn.ms / 1000).toFixed(1)} s in total${cost ? `, about $${cost.toFixed(5)}` : ''}. ${turn.results.map((r) => `${r.action}: ${r.ok ? 'done' : 'failed'}`).join(', ') || 'Nothing changed.'}`),
    table,
  );
}
