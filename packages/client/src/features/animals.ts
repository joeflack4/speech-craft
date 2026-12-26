/** How the friendly animals look and sound: round, soft shapes with calm eyes, the name over a friend, and its window. */
import * as THREE from 'three';
import {
  ANIMALS, ANIMAL_SETTINGS, BUTTERBUN, FLUFFKIN, NUZZLET, PET_NAME, TUMBLET, animal, animalTitle, type EntityView, type PetMode,
} from '@speech-craft/shared';
import { registerClientFeature, registerDeveloperSection, registerEntityModel, registerMenuSection, registerServerMessage, type ClientGame, type EntityModel } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { buttonControl, note, para, rowOf, settingControls, withInfo } from '../menu';
import { play } from '../sounds';
import { textSprite } from '../sprites';

type At = [number, number, number];
const round = new THREE.IcosahedronGeometry(0.5, 1);
const ring = new THREE.TorusGeometry(0.5, 0.09, 6, 16);
round.userData.shared = ring.userData.shared = true;

const soft = (colour: number) => new THREE.MeshLambertMaterial({ color: colour, flatShading: true });
/** Keeps its colour in the dark, for eyes and hearts. */
const bright = (colour: number) => new THREE.MeshBasicMaterial({ color: colour });

function ball(parent: THREE.Object3D, size: At, at: At, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(round, material);
  mesh.scale.set(...size);
  mesh.position.set(...at);
  parent.add(mesh);
  return mesh;
}
function joint(parent: THREE.Object3D, at: At): THREE.Group {
  const group = new THREE.Group();
  group.position.set(...at);
  parent.add(group);
  return group;
}
/** Two dark eyes with a glint, looking out at -z. */
function eyes(parent: THREE.Object3D, at: At, apart: number, size: number): THREE.Group[] {
  return [-1, 1].map((side) => {
    const eye = joint(parent, [at[0] + side * apart, at[1], at[2]]);
    ball(eye, [size, size * 1.15, size * 0.6], [0, 0, 0], bright(0x2a2440));
    ball(eye, [size * 0.36, size * 0.36, size * 0.2], [-size * 0.14, size * 0.22, -size * 0.3], bright(0xffffff));
    return eye;
  });
}
const feet = (parent: THREE.Object3D, apart: number, fore: number, size: At, colour: number) =>
  (fore ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, 0], [1, 0]]).map(([x, z]) => ball(parent, size, [x * apart, size[1] / 2, z * fore], soft(colour)));

interface Parts {
  body: THREE.Group;
  eyes: THREE.Group[];
  feet: THREE.Mesh[];
  /** Where its feet stand, before and behind. */
  steps: number[];
  height: number;
  /** How far down it settles to sleep. */
  rest: number;
  /** Shows whether it has something to give, and moves its own bits. */
  pose(look: { entity: EntityView; time: number; speed: number; ready: boolean }): void;
}

function heart(parent: THREE.Object3D, at: At): THREE.Group {
  const group = joint(parent, at);
  const pink = bright(0xff6f9f);
  for (const side of [-1, 1]) ball(group, [0.11, 0.11, 0.06], [side * 0.04, 0.03, 0], pink);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.05), pink);
  tip.position.set(0, -0.015, 0);
  tip.rotation.z = Math.PI / 4;
  group.add(tip);
  return group;
}

