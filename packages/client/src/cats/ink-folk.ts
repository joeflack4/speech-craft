/** The four inked cat people of the river and the forest. */
import type { CatId } from '@speech-craft/shared';
import { boy, girl } from './ink-kids';
import { man } from './ink-man';
import type { Person } from './ink-tailor';
import { woman } from './ink-woman';

/** `detail` is how finely they are made, 1 being all of it. */
export const FOLK: Record<CatId, (detail: number) => Person> = { 'cat-girl': girl, 'cat-woman': woman, 'cat-boy': boy, 'cat-man': man };
