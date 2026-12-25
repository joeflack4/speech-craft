/**
 * The farm's blocks: tilled soil, our own crops with a block for each stage, and saplings. One byte a block, so nothing
 * extra is saved. Ids 80-99.
 */
import type { BlockDef } from './blocks';

export type CropId = 'goldtuft' | 'moonroot' | 'twirlbean' | 'puffgourd';
export interface Crop {
  id: CropId;
  name: string;
  /** The block ids of its four stages, youngest first. */
  stages: readonly number[];
  /** Seconds for each stage on dry soil. Water nearby halves it. */
  seconds: number;
  /** What digging it ripe gives, besides two seeds. */
  yield: number;
  colour: number;
}
export const STAGES = 4;

const crop = (first: number, id: CropId, name: string, seconds: number, amount: number, colour: number): Crop =>
  ({ id, name, seconds, yield: amount, colour, stages: Array.from({ length: STAGES }, (_, i) => first + i) });

export const CROPS: readonly Crop[] = [
  crop(82, 'goldtuft', 'Goldtuft', 70, 2, 0xf0c33c),
  crop(86, 'moonroot', 'Moonroot', 80, 2, 0xcfd8ff),
  crop(90, 'twirlbean', 'Twirlbean', 90, 2, 0x9a5cd0),
  crop(94, 'puffgourd', 'Puffgourd', 100, 1, 0xf28c38),
];
export const SOIL_ID = 80;
export const WET_SOIL_ID = 81;
export const SAPLING_IDS: readonly number[] = [98, 99];
export const seedsOf = (id: CropId): string => `${id}_seeds`;

const block = (id: number, key: string, name: string, colour: number, more: Partial<BlockDef>): BlockDef =>
  ({ id, key, name, kind: 'crop', top: colour, side: colour, bottom: colour, ...more });
const soil = (id: number, key: string, name: string, colour: number): BlockDef =>
  block(id, key, name, colour, { kind: 'cube', item: 'soil', dig: { seconds: 0.75, tool: 'shovel', drops: [{ item: 'dirt', count: 1 }] } });

const STAGE_NAMES = [(n: string) => `${n} sprout`, (n: string) => `Young ${n.toLowerCase()}`, (n: string) => `Tall ${n.toLowerCase()}`, (n: string) => `Ripe ${n.toLowerCase()}`];

export const FARM_BLOCKS: readonly BlockDef[] = [
  soil(SOIL_ID, 'soil', 'Tilled Soil', 0x7a4c33),
  soil(WET_SOIL_ID, 'wet_soil', 'Wet Soil', 0x55372c),
  ...CROPS.flatMap((c) => c.stages.map((id, stage) => block(id, `${c.id}_${stage}`, STAGE_NAMES[stage](c.name), stage === STAGES - 1 ? c.colour : 0x52b55a, {
    item: seedsOf(c.id),
    dig: { seconds: 0.05, drops: stage === STAGES - 1 ? [{ item: c.id, count: c.yield }, { item: seedsOf(c.id), count: 2 }] : [{ item: seedsOf(c.id), count: 1 }] },
  }))),
  block(SAPLING_IDS[0], 'sapling', 'Sapling', 0x2f9a62, { dig: { seconds: 0.05 } }),
  block(SAPLING_IDS[1], 'sapling_tall', 'Young Tree', 0x2f9a62, { item: 'sapling', dig: { seconds: 0.05 } }),
];
