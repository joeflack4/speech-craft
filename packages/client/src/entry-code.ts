/** The title screen for a browser on another computer: the invite code comes before the list of worlds. */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Shows the box for the code, and calls `entered` once it was right. */
export function askForCode(problem: (message: string) => void, entered: () => void): void {
  const hidden = ['worldstitle', 'worlds', 'worldbuttons', 'play', 'tutorialstart'];
  const show = (asking: boolean) => {
    for (const id of hidden) $(id).hidden = asking;
    $('codeform').hidden = !asking;
  };
  show(true);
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
