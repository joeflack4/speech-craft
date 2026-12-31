/**
 * The switches of "For parents", each through the card a grown-up uses, held to what it says in the page and on the
 * server. The helpers are pretend ones that note what reaches them, and so is the microphone.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENGINE, REMOTE, Table, grownUp, holdToTalk, launch, unfold, type Seat } from './harness';

const ROOT = resolve(import.meta.dirname, '..');
const PRETEND = readFileSync(join(import.meta.dirname, 'pretend-voice.js'), 'utf8');
const VARIABLES = ['WHISPER_CPP_BIN', 'WHISPER_MODEL'] as const;

let browser: Browser;
let table: Table;
let data: string;
let url: string;
let close: () => Promise<void>;
/** What reached the helper that may be a company's, and the one with only the rules on this computer. */
let heard: { online: string[]; offline: string[] };
const before = VARIABLES.map((name) => process.env[name]);

beforeAll(async () => {
  if (!REMOTE) browser = await launch();
});
afterAll(async () => { await browser?.close(); });

beforeEach(async () => {
  if (REMOTE) return;
  data = mkdtempSync(join(tmpdir(), 'speech-craft-parents-e2e-'));
  // Speech recognition that looks set up, so the server has something to refuse. It is never run.
  for (const name of VARIABLES) { process.env[name] = join(data, name); writeFileSync(join(data, name), ''); }
  heard = { online: [], offline: [] };
  const helper = (name: 'online' | 'offline') => ({ handle: async ({ text }: { text: string }) => { heard[name].push(text); return { calls: [], reply: `${name}: ${text}`, emote: 'happy', trace: [] }; } });
  // The server itself, built, so that the helpers can be handed to it.
  const { startServer } = createRequire(import.meta.url)(join(ROOT, 'packages/server/dist/lib.cjs'));
  const server = await startServer({
    port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir: data, clientDir: join(ROOT, 'packages/client/dist'),
    agent: helper('online'), offlineAgent: helper('offline'), env: { SPEECH_CRAFT_ONLINE_URL: 'http://127.0.0.1:9' },
  });
  url = `http://localhost:${server.port}`;
  close = () => server.close();
  table = new Table(browser, [PRETEND]);
});
afterEach(async ({ task }) => {
  if (REMOTE) return;
  if (task.result?.state === 'fail' || task.result?.errors?.length) await table.keep(task.name);
  await table.clear();
  await close();
  VARIABLES.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i]; });
  rmSync(data, { recursive: true, force: true });
});

/** Opens the menu with P, and in it "For parents" with the sum answered. */
async function switches({ page }: Seat): Promise<void> {
  await page.keyboard.press('KeyP');
  await unfold(page, 'parents');
  await page.locator('#group-parents').getByRole('button', { name: 'Open', exact: true }).click();
  await grownUp(page, '#forparents', 'Show the switches');
}
/** Sets one, waits until the server has it, and goes back to the game. */
async function flip(seat: Seat, name: 'helper' | 'voice' | 'chat' | 'friends', on: boolean): Promise<void> {
  const { page } = seat;
  await switches(seat);
  await page.locator(`#switch-${name}`).setChecked(on);
  await expect.poll(async () => (await info(seat)).switches[name]).toBe(on);
  await done(seat);
}
async function done({ page }: Seat): Promise<void> {
  await page.locator('#forparents').getByRole('button', { name: 'Done', exact: true }).click();
  await page.click('#resume');
  await page.locator('#menu').waitFor({ state: 'hidden' });
}
const info = ({ page }: Seat) => page.evaluate(async () => (await fetch('/api/parents')).json());
/** Types into the chat box and sends it, as Enter does. */
async function type({ page }: Seat, text: string): Promise<void> {
  await page.fill('#chatinput', text);
  await page.evaluate(() => (document.getElementById('chatform') as HTMLFormElement).requestSubmit());
}
const logged = ({ page }: Seat, text: string) => page.locator('#log', { hasText: text }).first().waitFor();
const log = ({ page }: Seat) => page.locator('#log').textContent();