/** Wraps a body with what they all share: walking, sleeping, sitting, being little, wincing, the puff, hearts and a name. */
function model(parts: Parts): EntityModel {
  const object = new THREE.Group();
  object.add(parts.body);
  const legs = joint(object, [0, 0, 0]);
  for (const foot of parts.feet) legs.add(foot);
  const puff = joint(object, [0, parts.height / 2, 0]);
  puff.visible = false;
  const white = bright(0xfff6e8);
  const bits = Array.from({ length: 8 }, () => ball(puff, [0.24, 0.24, 0.24], [0, 0, 0], white));
  const hearts = joint(object, [0, parts.height + 0.2, 0]);
  const each = [-0.22, 0, 0.22].map((x) => heart(hearts, [x, 0, 0]));
  hearts.visible = false;
  let tag: THREE.Sprite | undefined;
  let tagged = '';
  let trust = -1;
  let grow = 0;
  let loving = 0;
  const drop = () => {
    if (!tag) return;
    object.remove(tag);
    tag.material.map?.dispose();
    tag.material.dispose();
    tag = undefined;
  };
  return {
    object,
    dispose: drop,
    // Gone in a puff: it shrinks away while soft bits drift outwards.
    leaving(left) {
      const gone = 1 - left;
      for (const part of [parts.body, legs]) part.scale.setScalar(Math.max(0.01, left * left));
      hearts.visible = false;
      drop();
      puff.visible = true;
      bits.forEach((bit, i) => {
        const angle = (i / bits.length) * Math.PI * 2;
        bit.position.set(Math.cos(angle) * gone * 0.8, gone * (i % 2 ? 0.5 : 0.15), Math.sin(angle) * gone * 0.8);
        bit.scale.setScalar(Math.max(0.01, 0.3 * left));
      });
    },
    update(entity, dt, { speed, time }) {
      const { state } = entity;
      const walk = Math.min(1, speed / 1.2);
      const swing = Math.sin(time * 10) * walk;
      const asleep = state.sleep === true;
      const sitting = state.mode === 'sit';
      object.scale.setScalar(state.baby ? 0.55 : 1);
      parts.body.position.y = (asleep ? -parts.rest : Math.abs(swing) * 0.05) + Math.sin(time * 2) * 0.008;
      // Sitting, the front goes up and the back legs tuck under.
      parts.body.rotation.x = sitting && !asleep ? 0.22 : 0;
      legs.visible = !asleep;
      // A wince: squashed for a moment, eyes squeezed shut.
      const wince = state.hurt === true;
      parts.body.scale.set(wince ? 1.12 : 1, wince ? 0.82 : 1, wince ? 1.12 : 1);
      parts.feet.forEach((foot, i) => {
        foot.position.z = parts.steps[i] + (i % 2 ? -swing : swing) * 0.09;
        foot.visible = !sitting || parts.steps[i] <= 0;
      });
      for (const eye of parts.eyes) eye.scale.y = asleep || wince ? 0.12 : 1;
      parts.pose({ entity, time, speed: walk, ready: state.ready === true && !state.baby });
      // Hearts after a bite, while looking for a partner, and when a friend is being made.
      const bites = Number(state.trust ?? 0);
      if ((trust >= 0 && bites > trust) || Number(state.grow ?? 0) < grow - 5) loving = 2.5;
      trust = bites;
      grow = Number(state.grow ?? 0);
      loving = Math.max(0, loving - dt);
      hearts.visible = loving > 0 || Number(state.love ?? 0) > 0;
      each.forEach((h, i) => { h.position.y = Math.sin(time * 3 + i * 2) * 0.08; });
      const name = String(state.name ?? '');
      if (name === tagged) return;
      tagged = name;
      drop();
      if (!name) return;
      tag = textSprite(name, 0.24);
      tag.position.y = parts.height + 0.45;
      object.add(tag);
    },
  };
}

