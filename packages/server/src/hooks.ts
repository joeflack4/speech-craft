/** Where features plug into the server. Call these when a feature's file loads; see docs/entities.md. */
import type { Edit, Vec3, WorldSettings } from '@speech-craft/shared';
import type { Entity, Game, GamePlayer } from './game';

/** `pip`: the player's helper struck, on their behalf. */
export type HurtBy = { player?: GamePlayer; entity?: Entity; cause?: string; pip?: boolean };

export interface Behaviour {
  /** Called every tick while a player is near. Set where it walks with game.moveToward and friends. */
  tick?(entity: Entity, game: Game, dt: number): void;
  /** True if this blow or shot does it no harm: shots pass, and a player's blow reaches `hurt` with 0. */
  spared?(entity: Entity, by: HurtBy): boolean;
  /** How much of a blow gets through, such as less for a tougher form. */
  takes?(entity: Entity, game: Game, amount: number): number;
  hurt?(entity: Entity, game: Game, amount: number, by: HurtBy): void;
  died?(entity: Entity, game: Game, by: HurtBy): void;
  /** A player used it (right click). */
  interact?(entity: Entity, game: Game, player: GamePlayer): void;
}

export interface System {
  id: string;
  /** Once, when a world opens. Saved entities and data are already there. */
  start?(game: Game): void;
  /** Every tick while anyone is in the world. */
  tick?(game: Game, dt: number): void;
  playerJoined?(game: Game, player: GamePlayer): void;
  playerLeft?(game: Game, player: GamePlayer): void;
  playerDied?(game: Game, player: GamePlayer, cause: string): void;
  playerRespawned?(game: Game, player: GamePlayer): void;
  /** Return a different amount to change the damage, such as for armor. 0 stops it. `from` is where the blow came from. */
  playerHurt?(game: Game, player: GamePlayer, amount: number, cause: string, from?: Vec3): number | void;
  /** Return a different amount, such as for a sword. */
  playerAttacks?(game: Game, player: GamePlayer, entity: Entity | undefined, amount: number): number | void;
  /** A player wants to change a block by hand. Return false to refuse it. */
  allowEdit?(game: Game, player: GamePlayer, edit: Edit): boolean | void;
  /** After a change by hand. `previous` is the block that was there. */
  edited?(game: Game, player: GamePlayer, edit: Edit, previous: number): void;
  /** A player used a block (right click). */
  useBlock?(game: Game, player: GamePlayer, block: Vec3): void;
  entityDied?(game: Game, entity: Entity, by: HurtBy): void;
  settingsChanged?(game: Game, before: WorldSettings): void;
}

export type ClientMessageHandler = (game: Game, player: GamePlayer, data: unknown) => void;

export const behaviours = new Map<string, Behaviour>();
export const systems: System[] = [];
export const clientMessages = new Map<string, ClientMessageHandler>();
/** Those only the host may send: what the Developer menu does. */
export const hostMessages = new Set<string>();

/** What entities of a kind do. A plain function is their tick. */
export function registerBehaviour(kind: string, behaviour: Behaviour | NonNullable<Behaviour['tick']>): void {
  if (behaviours.has(kind)) throw new Error(`Behaviour for "${kind}" is registered twice`);
  behaviours.set(kind, typeof behaviour === 'function' ? { tick: behaviour } : behaviour);
}
export function registerSystem(system: System): void {
  if (systems.some((s) => s.id === system.id)) throw new Error(`System "${system.id}" is registered twice`);
  systems.push(system);
}
/** Handles { type: 'feature', name } from a client. The data is untrusted: check it. */
export function registerClientMessage(name: string, handler: ClientMessageHandler, { host = false } = {}): void {
  if (clientMessages.has(name)) throw new Error(`Client message "${name}" is registered twice`);
  clientMessages.set(name, handler);
  if (host) hostMessages.add(name);
}
