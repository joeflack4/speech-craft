/** How the hostile creatures look and move, their puff when they go, and their place in the menu. All boxes. */
import * as THREE from 'three';
import { CREATIVE_NIGHT, CREATURES, DUSTNIP, GLUMCAP, GRUMBLESTONE, MOSSLING, SPORE, entitySize, type CreatureOptions, type EntityView } from '@speech-craft/shared';
import { registerDeveloperSection, registerEntityModel, registerMenuSection, type EntityModel } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { buttonControl, note, para, rowOf, settingControls, toggleControl, withInfo } from '../menu';

type At = [number, number, number];
/** Shaded like the world, and flashes when hit. */
const soft = (colour: number) => new THREE.MeshLambertMaterial({ color: colour });
/** Keeps its colour in the dark, for eyes and warnings. */
const bright = (colour: number) => new THREE.MeshBasicMaterial({ color: colour });

function box(parent: THREE.Object3D, size: At, at: At, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}
/** A part that swings about `at`. */
function joint(parent: THREE.Object3D, at: At): THREE.Group {
  const group = new THREE.Group();
  group.position.set(...at);
  parent.add(group);
  return group;
}

/** The night's eyes, and brighter still when it is about to strike. */
const RED = 0xff1f1f;
const HOT = 0xff6a4a;

/**
 * Big glowing eyes on a face at -z, with brows that show when it is cross. By night they glow red, the brows stay and
 * come down further, and it shows its teeth.
 */
function eyes(parent: THREE.Object3D, at: At, apart: number, size: number, colour: number) {
  const irises: THREE.MeshBasicMaterial[] = [];
  const brows: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const iris = bright(colour);
    irises.push(iris);
    box(parent, [size, size, 0.03], [at[0] + side * apart, at[1], at[2]], iris);
    box(parent, [size * 0.45, size * 0.55, 0.02], [at[0] + side * (apart - size * 0.12), at[1] - size * 0.08, at[2] - 0.02], bright(0x1f2544));
    const brow = box(parent, [size * 1.25, size * 0.28, 0.04], [at[0] + side * apart, at[1] + size * 0.72, at[2] - 0.02], bright(0x1f2544));
    brow.rotation.z = side * 0.45;
    brows.push(brow);
  }
  const snarl = joint(parent, [at[0], at[1] - size * 1.15, at[2] - 0.045]);
  box(snarl, [apart * 1.8, size * 0.5, 0.02], [0, 0, 0], bright(0x2a0710));
  for (const side of [-1, 1]) {
    for (const up of [1, -1]) box(snarl, [size * 0.24, size * 0.24, 0.02], [side * apart * (up > 0 ? 0.6 : 0.25), up * size * 0.13, -0.012], bright(0xfff6e8));
  }
  return (cross: boolean, night: boolean) => {
    for (const iris of irises) iris.color.setHex(night ? (cross ? HOT : RED) : cross ? 0xff8a3c : colour);
    brows.forEach((brow, i) => {
      brow.visible = cross || night;
      brow.rotation.z = (i ? 1 : -1) * (night ? 0.62 : 0.45);
      brow.position.y = at[1] + size * (night ? 0.56 : 0.72);
    });
    snarl.visible = night;
  };
}

interface Look { speed: number; time: number; wind: number; strike: boolean }

