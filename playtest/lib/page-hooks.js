// Runs in the game's page before anything of the game's does. Keeps what the game sends and hears, for waiting on.
(() => {
  if (window.__play) return;
  const play = (window.__play = { sent: { edit: 0 }, got: [], edited: 0 });
  // Pip never speaks aloud in a play test, in a real run too.
  if (window.speechSynthesis) speechSynthesis.speak = () => {};
  const heard = new WeakSet();
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    if (!heard.has(this)) {
      heard.add(this);
      this.addEventListener('message', (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'edits') play.edited = performance.now();
          // A wince is over in a blink, which a slow page may never draw.
          if (msg.type === 'entity_update') for (const c of msg.changes) if (c.state?.hurt) play.got.push({ type: 'wince', id: c.id });
          if (['agent_event', 'chat', 'feature', 'entity_damage', 'entity_remove', 'world_event', 'player_death'].includes(msg.type)) play.got.push(msg);
        } catch { /* not ours */ }
      });
    }
    try { const { type } = JSON.parse(data); play.sent[type] = (play.sent[type] ?? 0) + 1; } catch { /* not ours */ }
    return send.call(this, data);
  };
})();
