/** The map each player fills in by walking: its limits, and the words for directions that the compass and Pip share. */

export const MAP = {
  /** Chunks whose middle is this close become part of the map. */
  see: 40,
  /** Most chunks one player's map holds. The ones walked longest ago are forgotten first. */
  chunks: 2000,
  /** Most places remembered on one map, and most players' maps in a world. */
  places: 80,
  players: 32,
};

/** A place drawn on the map. */
export interface MapPlace { id: string; kind: string; name: string; x: number; z: number }

const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** North is toward -z, as a player looking with no turn faces. */
export const compassWay = (dx: number, dz: number): string => WAYS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
/** How far, roughly, in words a child can use. */
export function roughly(blocks: number): string {
  if (blocks < 12) return 'right here';
  const near = blocks < 60 ? Math.round(blocks / 10) * 10 : blocks < 150 ? Math.round(blocks / 20) * 20 : Math.round(blocks / 50) * 50;
  return `about ${near} blocks`;
}