/** Wraps a body with what they all share: the "!" of warning, glaring eyes and the puff. */
function creature(view: EntityView, body: THREE.Group, height: number, glare: ReturnType<typeof eyes>, pose: (look: Look, dt: number) => void): EntityModel {
  const object = new THREE.Group();
  object.scale.setScalar(entitySize(view));
  object.add(body);
  const mark = joint(object, [0, height + 0.45, 0]);
  box(mark, [0.12, 0.32, 0.12], [0, 0.1, 0], bright(0xffd23c));
  box(mark, [0.12, 0.12, 0.12], [0, -0.2, 0], bright(0xffd23c));
  mark.visible = false;
  const puff = joint(object, [0, height / 2, 0]);
  puff.visible = false;
  for (let i = 0; i < 10; i++) {
    const material = bright(i % 2 ? 0xffffff : 0xd9d4f2);
    material.transparent = true;
    box(puff, [0.22, 0.22, 0.22], [0, 0, 0], material);
  }
  let wind = 0;
  glare(false, view.state.night === true);
  return {
    object,
    update(entity: EntityView, dt, { speed, time }) {
      const act = entity.state.act;
      wind = act === 'wind' ? Math.min(1, wind + dt * 4) : 0;
      mark.visible = act === 'wind';
      mark.scale.setScalar(1 + Math.sin(time * 18) * 0.15);
      glare(act === 'wind' || act === 'strike', entity.state.night === true);
      pose({ speed: Math.min(1, speed / 1.5), time, wind, strike: act === 'strike' }, dt);
    },
    leaving(left) {
      const gone = 1 - left;
      body.visible = mark.visible = false;
      puff.visible = true;
      puff.children.forEach((bit, i) => {
        const angle = (i / puff.children.length) * Math.PI * 2;
        const out = 0.2 + gone * 0.9;
        bit.position.set(Math.cos(angle) * out, ((i % 3) - 1) * 0.3 + gone * 0.5, Math.sin(angle) * out);
        bit.scale.setScalar(0.4 + left);
        ((bit as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = left;
      });
    },
  };
}

/** A mossy tree stump with a sprout on its head, which chases and bonks. */
registerEntityModel(MOSSLING, (view) => {
  const body = new THREE.Group();
  const top = joint(body, [0, 0.25, 0]);
  box(top, [0.6, 0.6, 0.5], [0, 0.3, 0], soft(0x8a6a45));
  box(top, [0.68, 0.2, 0.58], [0, 0.66, 0], soft(0x6fbf4a));
  box(top, [0.05, 0.2, 0.05], [0, 0.85, 0], soft(0x3f8f3a));
  for (const side of [-1, 1]) box(top, [0.2, 0.05, 0.12], [side * 0.11, 0.95, 0], soft(0x9be060)).rotation.z = side * 0.4;
  const glare = eyes(top, [0, 0.4, -0.27], 0.15, 0.17, 0xfff27a);
  const arms = [-1, 1].map((side) => {
    const arm = joint(top, [side * 0.38, 0.4, 0]);
    box(arm, [0.14, 0.4, 0.14], [0, -0.16, 0], soft(0x6e4f31));
    return arm;
  });
  const feet = [-1, 1].map((side) => box(body, [0.22, 0.25, 0.28], [side * 0.17, 0.125, 0], soft(0x6e4f31)));
  return creature(view, body, 1.2, glare, ({ speed, time, wind, strike }) => {
    const swing = Math.sin(time * 11) * speed;
    feet[0].position.z = swing * 0.16;
    feet[1].position.z = -swing * 0.16;
    top.position.y = 0.25 + Math.abs(swing) * 0.06;
    // Rears back with both arms up, then flops forward.
    top.rotation.x = strike ? -0.45 : wind * 0.3;
    for (const [i, arm] of arms.entries()) arm.rotation.x = strike ? 1.2 : wind ? wind * 2.8 : (i ? swing : -swing) * 0.6;
  });
});

/** A dust fluff with long ears, which hops about. */
registerEntityModel(DUSTNIP, (view) => {
  const body = new THREE.Group();
  const top = joint(body, [0, 0.12, 0]);
  box(top, [0.46, 0.4, 0.44], [0, 0.2, 0], soft(0xa596d6));
  box(top, [0.36, 0.12, 0.34], [0, 0.45, 0], soft(0xc3b8ea));
  const ears = [-1, 1].map((side) => {
    const ear = joint(top, [side * 0.13, 0.46, 0]);
    box(ear, [0.08, 0.3, 0.06], [0, 0.14, 0], soft(0xc3b8ea));
    box(ear, [0.09, 0.09, 0.07], [0, 0.3, 0], soft(0xff9ecb));
    return ear;
  });
  const glare = eyes(top, [0, 0.23, -0.23], 0.11, 0.13, 0x9ffcff);
  const feet = [-1, 1].map((side) => box(body, [0.13, 0.13, 0.18], [side * 0.13, 0.065, 0], soft(0x6d5f9e)));
  return creature(view, body, 0.9, glare, ({ speed, time, wind, strike }) => {
    const hop = Math.abs(Math.sin(time * 13)) * speed;
    top.position.y = 0.12 + hop * 0.14 + wind * 0.08;
    top.position.z = strike ? -0.2 : 0;
    top.scale.set(1 + wind * 0.2, 1 + wind * 0.2, 1 + wind * 0.2);
    for (const [i, ear] of ears.entries()) ear.rotation.z = (i ? -1 : 1) * (0.2 + hop * 0.3 - wind * 0.2);
    feet[0].position.z = Math.sin(time * 13) * 0.1 * speed;
    feet[1].position.z = -feet[0].position.z;
  });
});

/** A walking boulder with a mossy head and two big fists. */
registerEntityModel(GRUMBLESTONE, (view) => {
  const body = new THREE.Group();
  const top = joint(body, [0, 0.35, 0]);
  box(top, [0.9, 0.75, 0.7], [0, 0.38, 0], soft(0x8f97ab));
  box(top, [0.66, 0.46, 0.56], [0, 0.98, -0.04], soft(0xa7afc4));
  box(top, [0.72, 0.12, 0.62], [0, 1.24, -0.04], soft(0x6fbf4a));
  box(top, [0.3, 0.2, 0.04], [0.18, 0.3, -0.36], soft(0x6f768a));
  const glare = eyes(top, [0, 0.99, -0.33], 0.16, 0.15, 0xffc94a);
  box(top, [0.26, 0.05, 0.03], [0, 0.82, -0.33], bright(0x1f2544));
  const arms = [-1, 1].map((side) => {
    const arm = joint(top, [side * 0.57, 0.68, 0]);
    box(arm, [0.18, 0.55, 0.22], [0, -0.2, 0], soft(0x7d8092));
    box(arm, [0.3, 0.3, 0.34], [0, -0.55, 0], soft(0x6f768a));
    return arm;
  });
  const legs = [-1, 1].map((side) => box(body, [0.3, 0.36, 0.36], [side * 0.23, 0.18, 0], soft(0x6f768a)));
  return creature(view, body, 1.7, glare, ({ speed, time, wind, strike }) => {
    const swing = Math.sin(time * 6) * speed;
    legs[0].position.z = swing * 0.18;
    legs[1].position.z = -swing * 0.18;
    top.rotation.z = swing * 0.07;
    top.rotation.x = strike ? -0.3 : wind * 0.15;
    for (const [i, arm] of arms.entries()) arm.rotation.x = strike ? 1 : wind ? wind * 3 : (i ? swing : -swing) * 0.5;
  });
});

/** A sulky mushroom that lobs glowing spores. */
registerEntityModel(GLUMCAP, (view) => {
  const body = new THREE.Group();
  const top = joint(body, [0, 0.18, 0]);
  box(top, [0.42, 0.62, 0.4], [0, 0.31, 0], soft(0xf0e6d2));
  const cap = joint(top, [0, 0.68, 0]);
  box(cap, [0.86, 0.22, 0.86], [0, 0.08, 0], soft(0xb05ac4));
  box(cap, [0.58, 0.18, 0.58], [0, 0.27, 0], soft(0xc570d8));
  for (const [x, z] of [[-0.25, -0.25], [0.28, -0.05], [-0.1, 0.27]]) box(cap, [0.16, 0.04, 0.16], [x, 0.2, z], bright(0xfff2c4));
  box(cap, [0.14, 0.04, 0.14], [0.05, 0.37, -0.08], bright(0xfff2c4));
  const glare = eyes(top, [0, 0.4, -0.21], 0.11, 0.13, 0xc9ff9a);
  box(top, [0.14, 0.04, 0.02], [0, 0.2, -0.21], bright(0x1f2544));
  const ball = box(top, [0.26, 0.26, 0.26], [0, 1.25, 0], bright(0xa8ff6a));
  ball.visible = false;
  const feet = [-1, 1].map((side) => box(body, [0.18, 0.18, 0.26], [side * 0.14, 0.09, 0], soft(0xd9c9a8)));
  return creature(view, body, 1.55, glare, ({ speed, time, wind }) => {
    const swing = Math.sin(time * 9) * speed;
    feet[0].position.z = swing * 0.12;
    feet[1].position.z = -swing * 0.12;
    top.rotation.z = swing * 0.1;
    cap.scale.set(1 + wind * 0.15, 1 - wind * 0.3, 1 + wind * 0.15);
    ball.visible = wind > 0;
    ball.scale.setScalar(0.3 + wind * 0.9);
    ball.rotation.y = time * 4;
  });
});

registerEntityModel(SPORE, () => {
  const object = new THREE.Group();
  const core = box(object, [0.24, 0.24, 0.24], [0, 0.15, 0], bright(0xa8ff6a));
  const shell = box(object, [0.3, 0.3, 0.3], [0, 0.15, 0], bright(0xe4ffc4));
  (shell.material as THREE.MeshBasicMaterial).wireframe = true;
  return { object, update(_e, _dt, { time }) { core.rotation.set(time * 5, time * 7, 0); shell.rotation.set(-time * 4, time * 3, 0); } };
});

registerItemIcon('glowcap', (ctx) => {
  ctx.fillStyle = '#f0e6d2';
  ctx.fillRect(6, 8, 4, 6);
  ctx.fillStyle = '#a8ff8a';
  ctx.fillRect(3, 4, 10, 5);
  ctx.fillRect(5, 2, 6, 2);
  ctx.fillStyle = '#e4ffc4';
  ctx.fillRect(5, 5, 2, 2);
});

registerMenuSection({
  id: 'creatures', title: 'Creatures', order: -10,
  render(root, game) {
    const peaceful = toggleControl('Peaceful (no creatures)', game.settings.peaceful, (on) => game.changeSettings({ peaceful: on }));
    const off = () => { if (!game.options<CreatureOptions>('creatures').on) root.append(note('Creatures are switched off under Developer.')); };
    if (game.settings.mode !== 'survival') {
      const night = game.options<{ on: boolean }>(CREATIVE_NIGHT).on;
      root.append(withInfo(toggleControl('Night creatures in creative', night, (on) => game.changeSettings({ features: { [CREATIVE_NIGHT]: { on } } })), 'night creatures in creative', () => [
        para('**On:** creatures come out at night and in dark caves. They only wander about: they **can\'t hurt you** and they break nothing.'),
        para('**Peaceful wins:** while Peaceful is on, none come. A new creative world has Peaceful on, so turn it off too.'),
        para('An enemy raid is different: you start that one yourself.'),
      ]));
      if (!night) return;
      root.append(peaceful);
      if (game.settings.peaceful) root.append(note('Peaceful is on, so none will come.'));
      off();
      return;
    }
    root.append(
      withInfo(peaceful, 'Peaceful', () => [
        para('**Peaceful on:** no creatures at all. Everything else about survival stays, such as hunger and digging.'),
        para('**Peaceful off:** creatures come by day, and three times as often at night. A new world is gentle at first. A yellow **!** over one means it is about to attack, so step back!'),
        para('**At night** their eyes glow red, and they are quicker and stronger.'),
        para('**Packs:** now and then a few come together. A big one in a pack of seven is its leader, and much tougher.'),
        para('**To stay safe:** torches and lamps keep them from appearing nearby, and they can\'t open doors. Left click hits them, and a sword or bow helps.'),
      ]),
    );
    off();
  },
});

registerDeveloperSection({
  id: 'creatures', title: 'Creatures', order: 90,
  render(root, game) {
    root.append(
      ...settingControls(game, 'creatures'),
      note('100% is the usual. Damage counts for called creatures too. Raids have their own settings.'),
      rowOf(...CREATURES.map((c) => buttonControl(`Call a ${c.name.toLowerCase()}`, () => game.tell('creatures:spawn', { kind: c.kind })))),
      rowOf(...CREATURES.map((c) => buttonControl(`Call a ${c.name.toLowerCase()} pack`, () => game.tell('creatures:spawn', { kind: c.kind, led: true })))),
      rowOf(buttonControl('Send them all away', () => game.tell('creatures:clear'))),
    );
  },
});
