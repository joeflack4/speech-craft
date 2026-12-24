import { World, type Edit } from '@speech-craft/shared';
import { meshChunk } from './mesher';

export type ToWorker =
  | { type: 'init'; seed: number; gen: number; edits: Edit[] }
  | { type: 'edits'; edits: Edit[] }
  | { type: 'unload'; cx: number; cz: number }
  | { type: 'mesh'; cx: number; cz: number };

let world: World;

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === 'init') { world = new World(msg.seed, msg.gen); world.apply(msg.edits); }
  else if (msg.type === 'edits') world.apply(msg.edits);
  else if (msg.type === 'unload') world.unload(msg.cx, msg.cz);
  else {
    const mesh = meshChunk(world, msg.cx, msg.cz);
    const buffers = Object.values(mesh).flatMap((m) => [m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.colors.buffer, m.indices.buffer]);
    (self as unknown as Worker).postMessage({ cx: msg.cx, cz: msg.cz, mesh }, buffers as ArrayBuffer[]);
  }
};
