/** The soundtrack. Files are rendered by packages/client/music/render.mjs into public/music/<id>.ogg. */
export interface Track { id: string; name: string }

export const TITLE_TRACKS: readonly Track[] = [
  { id: 'lantern-hello', name: 'Lantern Hello' },
  { id: 'blueprint-morning', name: 'Blueprint Morning' },
  { id: 'teacup-harbour', name: 'Teacup Harbour' },
  { id: 'tin-star-lullaby', name: 'Tin Star Lullaby' },
];

export const GAME_TRACKS: readonly Track[] = [
  { id: 'moss-and-morning-light', name: 'Moss and Morning Light' },
  { id: 'grass-as-tall-as-me', name: 'Grass as Tall as Me' },
  { id: 'rain-on-the-workbench', name: 'Rain on the Workbench' },
  { id: 'under-the-quiet-hill', name: 'Under the Quiet Hill' },
  { id: 'kite-weather', name: 'Kite Weather' },
  { id: 'one-lamp-left-on', name: 'One Lamp Left On' },
];

export const trackName = (id: string): string => [...TITLE_TRACKS, ...GAME_TRACKS].find((t) => t.id === id)?.name ?? id;
