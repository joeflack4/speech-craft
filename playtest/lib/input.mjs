// Real mouse and keyboard input, through Windows itself. The game cannot tell it from a hand on the mouse,
// which is the point: how the browser captures the mouse only shows with real input.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'input.ps1');

export class RealInput {
  constructor() {
    if (process.platform !== 'win32') throw new Error('Real input is only written for Windows so far.');
    this.child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.waiting = [];
    createInterface({ input: this.child.stdout }).on('line', (line) => this.waiting.shift()?.(line.trim()));
  }

  send(command) {
    return new Promise((resolve) => { this.waiting.push(resolve); this.child.stdin.write(command + '\n'); });
  }

  /** Moves the mouse by (dx, dy) in all, in small steps `ms` apart, like a hand. */
  async move(dx, dy, { step = 10, ms = 8 } = {}) {
    const count = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy)) / step));
    const sx = Math.round(dx / count);
    const sy = Math.round(dy / count);
    await this.send(`move ${sx} ${sy} ${count} ${ms}`);
    return [sx * count, sy * count];
  }

  at(x, y) { return this.send(`at ${Math.round(x)} ${Math.round(y)}`); }
  click() { return this.send('click'); }
  /** A Windows virtual key code, for example 27 for Esc. */
  key(code) { return this.send(`key ${code}`); }
  async where() { return (await this.send('where')).split(' ').map(Number); }
  async close() { await this.send('quit'); }
}
