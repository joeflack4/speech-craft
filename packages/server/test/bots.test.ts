/** The bot player does what a player does. */
import { afterEach, describe, expect, it } from 'vitest';
import { B } from '@speech-craft/shared';
import { beside, cleanUp, join_, start } from './bots-kit';

afterEach(cleanUp);

describe('a bot player', () => {
  it('joins, walks, builds, chats, asks Pip, fights, leaves and comes back', async () => {
    const { port } = await start();
    const ana = await join_(port, { name: 'Ana' });
    const bo = await join_(port, { name: 'Bo' });
    expect(bo.players.get(ana.id)?.name).toBe('Ana');

    await ana.walk(beside(ana, 2, 0, 0));
    await bo.next('player_state', (m) => m.id === ana.id && m.pos[0] === ana.pos[0]);

    const at = beside(ana, 3, 3, 0);
    ana.place(...at, B.brick);
    await bo.next('edits', (m) => m.edits.some((e) => e[3] === B.brick));
    expect(bo.world.getBlock(...at)).toBe(B.brick);
    ana.break(...at);
    await bo.next('edits', (m) => m.edits.some((e) => e[3] === B.air));
    expect(bo.world.getBlock(...at)).toBe(B.air);

    ana.chat('over here');
    await bo.next('chat', (m) => m.role === 'user' && m.text === 'over here');

    expect((await ana.ask('make it night')).reply).toBeTruthy();

    ana.send({ type: 'feature', name: 'test-creature:spawn' });
    const [creature] = (await ana.next('entity_spawn')).entities;
    ana.moveTo(creature.pos);
    ana.attack(creature.id);
    await bo.next('entity_damage', (m) => m.id === creature.id);

    await ana.leave();
    await bo.next('player_leave', (m) => m.id === ana.id);
    const again = await ana.comeBack(port);
    expect(again.session).toBe(ana.session);
    expect(again.welcome.name).toBe('Ana');
    expect(again.world.getBlock(...at)).toBe(B.air);
    await again.leave();
  });
});