/** A walking cloud. Brushed, it is thin until its fluff grows back. */
registerEntityModel(FLUFFKIN, () => {
  const body = new THREE.Group();
  const wool = soft(0xf7f1e3);
  const middle = ball(body, [0.7, 0.62, 0.74], [0, 0.52, 0.04], wool);
  const puffs = ([[0.28, 0.66, -0.12], [-0.28, 0.66, -0.12], [0.3, 0.55, 0.22], [-0.3, 0.55, 0.22], [0, 0.8, 0.1], [0, 0.66, 0.36], [0.16, 0.74, -0.2], [-0.16, 0.74, -0.2]] as At[])
    .map((at) => ball(body, [0.34, 0.32, 0.34], at, wool));
  ball(body, [0.38, 0.36, 0.3], [0, 0.55, -0.36], soft(0xd9b79a));
  ball(body, [0.26, 0.18, 0.2], [0, 0.74, -0.36], wool);
  for (const side of [-1, 1]) ball(body, [0.2, 0.1, 0.1], [side * 0.23, 0.62, -0.34], soft(0xd9b79a)).rotation.z = -side * 0.4;
  const look = eyes(body, [0, 0.59, -0.5], 0.08, 0.07);
  ball(body, [0.07, 0.045, 0.03], [0, 0.49, -0.51], bright(0xc9798a));
  return model({
    body, eyes: look, height: 0.95, rest: 0.18, feet: feet(body, 0.2, 0.22, [0.15, 0.3, 0.15], 0xb99377), steps: [-0.22, -0.22, 0.22, 0.22],
    pose({ entity, ready }) {
      const full = ready || entity.state.baby === true;
      middle.scale.set(full ? 0.7 : 0.54, full ? 0.62 : 0.46, full ? 0.74 : 0.66);
      for (const puff of puffs) puff.scale.setScalar(full ? 0.34 : 0.14);
    },
  });
});

/** A butter-yellow barrel on short legs, with a pink nose. A white charm shows when there is milk. */
registerEntityModel(BUTTERBUN, () => {
  const body = new THREE.Group();
  ball(body, [0.78, 0.62, 0.86], [0, 0.49, 0.06], soft(0xf6cc63));
  ball(body, [0.62, 0.36, 0.66], [0, 0.34, 0.06], soft(0xfbe9b4));
  const head = joint(body, [0, 0.63, -0.36]);
  ball(head, [0.5, 0.46, 0.42], [0, 0, 0], soft(0xf9d87e));
  ball(head, [0.32, 0.2, 0.18], [0, -0.09, -0.19], soft(0xf4a9a2));
  for (const side of [-1, 1]) {
    ball(head, [0.04, 0.05, 0.03], [side * 0.06, -0.08, -0.28], bright(0x9c5560));
    ball(head, [0.22, 0.12, 0.08], [side * 0.27, 0.1, 0.02], soft(0xfbe9b4)).rotation.z = -side * 0.5;
  }
  ball(head, [0.14, 0.12, 0.14], [0, 0.25, 0], soft(0xd99a3e));
  const look = eyes(head, [0, 0.05, -0.19], 0.12, 0.075);
  const charm = joint(body, [0, 0.36, -0.52]);
  ball(charm, [0.14, 0.17, 0.12], [0, 0, 0], bright(0xffffff));
  ball(charm, [0.07, 0.05, 0.06], [0, 0.1, 0], bright(0x7fb8e8));
  const tail = ball(body, [0.14, 0.14, 0.14], [0, 0.6, 0.5], soft(0xd99a3e));
  return model({
    body, eyes: look, height: 0.95, rest: 0.15, feet: feet(body, 0.23, 0.24, [0.2, 0.24, 0.2], 0xc98f4a), steps: [-0.24, -0.24, 0.24, 0.24],
    pose({ time, speed, ready }) {
      charm.visible = ready;
      tail.position.x = Math.sin(time * 4) * 0.05;
      head.rotation.x = Math.sin(time * 0.9) * 0.05 + speed * 0.04;
    },
  });
});

