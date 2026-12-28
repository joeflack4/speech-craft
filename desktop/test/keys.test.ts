import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findEnvFile, openKeys, secretBox, serveKeys } from '../keys.cjs';

let dir: string, file: string, hf: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sc-keys-'));
  file = join(dir, 'keys.json');
  // An empty one, so that a real Hugging Face login is never looked at.
  hf = join(dir, 'hf');
});
afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

/** Stands in for Electron's safeStorage: what it writes doesn't hold the key as it is. */
const safe = (available = true) => ({
  isAsyncEncryptionAvailable: async () => available,
  encryptStringAsync: async (text: string) => Buffer.from([...Buffer.from(text)].map((b) => b ^ 0x5a)),
  decryptStringAsync: async (secret: Buffer) => {
    const result = Buffer.from([...secret].map((b) => b ^ 0x5a)).toString();
    if (!/^[\x21-\x7e]+$/.test(result)) throw new Error('not ours');
    return { result, shouldReEncrypt: false };
  },
});
const open = (more: { env?: Record<string, string>; environment?: Record<string, string>; safeStorage?: ReturnType<typeof safe> } = {}) =>
  openKeys({ file, safeStorage: more.safeStorage ?? safe(), environment: { HF_HOME: hf, ...more.environment }, env: { HF_HOME: hf, ...more.environment, ...more.env } });

