/** Where features plug into the client. Call these when a feature's file loads; see docs/entities.md. */
import type { Label } from './label';
import type * as THREE from 'three';
import type { Batch } from './batch';
import type { CallResult, ClientMessage, Edit, EntityView, Look, RayHit, ServerMessage, SettingValue, SettingsPatch, Vitals, World, WorldSettings } from '@speech-craft/shared';
import type { Player } from './player';

/** What a feature can see and do. Only valid once a world has been entered. */
export interface ClientGame {
  readonly me: { id: string; vitals: Vitals; look: Look };
  readonly player: Player;
  readonly world: World;
  readonly scene: THREE.Scene;
  /** Draws plain boxes and shared shapes together (batch.ts). */
  readonly batch: Batch;
  readonly settings: WorldSettings;
  readonly entities: ReadonlyMap<string, EntityView>;
  /** The block picked in the hotbar, or air if something else is. */
  readonly heldBlock: number;
  /** Which hotbar slot is picked, from 0. */
  readonly selectedSlot: number;
  redrawHotbar(): void;
  /** The picture of a block, as the hotbar shows it. */
  blockIcon(block: number): HTMLCanvasElement;
  /** Puts a block in the picked hotbar slot. */
  holdBlock(block: number): void;
  /** Picks a hotbar slot, 0 to 8. */
  selectSlot(slot: number): void;
  /** 0 to 1; 0.5 is noon. */
  readonly dayTime: number;
  /** When the frame being drawn began and ended, in ms: what a feature lets the player steer moves through all of it (steps.ts). */
  readonly frameSpan: readonly [number, number];
  mod(id: string): boolean;
  options<T extends Record<string, SettingValue>>(feature: string): T;
  send(msg: ClientMessage): void;
  /** Reaches the server's registerClientMessage(name). */
  tell(name: string, data?: unknown): void;
  changeSettings(patch: SettingsPatch): void;
  /** Changes a block here at once, and asks the server to. */
  edit(edit: Edit): void;
  /** How strongly Pip's lantern flickers, 0 to 1. False if Pip is hidden or the flicker is switched off. */
  lantern(strength: number): boolean;
  /** A short line at the top of the screen. */
  hint(text: string, seconds?: number): void;
  log(text: string): void;
  /**
   * Colours the whole screen, such as 'rgba(200, 20, 20, 0.35)', until cleared with null. `id` keeps features apart.
   * `pulse` makes it breathe slowly.
   */
  tint(id: string, colour: string | null, pulse?: boolean): void;
  /** Loops a track (public/music/<track>.ogg) instead of the usual music, until cleared with null. Respects mute and volume. */
  music(id: string, track: string | null): void;
  /** Shows a feature's own window, such as an inventory, and frees the mouse. Esc closes it. */
  openPanel(content: HTMLElement, onClose?: () => void): void;
  /** `byEsc` when the Esc key closed it: the mouse is then captured once the key is up. */
  closePanel(byEsc?: boolean): void;
  readonly panelOpen: boolean;
  readonly menuOpen: boolean;
  closeMenu(): void;
  /** Playing on the computer that runs the game. */
  readonly host: boolean;
  /** The saved world we are in, or 'friend' when visiting someone else's. */
  readonly worldId: string;
}

export interface EntityModel {
  /** Feet at the origin, facing -z. Use materials of its own: they flash when it is hit. */
  object: THREE.Object3D;
  /** Every frame. `speed` is how fast it is walking, in blocks a second; `time` is in seconds. */
  update?(entity: EntityView, dt: number, info: { speed: number; time: number }): void;
  dispose?(): void;
  /** Its own way of going once beaten, instead of shrinking. `left` runs from 1 to 0. */
  leaving?(left: number, dt: number): void;
}