/** A little round bird. Its egg peeks out from under its tail. */
registerEntityModel(TUMBLET, () => {
  const body = new THREE.Group();
  ball(body, [0.48, 0.46, 0.5], [0, 0.35, 0], soft(0x8fbbe6));
  ball(body, [0.36, 0.32, 0.26], [0, 0.29, -0.14], soft(0xf6f0e2));
  ball(body, [0.12, 0.08, 0.14], [0, 0.39, -0.29], soft(0xf0a04c));
  const look = eyes(body, [0, 0.47, -0.22], 0.1, 0.065);
  const wings = [-1, 1].map((side) => ball(body, [0.1, 0.24, 0.3], [side * 0.25, 0.35, 0.02], soft(0x6f9fd0)));
  for (const [x, y, z] of [[0, 0.64, -0.02], [0.06, 0.6, 0.04], [-0.06, 0.6, 0.04]]) ball(body, [0.07, 0.14, 0.07], [x, y, z], soft(0x6f9fd0));
  ball(body, [0.2, 0.1, 0.22], [0, 0.46, 0.27], soft(0x6f9fd0)).rotation.x = -0.6;
  const egg = ball(body, [0.17, 0.22, 0.17], [0, 0.13, 0.22], soft(0xfff0cf));
  return model({
    body, eyes: look, height: 0.7, rest: 0.1, feet: feet(body, 0.11, 0, [0.12, 0.2, 0.14], 0xf0a04c), steps: [0, 0],
    pose({ time, speed, ready }) {
      egg.visible = ready;
      wings.forEach((wing, i) => { wing.rotation.z = (i ? 1 : -1) * speed * Math.abs(Math.sin(time * 16)) * 0.5; });
    },
  });
});

/** A peach-coloured pet with long soft ears and a curly tail. A friend wears a collar, and brings a flower as a present. */
registerEntityModel(NUZZLET, () => {
  const body = new THREE.Group();
  const coat = soft(0xf2a57c);
  ball(body, [0.46, 0.4, 0.52], [0, 0.3, 0.06], coat);
  const head = joint(body, [0, 0.5, -0.16]);
  ball(head, [0.44, 0.4, 0.38], [0, 0, 0], coat);
  ball(head, [0.22, 0.15, 0.14], [0, -0.07, -0.17], soft(0xfbe6cf));
  ball(head, [0.07, 0.05, 0.05], [0, -0.04, -0.24], bright(0x5a3550));
  const look = eyes(head, [0, 0.05, -0.18], 0.1, 0.075);
  const ears = [-1, 1].map((side) => {
    const ear = joint(head, [side * 0.19, 0.12, 0]);
    ball(ear, [0.13, 0.36, 0.1], [side * 0.05, -0.14, 0], soft(0xc9735a));
    return ear;
  });
  const collar = new THREE.Mesh(ring, soft(0x2fb3a6));
  collar.scale.set(0.34, 0.34, 0.34);
  collar.position.set(0, 0.36, -0.12);
  collar.rotation.x = Math.PI / 2 - 0.25;
  body.add(collar);
  const tail = joint(body, [0, 0.34, 0.3]);
  ([[0.13, 0, 0.04], [0.12, 0.09, 0.1], [0.11, 0.2, 0.1], [0.1, 0.25, 0.02]] as const).forEach(([size, y, z]) => ball(tail, [size, size, size], [0, y, z], coat));
  const flower = joint(head, [0.1, -0.11, -0.24]);
  ball(flower, [0.13, 0.13, 0.05], [0, 0, 0], bright(0xff7fa8));
  ball(flower, [0.05, 0.05, 0.05], [0, 0, -0.03], bright(0xffe28a));
  return model({
    body, eyes: look, height: 0.75, rest: 0.08, feet: feet(body, 0.13, 0.16, [0.14, 0.2, 0.16], 0xfbe6cf), steps: [-0.16, -0.16, 0.16, 0.16],
    pose({ entity, time, speed, ready }) {
      const friend = !!entity.state.owner;
      collar.visible = friend;
      flower.visible = friend && ready;
      tail.rotation.z = friend ? Math.sin(time * 6) * 0.25 : 0;
      ears.forEach((ear, i) => { ear.rotation.z = (i ? 1 : -1) * (0.1 + speed * Math.abs(Math.sin(time * 10)) * 0.4); });
    },
  });
});

// ---------- a friend's window ----------

