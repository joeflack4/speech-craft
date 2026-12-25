/** Developer, "How Pip thinks": switches between ways of deciding, from the next message on, for everyone in the world. */
import { registerDeveloperSection } from '../hooks';
import { note, para, settingControls, withInfo } from '../menu';

const styles = () => [
  para('**One flat list:** everything Pip can do in one question, then the details.'),
  para('**Tree: kind first:** is it building, crafting, fighting...? Then which one of those, then the details.'),
  para('**Tree, all at once:** the same tree, asked in one go. Fewer waits, but it costs more.'),
  para('**Graph: step by step:** hops from question to question, and can turn back or find a second request.'),
];

registerDeveloperSection({
  id: 'thinking', title: 'How Pip thinks', order: 5,
  render(root, game) {
    const [style, ...rest] = settingControls(game, 'thinking');
    root.append(note('Changes count from your next message, for everyone in this world. Press F4 to see how Pip decided.'), withInfo(style, 'the styles', styles), ...rest);
  },
});
