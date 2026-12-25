/** Throwaway: wanders, chases players it can see and bumps into them. See docs/entities.md. */
import { TEST_CREATURE } from '@speech-craft/shared';
import { registerBehaviour, registerClientMessage } from '../hooks';

registerBehaviour(TEST_CREATURE, (puff, game) => {
  const { damage, chase } = game.options<{ damage: number; chase: boolean }>('test-creature');
  const target = chase ? game.nearestPlayer(puff.pos, 14) : undefined;
  if (target && game.canSee(game.eyes(puff), game.eyes(target))) {
    puff.state.angry = true;
    const near = Math.hypot(target.pos[0] - puff.pos[0], target.pos[2] - puff.pos[2]) < 1.1 && Math.abs(target.pos[1] - puff.pos[1]) < 1.5;
    if (!near) game.moveToward(puff, target.pos);
    else {
      game.face(puff, target.pos);
      if (puff.age >= (puff.memory.nextBite ?? 0)) { puff.memory.nextBite = puff.age + 1; game.damagePlayer(target, damage, 'a test puff', puff.pos); }
    }
    return;
  }
  puff.state.angry = false;
  if (puff.age >= (puff.memory.nextTurn ?? 0)) {
    puff.memory.nextTurn = puff.age + 2 + Math.random() * 3;
    const angle = Math.random() * Math.PI * 2;
    puff.memory.goal = Math.random() < 0.4 ? null : [puff.pos[0] + Math.cos(angle) * 8, puff.pos[1], puff.pos[2] + Math.sin(angle) * 8];
  }
  if (puff.memory.goal) game.moveToward(puff, puff.memory.goal, puff.def.speed / 2);
});

registerClientMessage('test-creature:spawn', (game, player) => {
  const [x, y, z] = [player.pos[0] - Math.sin(player.yaw) * 5, player.pos[1], player.pos[2] - Math.cos(player.yaw) * 5];
  game.spawn(TEST_CREATURE, [x, y + 1, z]);
}, { host: true });
registerClientMessage('test-creature:clear', (game) => { for (const e of game.entities) if (e.kind === TEST_CREATURE) game.despawn(e); }, { host: true });
