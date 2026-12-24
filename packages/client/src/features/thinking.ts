/** Developer, "How Pip thinks": switches between ways of deciding, from the next message on, for everyone in the world. */
import { registerDeveloperSection } from '../hooks';
import { note, settingControls } from '../menu';

registerDeveloperSection({
  id: 'thinking', title: 'How Pip thinks', order: 5,
  render(root, game) {
    root.append(note('Changes count from your next message, for everyone in this world. Press F4 to see how Pip decided.'), ...settingControls(game, 'thinking'));
  },
});
