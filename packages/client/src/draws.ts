/** The game is drawn with WebGL. A browser that has none is told so in words, on the title screen. */
import * as THREE from 'three';

export function makeRenderer(params: THREE.WebGLRendererParameters): THREE.WebGLRenderer {
  try {
    return new THREE.WebGLRenderer(params);
  } catch (err) {
    // Nothing else on the title screen would work, so only the words stay.
    const app = navigator.userAgent.includes('Electron/');
    document.getElementById('cantdraw')!.textContent = app
      ? "Speech Craft can't draw the game on this computer. Restart the computer or update its graphics driver, then open the game again."
      : "This browser can't draw the game. Try another browser, such as Chrome, Edge or Firefox. Or switch on hardware acceleration in this browser's settings, then load the page again.";
    document.getElementById('start')!.classList.add('cantdraw');
    throw err;
  }
}