const MODES: { id: PetMode; label: string }[] = [{ id: 'follow', label: 'Follow me' }, { id: 'sit', label: 'Sit' }, { id: 'stay', label: 'Stay here' }];

registerServerMessage('animals:menu', (game, data: { id: string; kind: string; name: string; mode: PetMode }) => {
  const root = document.createElement('div');
  const heading = document.createElement('h2');
  heading.textContent = animalTitle(data.kind, data.name);
  const form = document.createElement('form');
  form.className = 'controlrow';
  const input = document.createElement('input');
  input.id = 'petname';
  input.maxLength = PET_NAME;
  input.value = data.name;
  input.placeholder = 'Name';
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Name');
  // Letters typed here are not game keys.
  input.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  const save = document.createElement('button');
  save.textContent = 'Save name';
  form.append(input, save);
  form.onsubmit = (e) => {
    e.preventDefault();
    game.tell('animals:name', { id: data.id, name: input.value });
    game.closePanel();
  };
  const modes = rowOf(...MODES.map((m) => {
    const button = buttonControl(m.label, () => { game.tell('animals:mode', { id: data.id, mode: m.id }); game.closePanel(); });
    button.setAttribute('aria-pressed', String(m.id === data.mode));
    if (m.id === data.mode) button.textContent = `✓ ${m.label}`;
    return button;
  }));
  const done = buttonControl('Done', () => game.closePanel());
  done.className = 'big';
  root.append(heading, form, modes, done);
  game.openPanel(root);
});

// ---------- sounds, food in hand and the menu ----------

registerServerMessage('animals:sound', (_game, data: { kind: string; what: string; at: At }) => play(`${data.kind}_${data.what}`, { at: data.at }));

let told = -1;
let idleAt = 0;

registerClientFeature({
  id: 'animals',
  message(game, msg) {
    if (msg.type === 'entity_damage') {
      const e = game.entities.get(msg.id);
      if (e && animal(e.kind) && msg.hp > 0) play(`${e.kind}_hurt`, { at: e.pos });
    } else if (msg.type === 'entity_remove' && msg.died) {
      for (const id of msg.ids) {
        const e = game.entities.get(id);
        if (e && animal(e.kind)) play(`${e.kind}_gone`, { at: e.pos });
      }
    }
  },
  entered() { told = -1; },
  settingsChanged() { told = -1; },
  frame(game: ClientGame) {
    // Survival's server knows the bag already. In creative only this screen knows what is picked.
    if (game.settings.mode === 'creative' && game.heldBlock !== told) game.tell('animals:hold', { block: (told = game.heldBlock) });
    const now = performance.now();
    if (now < idleAt) return;
    idleAt = now + 1000;
    const near = [...game.entities.values()].filter((e) => animal(e.kind) && !e.state.sleep
      && Math.hypot(e.pos[0] - game.player.pos[0], e.pos[2] - game.player.pos[2]) < 14);
    if (!near.length || Math.random() > 0.2) return;
    const one = near[Math.floor(Math.random() * near.length)];
    play(`${one.kind}_idle`, { at: one.pos });
    idleAt = now + 4000;
  },
});

