// For quiet play tests and for the browser tests in e2e/: the page never gets the real mouse, speaks or listens. The
// capture is pretended, the way a browser does it, so that the game still takes the movement, loses the mouse on Esc and
// opens its menu.
(() => {
  if (window.__noCapture) return;
  window.__noCapture = true;
  const speech = { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech });
  window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  // On the prototype: WebKit can forget what is put on navigator.mediaDevices itself, and the real one would be back.
  if (window.MediaDevices) MediaDevices.prototype.getUserMedia = () => Promise.reject(new Error('no microphone in tests'));
  let locked = null;
  const changed = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  HTMLCanvasElement.prototype.requestPointerLock = function () {
    if (locked !== this) { locked = this; changed(); }
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = () => { if (locked) { locked = null; changed(); } };
  // Esc takes the mouse back and the page doesn't see that press.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !locked) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    document.exitPointerLock();
  }, true);
  // While captured every click goes to what holds the mouse.
  addEventListener('mousedown', (e) => {
    if (!locked || e.target === locked || !e.isTrusted) return;
    e.stopImmediatePropagation();
    locked.dispatchEvent(new MouseEvent('mousedown', e));
  }, true);
  // The harness puts its pointer back in the middle now and then: that is not the player's hand.
  addEventListener('mousemove', (e) => {
    if (!window.__recentre) return;
    window.__recentre = false;
    e.stopImmediatePropagation();
  }, true);
})();
