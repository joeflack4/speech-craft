/** The little window for a marker: its words, colour and picture, and saving or deleting it. */
import { MAP, MARKER_COLOURS, MARKER_ICONS, type MapMarker } from '@speech-craft/shared';
import { buttonControl } from '../menu';
import { markerPin } from './map-icons';

/** Without an `id` it is one not saved yet. */
export type Draft = Omit<MapMarker, 'id'> & { id?: string };
export interface Choices { save(draft: Draft): void; remove?(): void; close(): void; redraw(): void }

export function markerForm(draft: Draft, choices: Choices): HTMLElement {
  const form = document.createElement('form');
  form.className = 'mapform';
  const title = document.createElement('h3');
  title.textContent = draft.id ? 'Marker' : 'New marker';
  const label = document.createElement('input');
  label.maxLength = MAP.label;
  label.value = draft.label;
  label.placeholder = 'What is here?';
  label.autocomplete = 'off';
  label.setAttribute('aria-label', 'Label');
  label.oninput = () => { draft.label = label.value; };

  const picker = <T>(name: string, values: readonly T[], picked: () => T, pick: (value: T) => void, show: (button: HTMLButtonElement, value: T) => void) => {
    const row = document.createElement('div');
    row.className = 'mappicks';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', name);
    const paint = () => {
      row.replaceChildren(...values.map((value) => {
        const button = buttonControl('', () => { pick(value); draw(); choices.redraw(); label.focus(); });
        button.setAttribute('aria-pressed', String(picked() === value));
        show(button, value);
        return button;
      }));
    };
    return { row, paint };
  };
  const colours = picker('Colour', MARKER_COLOURS.map((_, i) => i), () => draft.colour, (i) => { draft.colour = i; }, (button, i) => {
    button.style.background = MARKER_COLOURS[i];
    button.setAttribute('aria-label', `Colour ${i + 1}`);
  });
  const icons = picker('Picture', MARKER_ICONS, () => draft.icon, (icon) => { draft.icon = icon; }, (button, icon) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    markerPin(canvas.getContext('2d')!, { colour: draft.colour, icon }, 16, 31);
    button.append(canvas);
    button.setAttribute('aria-label', icon);
  });
  const draw = () => { colours.paint(); icons.paint(); };
  draw();

  const save = buttonControl('Save', () => {});
  save.type = 'submit';
  const row = document.createElement('div');
  row.className = 'controlrow';
  row.append(save, ...(choices.remove ? [buttonControl('Delete', choices.remove)] : []), buttonControl('Cancel', choices.close));
  form.onsubmit = (e) => { e.preventDefault(); choices.save(draft); };
  // Typing here is for the label: M must not close the map, nor E open the bag.
  form.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); choices.close(); }
  };
  form.append(title, label, colours.row, icons.row, row);
  requestAnimationFrame(() => label.focus());
  return form;
}
