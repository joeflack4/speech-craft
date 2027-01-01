/** The people of the villager test room, in each style. The room only knows `VillagerModel`, so either side can change alone. */
import type * as THREE from 'three';
import type { CastId, CastStyle } from '@speech-craft/shared';
import { chibi } from './villager-chibi';
import { Talker } from './villager-rig';

export interface VillagerModel {
  /** Feet at the origin, facing -z. */
  object: THREE.Object3D;
  /** How tall they stand, for their bubble and name. */
  height: number;
  /** Every frame. `speed` is in blocks a second; `mouth` is how loud they are speaking just now, 0 to 1. */
  live(dt: number, now: { speed: number; mouth: number }): void;
  dispose(): void;
}

const inChibi = async (id: CastId): Promise<VillagerModel> => {
  const talker = new Talker(`cast-${id}`, chibi(id));
  return { object: talker.root, height: talker.height, live: (dt, now) => talker.live(dt, now), dispose: () => talker.dispose() };
};

/** A style is one way to make somebody. `real` has none of its own yet: put the one that loads its files here. */
const STYLES: Record<CastStyle, (id: CastId) => Promise<VillagerModel>> = { chibi: inChibi, real: inChibi };

/** May take a moment: the `real` ones load files. */
export const makeVillager = (id: CastId, style: CastStyle): Promise<VillagerModel> => STYLES[style](id);
