/** Where a game is played: on this page's own server, a friend's, or the web version from the app. */
export type Place = 'here' | 'friend' | 'online';

/**
 * A random id for this tab, so that the server knows who comes back, and Pip still knows what "it" is. Whoever has it can
 * take the player up, and each server gets to know the one it is told: so each kind of place has its own.
 */
export function tabSession(place: Place, store: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage): string {
  const key = place === 'here' ? 'speech-craft-session' : `speech-craft-session-${place}`;
  let id = store.getItem(key);
  // getRandomValues, unlike randomUUID, also works over plain http on a home network.
  if (!id) store.setItem(key, (id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')));
  return id;
}
