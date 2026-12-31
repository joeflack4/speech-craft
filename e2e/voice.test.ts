/** Talking to Pip, with a pretend microphone and a pretend speech service (pretend-voice.js). Nothing real is opened. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENGINE, REMOTE, Table, grownUp, holdToTalk, launch, startGame, type GameServer, type Seat } from './harness';

const PRETEND = readFileSync(join(import.meta.dirname, 'pretend-voice.js'), 'utf8');

/** Without speech recognition on the computer, so the browser's own service is used; and with it. */
let plain: GameServer;
let whisper: GameServer;
let programs: string;
let browser: Browser;
let table: Table;

beforeAll(async () => {
  if (REMOTE) return;
  // Files that stand where whisper's would. They are never run: the page's recording is answered before the server.
  programs = mkdtempSync(join(tmpdir(), 'speech-craft-pretend-whisper-'));
  writeFileSync(join(programs, 'program'), '');
  writeFileSync(join(programs, 'model'), '');
  plain = await startGame({ WHISPER_CPP_BIN: join(programs, 'none'), WHISPER_MODEL: join(programs, 'none') });
  whisper = await startGame({ WHISPER_CPP_BIN: join(programs, 'program'), WHISPER_MODEL: join(programs, 'model') });
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  await plain?.close();
  await whisper?.close();
  if (programs) rmSync(programs, { recursive: true, force: true });
});
beforeEach(() => { table = new Table(browser, [PRETEND]); });
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail' || task.result?.errors?.length) await table.keep(task.name);
  await table.clear();
});

const voice = ({ page }: Seat) => page.evaluate(() => (window as any).__voice as { asked: number; open: number; started: number; spoken: string[] });
const set = ({ page }: Seat, patch: Record<string, string>) => page.evaluate((p) => Object.assign((window as any).__voice, p), patch);
const logged = ({ page }: Seat, text: string) => page.locator('#log', { hasText: text }).waitFor();

describe.skipIf(!!REMOTE)('talking to Pip', () => {
  it("through the browser's speech service, after a yes, and Pip answers out loud", async () => {
    const ann = await table.join('Ann', plain.url);
    const { page } = ann;
    await page.evaluate(() => { const box = document.getElementById('helpervoice') as HTMLInputElement; box.checked = true; box.onchange!(new Event('change')); });

    // The notice comes first, and no microphone is opened before the answer.
    await page.keyboard.press('KeyV');
    await page.locator('#forparents h2', { hasText: 'Before the browser listens' }).waitFor();
    expect((await voice(ann)).asked).toBe(0);
    await grownUp(page, '#forparents', 'Yes, let the browser listen');
    await logged(ann, 'Ready! Hold V');
    expect((await voice(ann)).open).toBe(0);

    await set(ann, { says: 'make it night' });
    await holdToTalk(page, async () => {
      await page.waitForFunction(() => (window as any).__voice.started === 1);
      expect(await page.locator('#listeningto').textContent()).toBe("The sound goes to your browser's maker");
    });
    await logged(ann, 'night it is');
    await page.waitForFunction(() => (window as any).__voice.spoken.some((line: string) => /night it is/.test(line)));
    expect((await voice(ann)).open).toBe(0);
    await page.locator('#listening').waitFor({ state: 'hidden' });

    // A service that doesn't work is said so, and not tried again.
    await set(ann, { says: '', serviceFails: 'network' });
    await holdToTalk(page, () => page.waitForFunction(() => (window as any).__voice.started === 2));
    await logged(ann, "speech service isn't working");
    await page.keyboard.press('KeyV');
    await logged(ann, "This browser can't turn speech into words");
    expect((await voice(ann)).started).toBe(2);
  });

  it('not through the service after a no, and a blocked microphone is explained', async () => {
    const ann = await table.join('Ann', plain.url);
    const { page } = ann;
    await page.keyboard.press('KeyV');
    await page.locator('#forparents').getByRole('button', { name: 'No, keep it on this computer' }).click();
    await logged(ann, 'Okay, no listening');
    await page.keyboard.press('KeyV');
    await logged(ann, 'Voice needs a yes first');
    expect((await voice(ann)).asked).toBe(0);

    await page.evaluate(() => localStorage.removeItem('speech-craft-agreed'));
    await page.reload();
    await page.click('#play');
    await page.waitForFunction(() => (window as any).speechcraft?.connection === 'in' && document.getElementById('start')!.hidden);
    await set(ann, { micFails: 'NotAllowedError' });
    await page.keyboard.press('KeyV');
    await grownUp(page, '#forparents', 'Yes, let the browser listen');
    await logged(ann, 'blocking the microphone');
    expect((await voice(ann)).started).toBe(0);
  });

  // Real Safari can record; the WebKit that the tests have on Linux can't.
  const CANT_RECORD = ENGINE === 'webkit' ? ' (skipped: this WebKit has no MediaRecorder)' : '';
  it.skipIf(!!CANT_RECORD)(`through speech recognition on the computer, in the game and from the menu${CANT_RECORD}`, async () => {
    const ann = await table.join('Ann', whisper.url);
    const { page } = ann;
    const sent: number[] = [];
    let words = 'make it night';
    await page.route('**/api/stt', (route) => { sent.push(route.request().postDataBuffer()?.length ?? 0); return route.fulfill({ json: { text: words } }); });

    await holdToTalk(page, async () => {
      await page.waitForFunction(() => (window as any).__voice.open === 1);
      expect(await page.locator('#listeningto').textContent()).toBe('The sound stays on this computer');
    });
    await logged(ann, 'night it is');
    expect(sent).toHaveLength(1);
    expect((await voice(ann)).open).toBe(0);

    // "Talking to Pip" in the menu: the microphone is listed, and a try says what was heard.
    words = 'hello there';
    await page.keyboard.press('KeyP');
    await page.locator('#group-voice > summary').click();
    await page.locator('#microphone option', { hasText: 'Pretend microphone' }).waitFor({ state: 'attached' });
    await page.selectOption('#microphone', 'pretend');
    await page.click('#voicetest');
    await page.waitForFunction(() => (window as any).__voice.open === 1);
    await page.click('#voicetest');
    await page.locator('#voicetried', { hasText: 'I heard: "hello there"' }).waitFor();
    expect(sent).toHaveLength(2);
    expect((await voice(ann)).open).toBe(0);
  });
});