registerItemIcon('milk', (ctx) => {
  const fill = (colour: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };
  fill('#7fb8e8', 4, 5, 8, 9);
  fill('#7fb8e8', 12, 7, 2, 4);
  fill('#ffffff', 5, 4, 6, 3);
  fill('#e4f2ff', 5, 8, 2, 5);
});
registerItemIcon('egg', (ctx) => {
  ctx.fillStyle = '#fff0cf';
  ctx.beginPath();
  ctx.ellipse(8, 9, 4.5, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e3c794';
  ctx.fillRect(10, 10, 2, 2);
});
registerItemIcon('fried_egg', (ctx) => {
  const dot = (colour: string, x: number, y: number, r: number) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  dot('#fffaf0', 6, 8, 5);
  dot('#fffaf0', 10, 9, 5);
  dot('#ffc23c', 8, 8, 3);
  dot('#ffe28a', 7, 7, 1);
});

/** Each kind's meat has a shape of its own: a chop on a bone, a wide steak, a drumstick and two small cutlets. */
type Oval = [x: number, y: number, w: number, h: number];
const MEATS: Record<string, { meat: Oval[]; bone?: Oval[]; fat?: Oval[] }> = {
  [FLUFFKIN]: { bone: [[3, 13, 2, 2], [4.5, 11.5, 2, 2]], fat: [[9.5, 7, 6, 5.5]], meat: [[9.5, 7, 4.5, 4]] },
  [BUTTERBUN]: { fat: [[8, 9, 7, 5]], meat: [[8, 9, 5.8, 3.8]], bone: [[6, 8, 1.6, 1.4]] },
  [TUMBLET]: { bone: [[4, 12.5, 2, 2], [3, 11, 1.4, 1.4], [5.5, 13.5, 1.4, 1.4]], meat: [[10, 6.5, 4.5, 4.5], [7.5, 9, 2.5, 2.5]] },
  [NUZZLET]: { fat: [[5.5, 6.5, 4.2, 3.6], [10.5, 11, 4.2, 3.6]], meat: [[5.5, 6.5, 3, 2.5], [10.5, 11, 3, 2.5]] },
};
for (const { kind, meat } of ANIMALS) {
  for (const cooked of [false, true]) {
    const flesh = cooked ? '#b8733f' : `#${meat.colour.toString(16).padStart(6, '0')}`;
    registerItemIcon(cooked ? `cooked_${meat.id}` : meat.id, (ctx) => {
      const ovals = (colour: string, list: Oval[] = []) => {
        ctx.fillStyle = colour;
        for (const [x, y, w, h] of list) {
          ctx.beginPath();
          ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      };
      const { meat: main, fat, bone } = MEATS[kind];
      // The butterbun's bone is inside its steak; the others stick out from under.
      if (kind !== BUTTERBUN) ovals('#f6ecd6', bone);
      ovals(cooked ? '#8a4f28' : '#fbe3d2', fat);
      ovals(flesh, main);
      if (kind === BUTTERBUN) ovals('#f6ecd6', bone);
      if (cooked) {
        ctx.fillStyle = '#6b3a1e';
        // Slanting marks from the fire.
        for (const [x, y, w] of main) for (const dx of [-w / 2, w / 4]) for (let i = -1; i < 2; i++) ctx.fillRect(Math.round(x + dx) + i, Math.round(y) - i, 1, 1);
      }
    });
  }
}

registerMenuSection({
  id: ANIMAL_SETTINGS, title: 'Animals', order: 40,
  render(root, game) {
    const [on] = settingControls(game, ANIMAL_SETTINGS);
    root.append(
      withInfo(on, 'friendly animals', () => [
        ...ANIMALS.map((a) => para(`**${a.name}:** likes ${a.likes}. ${a.tame ? `Feed it ${a.tame} times and it is your friend.` : `Right click a grown-up for ${a.gives.what}.`}`)),
        para('Hold food and they follow you, so you can lead them into a fenced pen. Feed two of a kind and they have a baby.'),
        para('In survival a grown one that is hunted leaves raw meat, which a furnace cooks. A friend you have tamed can\'t be hurt, and Pip never hurts an animal.'),
        para('Ones you have fed or befriended stay for good. Switched off, no new ones come, and the ones you have not met leave.'),
      ]),
      note('Friendly animals live on grass and snow.'),
    );
  },
});

registerDeveloperSection({
  id: ANIMAL_SETTINGS, title: 'Animals', order: 91,
  render(root, game) {
    root.append(rowOf(...ANIMALS.map((a) => buttonControl(`Call a ${a.name.toLowerCase()}`, () => game.tell('animals:call', { kind: a.kind })))));
  },
});
