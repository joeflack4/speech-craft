/** A device whose main way of pointing is a finger. The game has no touch controls, so it names no mouse or keys there. */
const coarse = matchMedia('(pointer: coarse)');
export const onTouch = (): boolean => coarse.matches;
export const TOUCH_HINT = 'To move and build you need a mouse and a keyboard';
export const TOUCH_PLACEHOLDER = 'Ask Pip…';
