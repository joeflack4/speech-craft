/** The people of the villager test room, in each style. The room only knows `VillagerModel`, so either side can change alone. */
import * as THREE from 'three';
import { castMember, readLook, type CastId, type CastStyle } from '@speech-craft/shared';
import { Person } from './person';
import { coloursOf } from './person-shape';

export interface VillagerModel {
  /** Feet at the origin, facing -z. */
  object: THREE.Object3D;
  /** How tall they stand, for their bubble and name. */
  height: number;
  /** Every frame. `speed` is in blocks a second; `mouth` is how loud they are speaking just now, 0 to 1. */
  live(dt: number, now: { speed: number; mouth: number }): void;
  dispose(): void;
}

/** May take a moment: the `real` ones load files. */
export async function makeVillager(id: CastId, _style: CastStyle): Promise<VillagerModel> {
  const look = readLook(castMember(id)!.look);
  const person = new Person(look, { name: `cast-${id}`, colours: coloursOf(look) });
  return { object: person.root, height: 1.7, live: (dt, { speed }) => person.live(dt, { speed }), dispose: () => person.dispose() };
}
