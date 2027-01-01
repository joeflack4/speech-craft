/** The cat people of the villager test room, in each style. A style's code and files are fetched when somebody asks for it. */
import { catMember, type CatId, type CatStyle } from '@speech-craft/shared';
import type { VillagerModel } from '../villager-models';

const STYLES: Record<CatStyle, (id: CatId) => Promise<VillagerModel>> = {
  paper: async (id) => (await import('./paper')).makePaper(id),
  ink: async (id) => (await import('./ink')).makeInk(id),
  paint: async (id) => (await import('./paint')).makePaint(id),
  semi: async (id) => (await import('./semi')).makeSemi(id),
  life: async (id) => (await import('./life')).makeLife(id),
};

export const makeCat = (id: CatId, style: CatStyle): Promise<VillagerModel> => {
  if (!catMember(id)) throw new Error(`no cat called ${id}`);
  return STYLES[style](id);
};
