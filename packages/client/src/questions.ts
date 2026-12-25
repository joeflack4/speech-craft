/** The questions on screen that a key answers. Only the newest is shown and hears its keys; the others wait. */
import { registerClientFeature } from './hooks';

export interface Question {
  id: string;
  card: { classList: { toggle(name: string, on: boolean): unknown } };
  /** Answers, if the key is one of its own. */
  key(code: string): boolean;
}

const open: Question[] = [];
const draw = () => open.forEach((q, i) => q.card.classList.toggle('waiting', i < open.length - 1));

/** Asking again what is already asked leaves it where it is in line. */
export function ask(question: Question): void {
  if (!open.some((q) => q.id === question.id)) open.push(question);
  draw();
}

export function withdraw(id: string): void {
  const i = open.findIndex((q) => q.id === id);
  if (i < 0) return;
  open.splice(i, 1)[0].card.classList.toggle('waiting', false);
  draw();
}

export const answerKey = (code: string): boolean => open.at(-1)?.key(code) ?? false;

registerClientFeature({ id: 'questions', key: (_game, code, down) => down && answerKey(code) });
