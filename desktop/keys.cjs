/**
 * The helper's keys on this computer. Those typed in the game are kept in keys.json in the app's data folder, encrypted
 * for this Windows user. Nothing here gives a key back to the page, or puts one in the log or in a message.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** What the page calls them, and the variables the game server reads. */
const NAMES = { typesafe: 'TYPESAFE_API_KEY', huggingface: 'HF_TOKEN' };

/** Printable, with no spaces: it goes into a header of a request. */
const KEY = /^[\x21-\x7e]{8,400}$/;

/** The first of: $SPEECH_CRAFT_ENV_FILE, .env in the app's data folder, .env next to the exe. */
function findEnvFile({ env, userData, exeDir }) {
  return [env.SPEECH_CRAFT_ENV_FILE, path.join(userData, '.env'), path.join(exeDir, '.env')].find((f) => f && fs.existsSync(f));
}

/** Is there a token from `hf auth login`, which the helper picks up by itself? Only its size is looked at. */
function hasHfLogin(env) {
  const file = env.HF_TOKEN_PATH ?? path.join(env.HF_HOME ?? path.join(os.homedir(), '.cache', 'huggingface'), 'token');
  try { return fs.statSync(file).size > 0; } catch { return false; }
}

/**
 * `environment` is what Windows gave the app, `env` the same after the .env file was read. `keys.env` is `env` with the
 * saved keys over it: it goes to the game server only, so that they don't reach other programs the app starts.
 */
async function openKeys({ file, safeStorage, environment, env }) {
  let stored = {};
  try { stored = { ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* none yet, or a broken file */ }
  let available = false;
  // It may also throw at once, and the game has to start either way.
  try { available = await safeStorage.isAsyncEncryptionAvailable(); } catch { /* then nothing is saved */ }

  const saved = {};
  for (const name of Object.values(NAMES)) {
    if (!available || typeof stored[name] !== 'string') continue;
    try {
      // The name is encrypted with the key, so that one saved as another is refused.
      const { result } = await safeStorage.decryptStringAsync(Buffer.from(stored[name], 'base64'));
      const key = result.startsWith(`${name}=`) ? result.slice(name.length + 1) : '';
      if (!KEY.test(key)) throw new Error('damaged');
      saved[name] = key;
    } catch { console.error(`The saved ${name} can't be read. It has to be entered again.`); }
  }
  /** What the server started with, and goes on using until the game is closed. */
  const used = new Set(Object.keys(saved));
  const started = { ...env, ...saved };

  const elsewhere = {};
  for (const [id, name] of Object.entries(NAMES)) {
    elsewhere[id] = environment[name] ? 'environment' : env[name] ? 'env-file'
      : id === 'huggingface' && hasHfLogin(env) ? 'hf-login' : null;
  }

  /** Saved or removed since the server read them. */
  let restart = false;
  const removed = new Set();

  /** What the page may know: whether each key is set, never the key. */
  const status = (problem) => ({
    available,
    restart,
    keys: Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, {
      saved: name in stored,
      unreadable: name in stored && !(name in saved),
      other: elsewhere[id],
      ...(removed.has(name) ? { stillUsed: true } : {}),
      // config.ts: LLM_API_KEY comes before the Hugging Face token.
      ...(id === 'huggingface' && env.LLM_API_KEY ? { overridden: true } : {}),
    }])),
    ...(problem ? { problem } : {}),
  });

  function keep(next) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(next));
      fs.renameSync(`${file}.tmp`, file);
    } catch {
      return false;
    }
    stored = next;
    restart = true;
    return true;
  }

  const known = (id) => typeof id === 'string' && Object.hasOwn(NAMES, id);

  async function set(id, value) {
    const key = typeof value === 'string' ? value.trim() : '';
    if (!known(id) || !KEY.test(key)) return status("That doesn't look like a key. Copy the whole key and paste it here.");
    if (!available) return status("This computer can't encrypt keys, so it wasn't saved.");
    let secret;
    try {
      secret = (await safeStorage.encryptStringAsync(`${NAMES[id]}=${key}`)).toString('base64');
    } catch {
      return status("The key couldn't be encrypted, so it wasn't saved.");
    }
    if (!keep({ ...stored, [NAMES[id]]: secret })) return status("The key couldn't be saved.");
    saved[NAMES[id]] = key;
    removed.delete(NAMES[id]);
    return status();
  }

  function remove(id) {
    if (!known(id) || !(NAMES[id] in stored)) return status();
    const { [NAMES[id]]: _gone, ...rest } = stored;
    if (!keep(rest)) return status("The key couldn't be removed.");
    delete saved[NAMES[id]];
    if (used.has(NAMES[id])) removed.add(NAMES[id]);
    return status();
  }

  return { env: started, status, set, remove };
}

/**
 * The same encryption for what the game server keeps for the online worlds. Where this computer can't encrypt, the
 * installed app keeps it in memory only; run from source, it is written down as it is.
 */
async function secretBox(safeStorage, packaged) {
  let available = false;
  try { available = await safeStorage.isAsyncEncryptionAvailable(); } catch { /* then it can't */ }
  if (!available) return packaged ? 'memory' : undefined;
  return {
    seal: async (text) => (await safeStorage.encryptStringAsync(text)).toString('base64'),
    open: async (sealed) => (await safeStorage.decryptStringAsync(Buffer.from(sealed, 'base64'))).result,
  };
}

/** Only the game's own page, in the game's window, may ask. */
function serveKeys(ipcMain, keys, win, ours) {
  const fromGame = ({ sender, senderFrame }) => sender === win.webContents && !!senderFrame && !senderFrame.parent && ours(senderFrame.url);
  const on = (channel, run) => ipcMain.handle(channel, (event, ...args) => (fromGame(event) ? run(...args) : null));
  on('keys:status', () => keys.status());
  on('keys:set', (id, value) => keys.set(id, value));
  on('keys:remove', (id) => keys.remove(id));
}

module.exports = { openKeys, secretBox, serveKeys, findEnvFile, NAMES };
