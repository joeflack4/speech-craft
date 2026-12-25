/** The title screen for a browser on another computer: the invite code comes before the list of worlds. */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** The invite code of a join link, `…/#code=ABCD`. What is after the `#` is never sent to the server. */
export const codeFromHash = (hash: string): string => (new URLSearchParams(hash.slice(1)).get('code') ?? '').slice(0, 20);

/** The box where the one who runs a hosted game types their own code. */
export function ownerCodeForm(problem: (message: string) => void): void {
  $('ownerform').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/owner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $<HTMLInputElement>('ownercode').value }) });
      if (!res.ok) { problem((await res.json()).message); return; }
      // Everything the owner may do is set up as the page loads.
      location.reload();
    } catch {
      problem("That didn't work. Try again.");
    }
  };
}

/** Shows the box for the code, and calls `entered` once it was right. */
export function askForCode(problem: (message: string) => void, entered: () => void): void {
  const hidden = ['worldstitle', 'worlds', 'worldbuttons', 'play', 'tutorialstart'];
  const show = (asking: boolean) => {
    for (const id of hidden) $(id).hidden = asking;
    $('codeform').hidden = !asking;
  };
  show(true);
  const linked = codeFromHash(location.hash);
  if (linked) $<HTMLInputElement>('entrycode').value = linked;
  $('codeform').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $<HTMLInputElement>('entrycode').value }) });
      if (!res.ok) { problem((await res.json()).message); return; }
      problem('');
      show(false);
      entered();
    } catch {
      problem("That didn't work. Try again.");
    }
  };
}