describe('desktop keys', () => {
  it('saves a key encrypted, hands it to the server at the next start, and never to the page', async () => {
    const keys = await open();
    const answer = await keys.set('typesafe', '  test-key-1\n');
    expect(answer).toMatchObject({ restart: true, keys: { typesafe: { saved: true }, huggingface: { saved: false, other: null } } });
    expect(JSON.stringify([answer, keys.status()])).not.toContain('test-key-1');
    expect(readFileSync(file, 'utf8')).not.toContain('test-key-1');
    const next = await open();
    expect(next.env.TYPESAFE_API_KEY).toBe('test-key-1');
    expect(next.status()).toMatchObject({ restart: false, keys: { typesafe: { saved: true, unreadable: false } } });
    expect(process.env.TYPESAFE_API_KEY).not.toBe('test-key-1');
  });

  it('replaces and removes a key, and goes back to the one in a .env file', async () => {
    const env = { HF_TOKEN: 'test-key-from-file' };
    const keys = await open({ env });
    expect(keys.status().keys.huggingface).toEqual({ saved: false, unreadable: false, other: 'env-file' });
    await keys.set('huggingface', 'test-key-1');
    await keys.set('huggingface', 'test-key-2');
    expect((await open({ env })).env.HF_TOKEN).toBe('test-key-2');
    expect(keys.remove('huggingface').keys.huggingface).toEqual({ saved: false, unreadable: false, other: 'env-file' });
    expect((await open({ env })).env.HF_TOKEN).toBe('test-key-from-file');
  });

  it('says where else a key comes from', async () => {
    mkdirSync(hf);
    writeFileSync(join(hf, 'token'), 'test-key-1');
    const keys = await open({ environment: { TYPESAFE_API_KEY: 'test-key-2' } });
    expect(keys.status().keys).toMatchObject({ typesafe: { other: 'environment' }, huggingface: { other: 'hf-login' } });
    expect(keys.env.HF_TOKEN).toBeUndefined();
  });

  it('stores nothing when it cannot encrypt', async () => {
    const keys = await open({ safeStorage: safe(false) });
    const answer = await keys.set('typesafe', 'test-key-1');
    expect(answer).toMatchObject({ available: false, restart: false, keys: { typesafe: { saved: false } } });
    expect(answer.problem).toMatch(/can't encrypt/);
    expect(() => readFileSync(file)).toThrow();
    const broken = { ...safe(), encryptStringAsync: async () => { throw new Error('test-key-1'); } };
    const failed = await (await open({ safeStorage: broken })).set('typesafe', 'test-key-1');
    expect(failed.problem).toBeTruthy();
    expect(JSON.stringify(failed)).not.toContain('test-key-1');
  });

  it('takes only known names and things that look like keys', async () => {
    const keys = await open();
    for (const [name, value] of [['path', 'test-key-1'], ['__proto__', 'test-key-1'], ['typesafe', 'short'], ['typesafe', 'two words here'], ['typesafe', 'test-key\r\nX: 1'], ['typesafe', 'x'.repeat(401)], ['typesafe', 12345678], ['typesafe', undefined]]) {
      const answer = await keys.set(name as string, value as string);
      expect([answer.restart, !!answer.problem]).toEqual([false, true]);
    }
    expect(keys.remove('toString').restart).toBe(false);
    expect(() => readFileSync(file)).toThrow();
  });

  it('asks for a key again when the saved one cannot be read, without logging it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeFileSync(file, JSON.stringify({ TYPESAFE_API_KEY: Buffer.from('ZZZZZZZZ').toString('base64') }));
    const keys = await open();
    expect(keys.status().keys.typesafe).toMatchObject({ saved: true, unreadable: true });
    expect(keys.env.TYPESAFE_API_KEY).toBeUndefined();
    expect(log).toHaveBeenCalledWith("The saved TYPESAFE_API_KEY can't be read. It has to be entered again.");
    writeFileSync(file, '{oh no');
    expect((await open()).status().keys.typesafe.saved).toBe(false);
  });

  it('refuses a damaged entry, or one saved under another name, and lets the .env key count', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = { TYPESAFE_API_KEY: 'test-key-from-file', HF_TOKEN: 'test-key-from-file' };
    const keys = await open();
    await keys.set('typesafe', 'test-key-1');
    await keys.set('huggingface', 'test-key-2');
    const stored = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ TYPESAFE_API_KEY: stored.HF_TOKEN, HF_TOKEN: stored.TYPESAFE_API_KEY }));
    const encrypted = async (text: string) => (await safe().encryptStringAsync(text)).toString('base64');
    for (const damaged of [null, '', await encrypted(''), await encrypted('TYPESAFE_API_KEY='), await encrypted('test-key-1')]) {
      if (damaged !== null) writeFileSync(file, JSON.stringify({ TYPESAFE_API_KEY: damaged, HF_TOKEN: damaged }));
      const next = await open({ env });
      expect([next.env.TYPESAFE_API_KEY, next.env.HF_TOKEN]).toEqual(['test-key-from-file', 'test-key-from-file']);
      expect(next.status().keys.typesafe).toMatchObject({ saved: true, unreadable: true, other: 'env-file' });
    }
  });

  it('starts when asking about encryption throws, and does not call a saved key usable', async () => {
    await (await open()).set('typesafe', 'test-key-1');
    const keys = await open({ safeStorage: { ...safe(), isAsyncEncryptionAvailable: () => { throw new Error('not ready'); } } });
    expect(keys.status()).toMatchObject({ available: false, keys: { typesafe: { saved: true, unreadable: true } } });
    expect(keys.env.TYPESAFE_API_KEY).toBeUndefined();
    expect(keys.remove('typesafe').keys.typesafe).toEqual({ saved: false, unreadable: false, other: null });
  });

  it('says that a removed key is still in use, and when another variable wins', async () => {
    await (await open()).set('huggingface', 'test-key-1');
    const keys = await open({ env: { LLM_API_KEY: 'test-key-2' } });
    expect(keys.status().keys.huggingface).toMatchObject({ saved: true, overridden: true });
    expect(keys.remove('huggingface').keys.huggingface).toMatchObject({ saved: false, stillUsed: true });
    expect((await keys.set('huggingface', 'test-key-3')).keys.huggingface).not.toHaveProperty('stillUsed');
  });

  it('answers only the game\'s own page in the game\'s window', async () => {
    const handlers: Record<string, (...args: unknown[]) => unknown> = {};
    const win = { webContents: {} };
    const keys = await open();
    serveKeys({ handle: (name: string, run: (...args: unknown[]) => unknown) => { handlers[name] = run; } }, keys, win, (url: string) => url.startsWith('http://ours/'));
    expect(Object.keys(handlers)).toEqual(['keys:status', 'keys:set', 'keys:remove']);
    const page = { sender: win.webContents, senderFrame: { url: 'http://ours/', parent: null } };
    for (const other of [{ sender: {} }, { senderFrame: null }, { senderFrame: { url: 'https://elsewhere/', parent: null } }, { senderFrame: { url: 'http://ours/', parent: {} } }]) {
      expect(await handlers['keys:set']({ ...page, ...other }, 'typesafe', 'test-key-1')).toBeNull();
    }
    expect(keys.status().restart).toBe(false);
    expect(await handlers['keys:set'](page, 'typesafe', 'test-key-1')).toMatchObject({ keys: { typesafe: { saved: true } } });
    expect(await handlers['keys:remove'](page, 'typesafe')).toMatchObject({ keys: { typesafe: { saved: false } } });
  });
});

describe('desktop .env lookup', () => {
  it('takes the named file, then the one in the data folder, then the one next to the exe', () => {
    const [named, userData, exeDir] = [join(dir, 'named.env'), join(dir, 'Speech Craft'), join(dir, 'program')];
    mkdirSync(userData);
    mkdirSync(exeDir);
    const find = (env: Record<string, string> = {}) => findEnvFile({ env, userData, exeDir });
    expect(find()).toBeUndefined();
    writeFileSync(join(exeDir, '.env'), '');
    expect(find()).toBe(join(exeDir, '.env'));
    writeFileSync(join(userData, '.env'), '');
    expect(find()).toBe(join(userData, '.env'));
    expect(find({ SPEECH_CRAFT_ENV_FILE: named })).toBe(join(userData, '.env'));
    writeFileSync(named, '');
    expect(find({ SPEECH_CRAFT_ENV_FILE: named })).toBe(named);
  });
});

