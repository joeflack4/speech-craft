/** The people of the villager test room, in each style. The room only knows `VillagerModel`, so either side can change alone. */
import type * as THREE from 'three';
import type { CastId, CastStyle, CatHold, CatPose } from '@speech-craft/shared';
import { chibi } from './villager-chibi';
import { Talker } from './villager-rig';

export interface VillagerNow {
  /** In blocks a second. */
  speed: number;
  /** How loud they are speaking just now, 0 to 1. */
  mouth: number;
  /** What they are doing (CAT_POSES), and for how many seconds they have been. Without one: standing or walking by `speed`. */
  pose?: CatPose;
  since?: number;
  holds?: CatHold;
}

export interface VillagerModel {
  /** Feet at the origin, facing -z. */
  object: THREE.Object3D;
  /** How tall they stand, for their bubble and name. */
  height: number;
  /** Every frame. */
  live(dt: number, now: VillagerNow): void;
  dispose(): void;
}

const inChibi = async (id: CastId): Promise<VillagerModel> => {
  const talker = new Talker(`cast-${id}`, chibi(id));
  return { object: talker.root, height: talker.height, live: (dt, now) => talker.live(dt, now), dispose: () => talker.dispose() };
};

/** A style is one way to make somebody. The code and the files of `real` are only fetched when somebody asks for one. */
const STYLES: Record<CastStyle, (id: CastId) => Promise<VillagerModel>> = { chibi: inChibi, real: async (id) => (await import('./villager-real')).makeReal(id) };

/** May take a moment: the `real` ones load files. */
export const makeVillager = (id: CastId, style: CastStyle): Promise<VillagerModel> => STYLES[style](id);