describe.skipIf(!!REMOTE)('the switches of "For parents"', () => {
  it("Pip's online helper: nothing goes to it without a yes, or with the switch off", async () => {
    const ann = await table.join('Ann', url);
    const { page } = ann;

    // A wrong answer to the sum shows no switches, and the next try waits.
    await page.keyboard.press('KeyP');
    await unfold(page, 'parents');
    await page.locator('#group-parents').getByRole('button', { name: 'Open', exact: true }).click();
    await page.fill('#forparents form.sum input', '1');
    await page.press('#forparents form.sum input', 'Enter');
    await page.locator('#forparents .wrong', { hasText: 'Not quite' }).waitFor();
    expect(await page.locator('#switch-helper').count()).toBe(0);
    expect(await page.locator('#forparents form.sum input').isDisabled()).toBe(true);
    await page.locator('#forparents').getByRole('button', { name: 'Back', exact: true }).click();
    await page.click('#resume');

    // The first words wait for the notice.
    await type(ann, 'first words');
    await page.locator('#forparents h2', { hasText: 'Before Pip goes online' }).waitFor();
    expect(heard).toEqual({ online: [], offline: [] });
    await grownUp(page, '#forparents', 'Yes, use the online helper');
    await logged(ann, 'online: first words');

    await flip(ann, 'helper', false);
    await type(ann, 'second words');
    await logged(ann, 'offline: second words');
    // Nor if the page asks for it all the same.
    await page.evaluate(() => (window as any).speechcraft.game.send({ type: 'agent_request', text: 'third words', online: true, view: { pos: [0, 40, 0], yaw: 0, pitch: 0 } }));
    await logged(ann, 'offline: third words');
    expect(heard.online).toEqual(['first words']);

    await flip(ann, 'helper', true);
    await type(ann, 'fourth words');
    await logged(ann, 'online: fourth words');

    // The yes can be taken back, and that holds on the server too.
    await switches(ann);
    await page.locator('#agree-helper').uncheck();
    await expect.poll(async () => (await info(ann)).agreed?.yes).toBe(false);
    await done(ann);
    await type(ann, 'fifth words');
    await logged(ann, 'offline: fifth words');
    expect(heard.online).toEqual(['first words', 'fourth words']);
  });

  // Real Safari can record; the WebKit that the tests have on Linux can't.
  const RECORDS = ENGINE !== 'webkit';
  it(`Voice input: off, the page never listens and the server takes no recording${RECORDS ? '' : ' (no recording once it is on again: this WebKit has no MediaRecorder)'}`, async () => {
    const ann = await table.join('Ann', url);
    const { page } = ann;
    let sent = 0;
    await page.route('**/api/stt', (route) => { sent++; return route.fulfill({ json: { text: '' } }); });
    const record = () => page.request.post(`${url}/api/stt`, { headers: { 'Content-Type': 'audio/webm' }, data: 'not a recording' });
    expect(await page.locator('#mic').isVisible()).toBe(true);

    await flip(ann, 'voice', false);
    await page.locator('#mic').waitFor({ state: 'hidden' });
    await page.keyboard.press('KeyV');
    await logged(ann, 'Voice is switched off');
    expect(await page.evaluate(() => (window as any).__voice.asked)).toBe(0);
    expect(sent).toBe(0);
    // Past the page, straight to the server.
    const refused = await record();
    expect([refused.status(), (await refused.json()).error]).toEqual([403, 'voice_off']);

    await flip(ann, 'voice', true);
    await page.locator('#mic').waitFor();
    if (!RECORDS) return;
    await holdToTalk(page, () => page.waitForFunction(() => (window as any).__voice.open === 1));
    await expect.poll(() => sent).toBe(1);
  });

  it('Chat between players: off, nobody reads what another types, to them or to Pip', async () => {
    const ann = await table.join('Ann', url);
    const ben = await table.join('Ben', url);
    await type(ann, '/say before');
    await logged(ben, 'Ann: before');

    await flip(ann, 'chat', false);
    await expect.poll(() => ben.page.getAttribute('#chatinput', 'placeholder')).not.toContain('/say');
    await type(ben, '/say from ben');
    await logged(ben, 'Chat between players is switched off');
    // To Pip: the answer is Ben's alone.
    await type(ben, 'a secret for pip');
    await ben.page.locator('#forparents').getByRole('button', { name: 'No, keep it on this computer' }).click();
    await logged(ben, 'offline: a secret for pip');

    await flip(ann, 'chat', true);
    await type(ben, '/say after');
    await logged(ann, 'Ben: after');
    expect(await log(ann)).not.toContain('from ben');
    expect(await log(ann)).not.toContain('a secret for pip');
  });

  it('Playing with friends: off, no inviting and no joining', async () => {
    const ann = await table.join('Ann', url);
    const { page } = ann;
    const invite = () => page.evaluate(async () => (await fetch('/api/friends', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"world":"main"}' })).status);
    const menu = async () => { await page.keyboard.press('KeyP'); await unfold(page, 'friends'); };
    const shut = () => page.click('#resume');

    await menu();
    await page.click('#invite');
    await page.locator('#invited').waitFor();
    await shut();

    await flip(ann, 'friends', false);
    await menu();
    expect(await page.locator('#invite').isVisible()).toBe(false);
    await shut();
    expect(await invite()).toBe(403);
    // Joining a friend's world with a code, straight to the server.
    const refused = await page.evaluate(() => new Promise<string>((done) => {
      const ws = new WebSocket(`ws://${location.host}/join?code=AAAA-AAAA-AAAA`);
      ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', name: 'Ann' }));
      ws.onmessage = (e) => { const msg = JSON.parse(e.data); if (msg.type === 'error' || msg.type === 'welcome') { done(msg.message ?? msg.type); ws.close(); } };
    }));
    expect(refused).toContain('Playing with friends is switched off');

    // The title screen offers no friend to join, also after the page is loaded again.
    await page.reload();
    await page.locator('#worlds button').first().waitFor();
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('no-friends'))).toBe(true);
    expect(await page.locator('#joinfriend').isVisible()).toBe(false);
    await page.click('#parentsopen');
    await grownUp(page, '#forparents', 'Show the switches');
    expect(await page.locator('#switch-friends').isChecked()).toBe(false);
    await page.locator('#switch-friends').check();
    await page.locator('#joinfriend').waitFor({ state: 'attached' });
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('no-friends'))).toBe(false);
    // Back in the world, it can be opened to friends again.
    await page.locator('#forparents').getByRole('button', { name: 'Done', exact: true }).click();
    await page.click('#play');
    await page.waitForFunction(() => (window as any).speechcraft.connection === 'in' && document.getElementById('start')!.hidden);
    expect(await invite()).toBe(200);
  });
});