/** main.cjs and preload.cjs as they are, with stand-ins for Electron and the game server. No window is opened. */
describe('desktop wiring', () => {
  const require = createRequire(import.meta.url);
  const Module = require('node:module');

  it('gives saved keys to the server alone, and the page only the three calls', async () => {
    const userData = join(dir, 'data'), exeDir = join(dir, 'program');
    mkdirSync(userData);
    mkdirSync(exeDir);
    writeFileSync(join(userData, '.env'), 'HF_TOKEN=test-key-from-file\n');
    writeFileSync(join(userData, 'keys.json'), JSON.stringify({ TYPESAFE_API_KEY: (await safe().encryptStringAsync('TYPESAFE_API_KEY=test-key-1')).toString('base64') }));
    // Not replaced as a whole: loadEnvFile writes to the real one.
    for (const name of ['TYPESAFE_API_KEY', 'HF_TOKEN', 'HF_TOKEN_PATH', 'SPEECH_CRAFT_ENV_FILE', 'PORTABLE_EXECUTABLE_DIR']) vi.stubEnv(name, undefined);
    vi.stubEnv('HF_HOME', hf);

    const handled: Record<string, (...args: any[]) => any> = {};
    const exposed: Record<string, Record<string, (...args: any[]) => unknown>> = {};
    const sent: unknown[][] = [];
    let served: { env: Record<string, string> } | undefined;
    let loaded: () => void;
    const shown = new Promise<void>((resolve) => { loaded = resolve; });
    const moves: Record<string, (event: { preventDefault(): void }, url: string) => void> = {};
    const contents = { on: (name: string, run: (typeof moves)[string]) => { moves[name] = run; }, send() {}, setWindowOpenHandler() {} };
    const electron = {
      app: { whenReady: async () => {}, getPath: (name: string) => (name === 'exe' ? join(exeDir, 'game.exe') : userData), on() {}, requestSingleInstanceLock: () => true, quit() {}, exit() {} },
      BrowserWindow: class {
        webContents = contents;
        setBounds() {} setFullScreen() {} show() {} on() {}
        async loadURL() { loaded(); }
      },
      session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
      shell: {}, dialog: { showErrorBox() {} }, Menu: { setApplicationMenu() {} },
      ipcMain: { handle: (name: string, run: (...args: any[]) => any) => { handled[name] = run; }, on() {} },
      screen: { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 800, height: 600 } }], getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }) },
      safeStorage: safe(),
      contextBridge: { exposeInMainWorld: (name: string, api: Record<string, (...args: any[]) => unknown>) => { exposed[name] = api; } },
      ipcRenderer: { invoke: (...args: unknown[]) => { sent.push(args); }, send() {}, on() {} },
    };
    const load = Module._load;
    vi.spyOn(Module, '_load').mockImplementation(function (this: unknown, request: any, ...rest: any[]) {
      if (request === 'electron') return electron;
      if (request === './build/server.cjs') return { startServer: async (options: typeof served) => { served = options; return { port: 1, close: async () => {} }; } };
      if (request === './port.cjs') return { pickPort: async () => 1 };
      return load.call(this, request, ...rest);
    });
    const logged: unknown[] = [];
    vi.spyOn(console, 'log').mockImplementation((...args) => { logged.push(...args); });
    require('../main.cjs');
    await shown;
    expect([served!.env.TYPESAFE_API_KEY, served!.env.HF_TOKEN]).toEqual(['test-key-1', 'test-key-from-file']);
    expect(process.env.TYPESAFE_API_KEY).toBeUndefined();
    const page = { sender: contents, senderFrame: { url: 'http://127.0.0.1:1/', parent: null } };
    const status = await handled['keys:status'](page);
    expect(status.keys).toMatchObject({ typesafe: { saved: true }, huggingface: { saved: false, other: 'env-file' } });
    expect(JSON.stringify([status, logged])).not.toContain('test-key');

    for (const name of ['will-navigate', 'will-redirect']) {
      const stopped = ['http://127.0.0.1:1/', 'https://elsewhere/'].map((url) => { let no = false; moves[name]!({ preventDefault: () => { no = true; } }, url); return no; });
      expect(stopped).toEqual([false, true]);
    }

    require('../preload.cjs');
    const api = exposed.speechCraftKeys;
    expect(Object.keys(api)).toEqual(['status', 'set', 'remove']);
    api.status();
    api.set('typesafe', 'test-key-2');
    api.remove('typesafe');
    expect(sent).toEqual([['keys:status'], ['keys:set', 'typesafe', 'test-key-2'], ['keys:remove', 'typesafe']]);
  });
});

describe('what is kept for the online worlds', () => {
  it('is encrypted the same way; where the computer cannot, only a game run from source writes it down', async () => {
    const box = await secretBox(safe(), true);
    const sealed = await box!.seal('{"code":"MADEUPCODE"}');
    expect(sealed).not.toContain('MADEUPCODE');
    expect(await box!.open(sealed)).toBe('{"code":"MADEUPCODE"}');
    const broken = { isAsyncEncryptionAvailable: () => { throw new Error('not here'); } } as never;
    for (const none of [safe(false), broken]) {
      expect(await secretBox(none, true)).toBe('memory');
      expect(await secretBox(none, false)).toBeUndefined();
    }
  });
});