export interface ClientFeature {
  id: string;
  /** Entered a world. Settings, entities and vitals are ready. Events already going on follow. */
  entered?(game: ClientGame): void;
  /** Nine slots to show instead of the creative blocks, or null to leave those. */
  hotbar?(game: ClientGame): HotbarSlot[] | null;
  frame?(game: ClientGame, dt: number): void;
  settingsChanged?(game: ClientGame): void;
  vitalsChanged?(game: ClientGame): void;
  died?(game: ClientGame, cause: string): void;
  respawned?(game: ClientGame): void;
  /** Every message from the server, before the game acts on it: the world and entities are still as they were. */
  message?(game: ClientGame, msg: ServerMessage): void;
  /** This player is about to change a block by hand: the old one is still there. */
  editing?(game: ClientGame, edit: Edit): void;
  /** This player changed a block by hand. The server can still refuse it. */
  edited?(game: ClientGame, edit: Edit): void;
  /** Pip finished something this player asked for. */
  pipDid?(game: ClientGame, results: CallResult[]): void;
  /** The player typed or spoke this. Return true to keep it from Pip. `online` asks, as for Pip, whether it may go to a model. */
  said?(game: ClientGame, text: string, online: () => Promise<boolean>): boolean | void;
  /** While playing. Return true to stop the usual action. `down` is false on release; `at` is when, in ms. */
  key?(game: ClientGame, code: string, down: boolean, at: number): boolean | void;
  /** Button 0 is left, 2 is right. `block` and `entity` are what is under the crosshair. Return true to stop the usual action. */
  mouse?(game: ClientGame, button: number, down: boolean, aim: Aim): boolean | void;
}
/** One slot of a feature's own hotbar. `block` is the block it places, or 0. */
export interface HotbarSlot { name: string; block: number; contents: Node[]; label?: Label }
/** `player` is another player's id, for a left click that would hurt them; `block` and `entity` are then null. */
export interface Aim { entity: EntityView | null; block: RayHit | null; player?: string }

export type MessageHandler = (game: ClientGame, data: any) => void;
export interface EventHandler {
  start?(game: ClientGame, payload: Record<string, any>, elapsed: number): void;
  stop?(game: ClientGame, payload: Record<string, any>): void;
}
/**
 * The menu's groups (index.html). `top` is always in view; the others are folded until the player opens them, and one
 * with nothing to show is not there at all.
 */
export type MenuGroup = 'top' | 'friends' | 'play' | 'world' | 'pip' | 'voice' | 'parents' | 'developer';
export interface MenuSection {
  id: string;
  title: string;
  /** Which group of the menu it is in; `world` ("This world") without one. Not used for sections of Developer. */
  group?: MenuGroup;
  /** Lower comes first within its group. Mods is 50. */
  order?: number;
  /** Only for the player on the computer that hosts. */
  host?: boolean;
  /** Fills the section. Called on entering a world and whenever its settings change. */
  render(root: HTMLElement, game: ClientGame): void;
}

export const entityModels = new Map<string, (entity: EntityView) => EntityModel>();
export const features: ClientFeature[] = [];
export const messageHandlers = new Map<string, MessageHandler>();
export const eventHandlers = new Map<string, EventHandler[]>();
export const menuSections: MenuSection[] = [];
export const developerSections: MenuSection[] = [];

const once = (list: { id: string }[], id: string, what: string) => { if (list.some((x) => x.id === id)) throw new Error(`${what} "${id}" is registered twice`); };

export function registerEntityModel(kind: string, make: (entity: EntityView) => EntityModel): void {
  if (entityModels.has(kind)) throw new Error(`Model for "${kind}" is registered twice`);
  entityModels.set(kind, make);
}
export function registerClientFeature(feature: ClientFeature): void { once(features, feature.id, 'Feature'); features.push(feature); }
/** Handles what the server sends with game.tell(name, data). */
export function registerServerMessage(name: string, handler: MessageHandler): void {
  if (messageHandlers.has(name)) throw new Error(`Server message "${name}" is registered twice`);
  messageHandlers.set(name, handler);
}
/** Follows a world event started on the server with game.startEvent(name). */
export function registerWorldEvent(name: string, handler: EventHandler): void { eventHandlers.set(name, [...(eventHandlers.get(name) ?? []), handler]); }
export function registerMenuSection(section: MenuSection): void { once(menuSections, section.id, 'Menu section'); menuSections.push(section); }
/** A sub-section of Developer. */
export function registerDeveloperSection(section: MenuSection): void { once(developerSections, section.id, 'Developer section'); developerSections.push(section); }
