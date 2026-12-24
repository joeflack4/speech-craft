/** "Play with friends" in the menu: open this world to others, and show the code they type. */
import type { Hosting } from '@speech-craft/shared';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Friends {
  private hosting: Hosting | null = null;
  private world = '';
  private visiting = false;

  constructor() {
    $('invite').onclick = () => void this.ask('POST');
    $('uninvite').onclick = () => void this.ask('DELETE');
  }

  /** Called on entering a world. Players in a browser on another computer can't invite, so they don't see this. */
  entered(world: string, visiting: boolean): void {
    this.world = world;
    this.visiting = visiting;
    if (!visiting) void this.ask('GET');
    else this.draw();
  }

  showPlayers(names: string[]): void {
    $('friendnames').textContent = names.length ? `Here now: you, ${names.join(', ')}` : 'Nobody else is here yet.';
  }

  private async ask(method: 'GET' | 'POST' | 'DELETE'): Promise<void> {
    const button = $<HTMLButtonElement>('invite');
    button.disabled = true;
    $('friendproblem').textContent = '';
    try {
      const res = await fetch('/api/friends', {
        method, ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ world: this.world }) } : {}),
      });
      const answer = await res.json();
      if (res.ok) this.hosting = answer;
      else if (method !== 'GET') $('friendproblem').textContent = answer.message;
    } catch {
      if (method !== 'GET') $('friendproblem').textContent = "That didn't work. Try again.";
    } finally {
      button.disabled = false;
      this.draw();
    }
  }

  private draw(): void {
    const open = this.hosting?.world === this.world && !this.visiting;
    const codes = open ? this.hosting!.codes : [];
    $('friends').hidden = !this.visiting && !this.hosting;
    $('visiting').hidden = !this.visiting;
    $('invite').hidden = open || this.visiting;
    $('invited').hidden = !open;
    $('invitecode').textContent = codes[0]?.code ?? 'No network found';
    $('othercodes').hidden = codes.length < 2;
    $('othercodelist').replaceChildren(...codes.slice(1).map(({ network, code }) => {
      const line = document.createElement('div');
      line.textContent = `${network}: ${code}`;
      return line;
    }));
  }
}
