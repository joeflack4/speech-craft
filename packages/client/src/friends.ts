/** "Play with friends" in the menu: open this world to others, and show the code they type. */
import type { Hosting, PlayerInfo } from '@speech-craft/shared';
import { me } from './me';
import { WEB_LINK } from './online';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Friends {
  private hosting: Hosting | null = null;
  private world = '';
  /** In a friend's world, or in an online one. */
  private visiting = false;
  private players: PlayerInfo[] = [];
  private host = false;
  /** Whose removal is waiting for a yes. */
  private asking = '';

  constructor(private readonly remove: (id: string) => void) {
    $('invite').onclick = () => void this.ask('POST');
    $('uninvite').onclick = () => void this.ask('DELETE');
    // Those playing stay; the old code lets nobody else in.
    $('newcode').onclick = () => void this.ask('POST', '/api/friends/code');
  }

  /** Called on entering a world. Players in a browser on another computer can't invite, so they don't see this. */
  entered(world: string, visiting: '' | 'friend' | 'online', host: boolean): void {
    this.world = world;
    this.host = host;
    this.visiting = !!visiting;
    $('visiting').textContent = visiting === 'online'
      ? `This is an online world. Others can join it in the app, under "Online worlds", or in a browser at ${WEB_LINK}. They need the invite code, which the person who runs the online game gives out.`
      : "You are visiting a friend's world. It is saved on their computer.";
    if (!visiting) void this.ask('GET');
    else this.draw();
  }

  showPlayers(players: PlayerInfo[]): void {
    const fewer = players.length < this.players.length;
    this.players = players;
    $('friendnames').textContent = players.length ? `Here now: you, ${players.map((p) => p.name).join(', ')}` : 'Nobody else is here yet.';
    this.drawRemovals();
    // Codes change when somebody is removed.
    if (fewer && !this.visiting) void this.ask('GET');
  }

  /** The host's list of those who can be removed, with a question before it happens. */
  private drawRemovals(): void {
    const button = (label: string, press: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiet';
      b.textContent = label;
      b.onclick = press;
      return b;
    };
    $('removals').replaceChildren(...(this.host ? this.players : []).filter((p) => !p.host).map((p) => {
      const row = document.createElement('div');
      row.className = 'controlrow';
      const text = document.createElement('span');
      if (this.asking !== p.id) {
        text.textContent = p.name;
        row.append(text, button('Remove', () => { this.asking = p.id; this.drawRemovals(); }));
      } else {
        text.textContent = `Are you sure you want to remove ${p.name}? They can't come back with the same code.`;
        row.append(text, button('Yes, remove', () => { this.asking = ''; this.remove(p.id); }), button('No, keep playing', () => { this.asking = ''; this.drawRemovals(); }));
      }
      return row;
    }));
  }

  private async ask(method: 'GET' | 'POST' | 'DELETE', path = '/api/friends'): Promise<void> {
    const button = $<HTMLButtonElement>('invite');
    button.disabled = true;
    $('friendproblem').textContent = '';
    try {
      const res = await fetch(path, {
        method, ...(method === 'POST' && path === '/api/friends' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ world: this.world }) } : {}),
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
    const browser = this.visiting ? undefined : this.hosting?.browser;
    $('browserjoin').hidden = !browser;
    $('browseraddresses').textContent = browser?.addresses.join(' or ') ?? '';
    $('browsercode').textContent = browser?.code ?? '';
    $('friends').hidden = !this.visiting && !this.hosting;
    $('visiting').hidden = !this.visiting;
    // A hosted game is joined by its link, not from a home network.
    $('invite').hidden = open || this.visiting || me.hosted;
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
