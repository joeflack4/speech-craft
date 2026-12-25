import { World, chunkKey, chunkLight, type Edit } from '@speech-craft/shared';
import { aroundChunk, meshChunk, type ChunkMesh } from './mesher';

export type ToWorker =
  | { type: 'init'; seed: number; gen: number; edits: Edit[] }
  | { type: 'edits'; edits: Edit[] }
  | { type: 'unload'; cx: number; cz: number }
  /** `ifLight` asks for a new mesh only if the chunk's light has changed. */
  | { type: 'mesh'; cx: number; cz: number; ifLight?: boolean };
/** No `mesh` means the one on screen is still right. `light` is from `chunkLight`. */
export interface FromWorker { cx: number; cz: number; mesh?: ChunkMesh; light?: Uint8Array }

let world: World;
/** The light each meshed chunk was last given. */
const lights = new Map<string, Uint8Array>();

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === 'init') { world = new World(msg.seed, msg.gen); world.apply(msg.edits); }
  else if (msg.type === 'edits') world.apply(msg.edits);
  else if (msg.type === 'unload') { world.unload(msg.cx, msg.cz); lights.delete(chunkKey(msg.cx, msg.cz)); }
  else {
    const { cx, cz } = msg;
    const post = (reply: FromWorker, buffers: ArrayBufferLike[] = []) => (self as unknown as Worker).postMessage(reply, buffers as ArrayBuffer[]);
    const around = aroundChunk(world, cx, cz);
    const light = chunkLight(around);
    const key = chunkKey(cx, cz);
    const before = lights.get(key);
    if (msg.ifLight && before && light.every((v, i) => v === before[i])) return post({ cx, cz });
    lights.set(key, light);
    const mesh = meshChunk(world, cx, cz, around, light);
    // A copy goes to the screen, for the things that move about.
    const copy = light.slice();
    post({ cx, cz, mesh, light: copy }, [copy.buffer, ...Object.values(mesh).flatMap((m) => [m.positions.buffer, m.normals.buffer, m.uvs.buffer, m.colors.buffer, m.light.buffer, m.indices.buffer, ...(m.flow ? [m.flow.buffer] : [])])]);
  }
};
