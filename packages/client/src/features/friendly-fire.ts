/** The switch for players hurting each other, and saying in the chat when it changes. */
import { FRIENDLY_FIRE, featureSettings } from '@speech-craft/shared';
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { para, settingControls, withInfo } from '../menu';

registerMenuSection({
  id: 'friendly-fire', title: 'Playing together', group: 'friends',
  render(root, game) {
    root.append(withInfo(settingControls(game, FRIENDLY_FIRE)[0], 'friendly fire', () => [
      para('**On:** in survival, your blows and arrows hurt other players, as they would a creature. Armour and shields soften them.'),
      para('**Off:** a blow on another player does nothing, and arrows pass through them.'),
      para('It is for **survival**: in creative nobody is hurt. This switch is for everyone in the world. Pip never hurts players.'),
    ]));
  },
});

const isOn = (game: ClientGame) => featureSettings(game.settings, FRIENDLY_FIRE).on === true;
let on: boolean;
registerClientFeature({
  id: 'friendly-fire',
  entered(game) { on = isOn(game); },
  settingsChanged(game) {
    if (isOn(game) === on) return;
    on = isOn(game);
    game.log(on ? 'Friendly fire is on: players can hurt each other in survival.' : 'Friendly fire is off: players cannot hurt each other.');
  },
});
