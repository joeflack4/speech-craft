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
  const available = await safeStorage.isAsyncEncryptionAvailable().catch(() => false);

  const saved = {};
  for (const name of Object.values(NAMES)) {
    if (!available || typeof stored[name] !== 'string') continue;
    try {
      saved[name] = (await safeStorage.decryptStringAsync(Buffer.from(stored[name], 'base64'))).result;
    } catch { console.error(`The saved ${name} can't be read. It has to be entered again.`); }
  }

  const elsewhere = {};
  for (const [id, name] of Object.entries(NAMES)) {
    elsewhere[id] = environment[name] ? 'environment' : env[name] ? 'env-file'
      : id === 'huggingface' && hasHfLogin(env) ? 'hf-login' : null;
  }

  /** Saved or removed since the server read them. */
  let restart = false;

  /** What the page may know: whether each key is set, never the key. */
  const status = (problem) => ({
    available,
    restart,
    keys: Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, {
      saved: name in stored,
      unreadable: available && name in stored && !(name in saved),
      other: elsewhere[id],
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
      secret = (await safeStorage.encryptStringAsync(key)).toString('base64');
    } catch {
      return status("The key couldn't be encrypted, so it wasn't saved.");
    }
    if (!keep({ ...stored, [NAMES[id]]: secret })) return status("The key couldn't be saved.");
    saved[NAMES[id]] = key;
    return status();
  }

  function remove(id) {
    if (!known(id) || !(NAMES[id] in stored)) return status();
    const { [NAMES[id]]: _gone, ...rest } = stored;
    if (!keep(rest)) return status("The key couldn't be removed.");
    delete saved[NAMES[id]];
    return status();
  }

  return { env: { ...env, ...saved }, status, set, remove };
}

/** Only the game's own page, in the game's window, may ask. */
function serveKeys(ipcMain, keys, win, ours) {
  const fromGame = ({ sender, senderFrame }) => sender === win.webContents && !!senderFrame && !senderFrame.parent && ours(senderFrame.url);
  const on = (channel, run) => ipcMain.handle(channel, (event, ...args) => (fromGame(event) ? run(...args) : null));
  on('keys:status', () => keys.status());
  on('keys:set', (id, value) => keys.set(id, value));
  on('keys:remove', (id) => keys.remove(id));
}

module.exports = { openKeys, serveKeys, findEnvFile, NAMES };
