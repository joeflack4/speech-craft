// The keepers' desk: the help service's own element, fetched through this site.
const at = document.getElementById('ui-desk');
const say = (words) => { const p = document.createElement('p'); p.textContent = words; at.replaceChildren(p); };

if (document.documentElement.dataset.help !== 'on') say('The help assistant is not set up on this site.');
else {
  try {
    await import('/api/help/static/desk.js');
    const desk = document.createElement('multipaas-help-desk');
    desk.setAttribute('base', '/api/help');
    desk.setAttribute('staff', 'Wiki keeper');
    const root = document.documentElement;
    desk.setAttribute('theme', root.dataset.theme || 'auto');
    desk.setAttribute('accent', getComputedStyle(root).getPropertyValue('--robot').trim());
    at.replaceChildren(desk);
  } catch {
    say('The help service does not answer right now. Try again in a little while.');
  }
}
