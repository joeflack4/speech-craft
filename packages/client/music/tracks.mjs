// The Speech Craft soundtrack, written as notes. Original to this project, GPL-3.0-or-later like the code.
// `scale` is the notes a track may use; the renderer refuses a wrong one, which catches typing mistakes.
import { RAID_TRACKS } from './raid-tracks.mjs';

const every = (n, f) => { for (let i = 0; i < n; i++) f(i); };

export const TRACKS = {
  ...RAID_TRACKS,
  // ---------- title screen ----------
  'lantern-hello': {
    // A small waltz: kalimba, ocarina, and a music box that answers.
    bpm: 98, seed: 11, reverb: 0.28, scale: 'F G A Bb C D E',
    write(s) {
      const A = ['F3+C4+A4', 'E3+C4+G4', 'D3+C4+F4', 'Bb2+A3+D4', 'A2+C4+F4', 'G2+Bb3+F4', 'C3+Bb3+F4', 'C3+G3+E4'];
      const B = ['D3+A3+D4', 'A2+C4+E4', 'Bb2+F3+D4', 'F3+C4+A4', 'G2+D4+Bb4', 'F2+D4+A4', 'Bb2+F3+D4', 'C3+G3+E4'];
      const tuneA = 'A4/2 C5/1 | D5/1.5 C5/.5 G4/1 | A4/3 | F4/1 G4/1 A4/1 | C5/2 A4/1 | Bb4/1.5 A4/.5 G4/1 | G4/2.5 _/.5 | _/3';
      const tuneA2 = 'A4/2 C5/1 | D5/1.5 C5/.5 G4/1 | A4/3 | F4/1 G4/1 A4/1 | C5/2 F5/1 | D5/1.5 C5/.5 Bb4/1 | A4/1 G4/2 | F4/2.5 _/.5';
      const tuneB = 'D5/1 E5/1 F5/1 | E5/2 C5/1 | D5/1.5 C5/.5 Bb4/1 | C5/2 A4/1 | Bb4/1 C5/1 D5/1 | F5/2 D5/1 | D5/1.5 C5/.5 Bb4/1 | C5/2.5 _/.5';
      const back = (bar, chords, vel = 0.42) => chords.forEach((c, i) => {
        s.arp('kalimba', (bar + i) * 3, c, i % 2 ? [0, 1, 2, 1, 2, null] : [0, 1, 2, 4, 2, 1], 0.5, { vel, pan: -0.25, ring: 4 });
        s.play('bass', (bar + i) * 3, `${c.split('+')[0]}/2.6`, { vel: 0.4 });
      });
      const pad = (bar, chords) => chords.forEach((c, i) => s.play('pad', (bar + i) * 3, `${c}/3`, { vel: 0.4 }));
      back(0, ['F3+C4+A4', 'F3+C4+G4', 'F3+C4+A4', 'F3+Bb3+G4'], 0.36);
      back(4, A); s.play('ocarina', 12, tuneA, { vel: 0.55, pan: 0.15, hold: 0.95 });
      back(12, [...A.slice(0, 6), 'C3+Bb3+E4', 'F3+C4+A4']); pad(12, A.slice(0, 6)); s.play('ocarina', 36, tuneA2, { vel: 0.58, pan: 0.15, hold: 0.95 });
      back(20, ['F3+C4+A4', 'D3+A3+D4', 'Bb2+F3+D4', 'C3+G3+E4'], 0.34); s.play('musicbox', 62, 'C6/1 A5/3 _/1 F5/1 D5/3 E5/1', { vel: 0.3, pan: 0.4 });
      back(24, B); pad(24, B); s.play('ocarina', 72, tuneB, { vel: 0.58, pan: 0.15, hold: 0.95 });
      back(32, A, 0.32); s.play('musicbox', 96, tuneA, { vel: 0.42, pan: 0.3, octave: 1 });
      back(40, B); pad(40, B); s.play('ocarina', 120, tuneB, { vel: 0.5, pan: 0.1, hold: 0.95 }); s.play('musicbox', 121, 'A5/3 G5/3 F5/3 E5/3 D5/3 A5/3 F5/3', { vel: 0.26, pan: 0.45 });
      back(48, [...A.slice(0, 6), 'C3+Bb3+E4', 'F3+C4+A4']); pad(48, A.slice(0, 6)); s.play('ocarina', 144, tuneA2, { vel: 0.55, pan: 0.15, hold: 0.95 });
      back(56, ['Bb2+F3+D4', 'F3+C4+A4', 'Bb2+F3+D4'], 0.3); s.play('musicbox', 171, 'D6/1 C6/2 A5/3 F5/3', { vel: 0.28 });
      s.play('kalimba', 177, 'F3+C4+A4+G5/8', { vel: 0.4 }); s.play('pad', 177, 'F2+C3+A3/9', { vel: 0.4 });
    },
  },
  'blueprint-morning': {
    // Bright and busy-handed: marimba in threes, plucked strings, everything a little off the beat.
    bpm: 108, seed: 23, reverb: 0.22, scale: 'D E F# G A B C#', echo: { beats: 1.5, feedback: 0.35 },
    write(s) {
      const chords = ['G2+D3+B3+F#4', 'A2+E3+C#4+E4', 'B2+F#3+A3+D4', 'F#2+D3+A3+E4'];
      const turn = ['G2+D3+B3+D4', 'E2+B2+G3+D4', 'A2+E3+B3+D4', 'A2+E3+A3+C#4'];
      const groove = [0, null, 2, 1, null, 2, 3, null];
      const answer = [0, null, 1, 3, null, 2, 1, null];
      const wood = (bar, cs, vel = 0.42) => cs.forEach((c, i) => s.arp('marimba', (bar + i) * 4, c, i % 2 ? answer : groove, 0.5, { vel, pan: -0.3, ring: 2, octave: 1 }));
      const roots = (bar, cs) => cs.forEach((c, i) => s.play('bass', (bar + i) * 4, `${c.split('+')[0]}/1.5 _/1.5 ${c.split('+')[0]}/.8`, { vel: 0.4 }));
      const one = 'F#5/1.5 E5/.5 D5/1 _/1 | C#5/1 E5/2 _/1 | D5/.5 E5/.5 F#5/1.5 A5/1.5 | E5/3 _/1';
      const two = 'B4/1 D5/1 F#5/1.5 E5/.5 | E5/1 C#5/1 A4/1.5 _/.5 | B4/.5 C#5/.5 D5/2 _/1 | A4/3 _/1';
      const three = 'G5/1.5 F#5/.5 D5/2 | E5/1 D5/1 B4/2 | D5/1 E5/1 B4/1.5 _/.5 | C#5/1 A4/2.5 _/.5';
      const lead = { vel: 0.55, pan: 0.2, echo: 0.3 };
      wood(0, chords, 0.32);
      wood(4, chords); roots(4, chords); s.play('pluck', 16, one, lead);
      wood(8, chords); roots(8, chords); s.play('pluck', 32, two, lead);
      wood(12, turn); roots(12, turn); s.play('pluck', 48, three, lead); turn.forEach((c, i) => s.play('strings', 48 + i * 4, `${c}/4`, { vel: 0.38 }));
      wood(16, chords); s.play('glass', 65, 'A5/4 E5/4 F#5/4 D5/3', { vel: 0.3, echo: 0.3 });
      wood(20, chords); roots(20, chords); s.play('ocarina', 80, one, { vel: 0.42, pan: 0.2, hold: 0.9 });
      wood(24, chords); roots(24, chords); s.play('pluck', 96, two, lead); s.play('ocarina', 96, 'F#5/4 E5/4 D5/4 E5/3', { vel: 0.25, pan: -0.2 });
      wood(28, turn); roots(28, turn); s.play('pluck', 112, three, lead); turn.forEach((c, i) => s.play('strings', 112 + i * 4, `${c}/4`, { vel: 0.42 }));
      // The middle: everything stops but the strings and a slow version of the tune.
      ['B2+F#3+D4', 'G2+D3+B3', 'D3+A3+F#4', 'A2+E3+C#4', 'B2+F#3+D4', 'G2+D3+B3', 'E3+B3+G4', 'A2+E3+B3'].forEach((c, i) => {
        s.play('strings', 128 + i * 4, `${c}/4`, { vel: 0.42 }); s.arp('pluck', 128 + i * 4, c, [0, 1, 2, null], 1, { vel: 0.3, ring: 3, echo: 0.25 });
      });
      s.play('glass', 132, 'D6/3 B5/1 A5/4 _/4 F#5/3 D5/1 B5/4 G5/4', { vel: 0.32, pan: 0.3 });
      wood(40, chords, 0.32); wood(44, chords); roots(44, chords); s.play('pluck', 176, one, lead);
      wood(48, chords); roots(48, chords); s.play('pluck', 192, two, lead); s.play('ocarina', 192, 'F#5/4 E5/4 D5/4 E5/3', { vel: 0.28, pan: -0.2 });
      wood(52, turn); roots(52, turn); s.play('pluck', 208, three, lead); turn.forEach((c, i) => s.play('strings', 208 + i * 4, `${c}/4`, { vel: 0.42 }));
      wood(56, chords, 0.34); wood(60, chords.slice(0, 3), 0.24); s.play('glass', 226, 'A5/4 E5/4 F#5/4', { vel: 0.26, echo: 0.3 });
      s.play('pluck', 252, 'D2+A2+F#3+B3+E4/8', { vel: 0.45 }); s.play('strings', 252, 'D3+A3+F#4/9', { vel: 0.35 });
    },
  },
  'teacup-harbour': {
    // Soft piano rocking in six, with strings coming in like a tide. Beats are quavers.
    bpm: 138, seed: 37, reverb: 0.34, scale: 'Bb C D Eb F G A',
    write(s) {
      const A = ['Bb2+F3+D4', 'G2+D3+Bb3', 'Eb3+Bb3+G4', 'F2+C3+A3', 'D3+A3+D4', 'G2+D3+Bb3', 'C3+G3+Eb4', 'F2+C3+Eb4'];
      const B = ['Eb3+Bb3+G4', 'F3+C4+A4', 'D3+A3+D4', 'G2+D3+Bb3', 'C3+G3+Eb4', 'D3+A3+D4', 'Eb3+Bb3+D4', 'F2+C3+A3'];
      const left = (bar, cs, vel = 0.34) => cs.forEach((c, i) => s.arp('piano', (bar + i) * 6, c, [0, 1, 2, 1, 2, 1], 1, { vel, pan: -0.2, ring: 5 }));
      const tide = (bar, cs, vel = 0.42) => cs.forEach((c, i) => s.play('strings', (bar + i) * 6, `${c}/6`, { vel }));
      const one = 'F5/3 D5/3 | Bb4/2 C5/1 D5/3 | G5/3 F5/2 D5/1 | C5/6 | A4/2 C5/1 F5/3 | D5/2 C5/1 Bb4/3 | G4/2 Bb4/1 C5/3 | A4/5 _/1';
      const end = 'F5/3 D5/3 | Bb4/2 C5/1 D5/3 | G5/3 F5/2 D5/1 | C5/6 | A4/2 C5/1 F5/3 | D5/2 C5/1 G4/3 | Eb5/2 D5/1 C5/3 | Bb4/5 _/1';
      const two = 'G5/4 F5/2 | A5/4 F5/2 | F5/2 D5/1 A4/3 | Bb4/5 _/1 | Eb5/2 D5/1 C5/3 | F5/2 D5/1 A4/3 | D5/2 C5/1 Bb4/3 | C5/5 _/1';
      const right = { vel: 0.55, pan: 0.15 };
      left(0, A.slice(0, 2), 0.28); left(2, A); s.play('piano', 12, one, right);
      left(10, [...A.slice(0, 7), 'Bb2+F3+D4']); tide(10, [...A.slice(0, 7), 'Bb2+F3+D4'], 0.32); s.play('piano', 60, end, right);
      left(18, B); tide(18, B); s.play('piano', 108, two, { ...right, vel: 0.6 }); s.play('flute', 108, 'Bb5/6 A5/6 _/12 G5/6 F5/6 _/12', { vel: 0.2, pan: 0.4 });
      left(26, ['Bb2+F3+C4', 'Eb3+Bb3+G4', 'Bb2+F3+C4', 'Eb3+Bb3+F4'], 0.26); s.play('glass', 159, 'F5/6 G5/6 C6/6 Bb5/3', { vel: 0.28 });
      left(30, A); tide(30, A, 0.34); s.play('flute', 180, one, { vel: 0.42, pan: 0.15, hold: 0.95 });
      left(38, B); tide(38, B, 0.48); s.play('piano', 228, two, { ...right, vel: 0.62 }); s.play('piano', 228, two, { vel: 0.3, pan: 0.3, octave: 1 });
      left(46, [...A.slice(0, 7), 'Bb2+F3+D4'], 0.3); tide(46, [...A.slice(0, 7), 'Bb2+F3+D4'], 0.28); s.play('piano', 276, end, { ...right, vel: 0.48 });
      s.arp('piano', 324, 'Bb2+F3+D4+F4+Bb4', [0, 1, 2, 3, 4], 1.3, { vel: 0.3, ring: 9 }); s.play('strings', 324, 'Bb2+F3+D4/9', { vel: 0.26 });
    },
  },
  'tin-star-lullaby': {
    // Music box over a slow pad: the bedtime one.
    bpm: 70, seed: 41, reverb: 0.4, room: 4.2, scale: 'E F# G# A B C# D#', echo: { beats: 0.75, feedback: 0.4 },
    write(s) {
      const A = ['E3+B3+G#4', 'C#3+G#3+E4', 'A2+E3+C#4', 'B2+F#3+E4'], B = ['A2+E3+C#4', 'G#2+D#3+B3', 'F#2+C#3+A3', 'B2+F#3+D#4'];
      const pad = (bar, cs, vel = 0.55) => cs.forEach((c, i) => { s.play('pad', (bar + i) * 4, `${c}/4`, { vel }); s.play('bass', (bar + i) * 4, `${c.split('+')[0]}/3`, { vel: 0.3 }); });
      const box = { vel: 0.5, pan: 0.15, echo: 0.3 };
      const one = 'B5/1 G#5/.5 E5/1.5 F#5/1 | G#5/2 E5/1 _/1 | C#6/1 B5/.5 A5/1.5 E5/1 | F#5/3 _/1';
      const oneB = 'B5/1 G#5/.5 E5/1.5 F#5/1 | G#5/2 C#6/1 _/1 | E6/1 C#6/.5 A5/1.5 G#5/1 | F#5/1.5 E5/2 _/.5';
      const two = 'A5/1 C#6/1 E6/1 C#6/1 | B5/2 G#5/1 _/1 | A5/1 G#5/.5 F#5/1.5 C#5/1 | D#5/1 F#5/2 _/1';
      pad(0, ['E3+B3+G#4', 'E3+B3+F#4'], 0.45); s.play('glass', 2, 'E6/3 B5/3', { vel: 0.25, pan: -0.4 });
      pad(2, A); s.play('musicbox', 8, one, box);
      pad(6, A); s.play('musicbox', 24, oneB, box); every(4, (i) => s.arp('kalimba', 24 + i * 4, A[i], [null, 1, 2, 1], 1, { vel: 0.26, pan: -0.3 }));
      pad(10, B); s.play('musicbox', 40, two, box); every(4, (i) => s.arp('kalimba', 40 + i * 4, B[i], [null, 1, 2, 1], 1, { vel: 0.26, pan: -0.3 }));
      pad(14, A, 0.5); s.play('glass', 57, 'B5/3 _/1 G#5/3 _/1 E5/3 _/1 F#5/3', { vel: 0.3, pan: -0.3 });
      pad(18, A); s.play('ocarina', 72, one, { vel: 0.34, pan: 0.1, octave: -1, hold: 0.95 }); s.play('musicbox', 74, 'E6/4 B5/4 E6/4 D#6/2', { vel: 0.26, pan: 0.4, echo: 0.3 });
      pad(22, B); s.play('musicbox', 88, two, box); s.play('ocarina', 88, 'E5/4 D#5/4 C#5/4 B4/3', { vel: 0.26, pan: -0.15 });
      pad(26, B); s.play('musicbox', 104, two, { ...box, vel: 0.4 }); every(4, (i) => s.arp('kalimba', 104 + i * 4, B[i], [0, 1, 2, 1], 1, { vel: 0.26, pan: -0.3 }));
      pad(30, A, 0.5); s.play('musicbox', 120, oneB, { ...box, vel: 0.42 });
      pad(34, ['A2+E3+C#4', 'E3+B3+G#4'], 0.42); s.play('musicbox', 136, 'C#6/1.5 B5/1.5 G#5/2.5 E5/3', { vel: 0.3, pan: 0.1 });
      s.play('pad', 144, 'E2+B2+G#3/7', { vel: 0.4 }); s.play('musicbox', 146, 'E6/5', { vel: 0.22 });
    },
  },

  // ---------- in the game: slower, with room to think ----------
  'moss-and-morning-light': {
    // Harp-like plucks and a flute, D dorian.
    bpm: 74, seed: 53, reverb: 0.36, room: 3.8, scale: 'D E F G A B C',
    write(s) {
      const slow = (bar, cs, vel = 0.4) => cs.forEach((c, i) => s.arp('pluck', (bar + i) * 4, c, i % 2 ? [0, null, 1, 2, null, 3, null, null] : [0, 1, 2, 3, null, 2, null, null], 0.5, { vel, pan: -0.25, ring: 6 }));
      const pad = (bar, cs, vel = 0.45) => cs.forEach((c, i) => s.play('pad', (bar + i * 2) * 4, `${c}/8`, { vel }));
      const A = ['D3+A3+E4+A4', 'D3+A3+D4+F4', 'G2+D3+B3+E4', 'G2+D3+B3+D4', 'F2+C3+A3+E4', 'F2+C3+A3+C4', 'C3+G3+D4+E4', 'A2+E3+C4+E4'];
      const B = ['F2+C3+A3+G4', 'F2+C3+A3+E4', 'G2+D3+B3+A4', 'G2+D3+B3+G4', 'A2+E3+C4+G4', 'A2+E3+C4+E4', 'D3+A3+E4+A4', 'D3+A3+D4+F4'];
      const call = 'A4/2 D5/1 E5/1 | F5/1.5 E5/.5 D5/2 | B4/3 A4/1 | D5/3 _/1 | C5/2 A4/1 G4/1 | A4/3 _/1 | G4/1 E4/1 G4/2 | A4/3.5 _/.5';
      const reply = 'A5/3 G5/1 | E5/2 C5/2 | D5/1 G5/1 B5/2 | A5/3 _/1 | G5/1.5 E5/.5 C5/2 | E5/3 _/1 | F5/1 E5/1 D5/2 | D5/3.5 _/.5';
      slow(0, A.slice(0, 4), 0.34);
      slow(4, A); s.play('flute', 16, call, { vel: 0.42, pan: 0.2, hold: 0.95 });
      slow(12, A.slice(0, 4), 0.3); pad(12, ['D3+A3+D4', 'G2+D3+B3'], 0.36);
      slow(16, B); pad(16, ['F2+C3+A3', 'G2+D3+B3', 'A2+E3+C4', 'D3+A3+D4']); s.play('flute', 64, reply, { vel: 0.4, pan: 0.2, hold: 0.95, octave: 0 });
      // A clearing: only pads and a few bells.
      pad(24, ['F2+C3+G3', 'C3+G3+E4', 'G2+D3+B3', 'D3+A3+E4'], 0.55); s.play('glass', 98, 'E5/5 G5/6 _/2 D5/5 B5/6 A5/4', { vel: 0.32, pan: 0.3 });
      s.arp('pluck', 104, 'C3+G3+E4', [0, 1, 2], 0.6, { vel: 0.3, ring: 9 }); s.arp('pluck', 120, 'D3+A3+E4', [0, 1, 2], 0.6, { vel: 0.3, ring: 9 });
      slow(32, A); s.play('glass', 128, 'A5/8 _/1 B5/7 _/1 A5/7 G5/6', { vel: 0.22, pan: 0.4 });
      slow(40, A); pad(40, ['D3+A3+D4', 'G2+D3+B3', 'F2+C3+A3', 'C3+G3+E4'], 0.36); s.play('flute', 160, call, { vel: 0.4, pan: 0.2, hold: 0.95 });
      slow(48, B.slice(4), 0.34); pad(48, ['A2+E3+C4', 'D3+A3+D4'], 0.4); s.play('flute', 192, 'G5/1.5 E5/.5 C5/2 | E5/3 _/1 | F5/1 E5/1 D5/2 | A4/3.5 _/.5', { vel: 0.36, pan: 0.2, hold: 0.95 });
      slow(52, ['G2+D3+B3+E4', 'G2+D3+B3+D4', 'D3+A3+E4+A4'], 0.28);
      s.arp('pluck', 220, 'D3+A3+D4+E4+A4', [0, 1, 2, 3, 4], 0.7, { vel: 0.32, ring: 12 }); s.play('pad', 220, 'D3+A3/12', { vel: 0.4 });
    },
  },
  'grass-as-tall-as-me': {
    // Almost nothing: long held chords and one ocarina, G lydian.
    bpm: 60, seed: 67, reverb: 0.46, room: 4.8, scale: 'G A B C# D E F#', echo: { beats: 1, feedback: 0.45 },
    write(s) {
      const chords = ['G2+D3+B3+F#4', 'A2+E3+C#4', 'G2+D3+B3', 'E3+B3+F#4', 'G2+D3+A3+C#4', 'A2+E3+B3', 'B2+F#3+D4', 'D3+A3+E4', 'E3+B3+G4', 'A2+E3+C#4', 'G2+D3+B3+F#4', 'D3+A3+F#4', 'E3+B3+D4', 'A2+E3+B3', 'G2+D3+B3+F#4', 'G2+D3+A3', 'E3+B3+F#4', 'A2+E3+C#4', 'G2+D3+B3'];
      chords.forEach((c, i) => { s.play('pad', i * 10, `${c}/10`, { vel: 0.62 }); if (i % 2 === 0) s.play('bass', i * 10 + 1, `${c.split('+')[0]}/5`, { vel: 0.3 }); });
      const call = { vel: 0.42, pan: 0.1, hold: 0.95, echo: 0.22 };
      s.play('ocarina', 12, 'C#5/1.5 E5/.5 F#5/4 _/3 E5/1 C#5/1 B4/5', call);
      s.play('ocarina', 34, 'A4/1 B4/1 D5/4 _/1 C#5/1 B4/.5 A4/5', call);
      s.play('ocarina', 61, 'F#5/2 G5/.5 F#5/.5 D5/4 _/3 E5/1 F#5/.5 E5/.5 A4/5', call);
      s.play('ocarina', 82, 'B4/1.5 E5/.5 G5/3 F#5/1 E5/3', { ...call, vel: 0.46 });
      s.play('ocarina', 121, 'D5/1.5 E5/.5 F#5/4 _/3 A5/1 F#5/1 E5/6', call);
      s.play('ocarina', 142, 'D5/1 C#5/1 A4/2 B4/6', { ...call, vel: 0.36 });
      s.play('ocarina', 163, 'F#5/2 E5/1 B4/5 _/2 C#5/1 E5/5', { ...call, vel: 0.34 });
      // Seeds floating past.
      for (const [at, n] of [[27, 'F#5'], [28.5, 'B5'], [51, 'A5'], [53, 'E5'], [76, 'E6'], [77, 'B5'], [98, 'C#6'], [101, 'F#5'], [103.5, 'B5'], [106, 'D6'], [111, 'A5'], [113, 'F#5'], [137, 'D6'], [157, 'A5'], [159, 'D5'], [181, 'B5'], [183, 'D6']]) s.play('glass', at, `${n}/5`, { vel: 0.27, pan: at % 3 - 1, echo: 0.35 });
    },
  },
  'rain-on-the-workbench': {
    // Kalimba drops falling on and off the beat, with a slow marimba underneath.
    bpm: 84, seed: 79, reverb: 0.3, scale: 'A B C D E G', echo: { beats: 0.75, feedback: 0.45 },
    write(s) {
      const chords = ['A2+E3+C4', 'A2+E3+B3', 'G2+D3+B3', 'C3+G3+D4', 'A2+E3+C4', 'E2+B2+G3', 'D3+A3+C4', 'E2+B2+D3'];
      const drops = ['A5', 'C5', 'E5', 'G5', 'D5', 'A4', 'E4', 'G4', 'C6'];
      // How hard it rains, bar by bar in blocks of eight. Zero is a dry spell.
      const rain = [0.22, 0.34, 0.45, 0.14, 0.4, 0.5, 0.3, 0.12];
      every(64, (bar) => {
        const c = chords[bar % 8], level = rain[Math.floor(bar / 8)];
        const fits = drops.filter((d) => !(c.startsWith('G2') || c.startsWith('E2')) || !/^[AC]/.test(d));
        every(8, (k) => { if (s.random() < level * (k % 2 ? 0.75 : 1)) s.play('kalimba', bar * 4 + k / 2, `${fits[Math.floor(s.random() * fits.length)]}/2`, { vel: 0.24 + s.random() * 0.22, pan: s.random() * 1.4 - 0.7, echo: 0.3 }); });
        if (bar >= 4 && Math.floor(bar / 8) !== 3 && bar < 60) s.arp('marimba', bar * 4, c, bar % 2 ? [0, null, null, 1, null, null, 2, null] : [0, null, null, 2, null, 1, null, null], 0.5, { vel: 0.42, pan: -0.1, ring: 3 });
        if (bar % 2 === 0 && bar >= 8) s.play('pad', bar * 4, `${c.split('+').slice(0, 2).join('+')}/8`, { vel: 0.38 });
      });
      const tune = 'E5/1.5 D5/.5 C5/2 | B4/1 D5/1 E5/2 | D5/1.5 B4/.5 G4/2 | C5/2 D5/1 _/1 | E5/1.5 G5/.5 A5/2 | G5/1 E5/1 B4/2 | C5/1 D5/1 A4/2 | B4/3 _/1';
      s.play('pluck', 64, tune, { vel: 0.46, pan: 0.2 });
      s.play('flute', 104, 'E5/6 _/2 D5/3 B4/5 _/2 A4/6 _/1 E5/5', { vel: 0.24, pan: 0.3 });
      s.play('pluck', 160, tune, { vel: 0.48, pan: 0.2 }); s.play('flute', 176, 'C5/4 B4/4 A4/4 G4/3', { vel: 0.24, pan: -0.2 });
      s.play('pluck', 224, 'E5/1.5 D5/.5 C5/2 | B4/3 _/1 | D5/1.5 B4/.5 G4/2 | A4/5', { vel: 0.36, pan: 0.2 });
      s.play('marimba', 258, 'A2+E3+B3/5', { vel: 0.4 }); s.play('kalimba', 258, 'E5/1 A5/4', { vel: 0.3, echo: 0.3 });
    },
  },
  'under-the-quiet-hill': {
    // For caves and nights: low strings and slow bells in D minor. Hushed, not scary.
    bpm: 56, seed: 83, reverb: 0.5, room: 5.2, scale: 'D E F G A Bb C', echo: { beats: 1.5, feedback: 0.4 },
    write(s) {
      const chords = ['D2+A2+F3', 'Bb1+F2+D3+A3', 'F2+C3+A3', 'C2+G2+E3', 'G2+D3+Bb3', 'D2+A2+F3+C4', 'Bb1+F2+D3', 'A1+E2+C3+G3'];
      every(24, (i) => { if (i === 11) return; s.play(i % 8 < 4 ? 'pad' : 'strings', i * 8, `${chords[i % 8]}/8`, { vel: i % 8 < 4 ? 0.7 : 0.5, octave: i >= 16 ? 1 : 0 }); });
      every(12, (i) => s.play('bass', i * 16, `${chords[(i * 2) % 8].split('+')[0]}/6`, { vel: 0.32, octave: 1 }));
      const bell = { vel: 0.4, pan: 0.2, echo: 0.3 };
      s.play('glass', 9, 'A4/2 D5/1 F5/4 _/1 E5/2 C5/5 _/1 G4/3 C5/4', bell);
      s.play('glass', 41, 'D5/2 C5/2 A4/4 F4/3 _/1 D5/4 C5/2 E5/4', bell);
      s.play('piano', 64, 'F4/1.5 G4/.5 A4/4 _/2 | D5/2 C5/1 A4/3 _/2 | C5/1.5 A4/.5 F4/4 _/2 | G4/2 E4/4 _/2', { vel: 0.42, pan: -0.15 });
      s.play('piano', 97, 'Bb4/1.5 A4/.5 G4/4 _/2 | A4/2 C5/1 F4/4 _/1 | F4/1 G4/1 D4/4 _/2 | E4/5', { vel: 0.42, pan: -0.15 });
      s.play('glass', 129, 'A5/2 F5/1 D5/4 _/1 F5/2 D5/5 _/1 C6/2 A5/5', { ...bell, vel: 0.3 });
      s.play('ocarina', 160, 'D5/3 Bb4/1 G4/3 _/1 | A4/2 C5/1 F5/4 _/1 | D5/2 F5/1 Bb4/4 _/1 | C5/2 G4/1 A4/4', { vel: 0.3, hold: 0.95 });
      s.play('piano', 192, 'D3+A3+F4/8', { vel: 0.34 }); s.play('pad', 192, 'D3+A3+F4/12', { vel: 0.45 }); s.play('glass', 194, 'A5/2 D5/6', { ...bell, vel: 0.26 });
    },
  },
  'kite-weather': {
    // The sunny one: strummed plucks in six with a whistling tune, A major. Beats are quavers.
    bpm: 168, seed: 97, reverb: 0.24, scale: 'A B C# D E F# G#',
    write(s) {
      const A = ['A2+E3+C#4+E4', 'A2+E3+B3+E4', 'D3+A3+C#4+F#4', 'D3+A3+B3+E4', 'F#2+C#3+A3+E4', 'E2+B2+G#3+E4', 'D3+A3+C#4+F#4', 'E2+B2+A3+E4'];
      const B = ['D3+A3+F#4+A4', 'E3+B3+G#4+B4', 'C#3+G#3+E4+B4', 'F#2+C#3+A3+E4', 'B2+F#3+D4+A4', 'C#3+G#3+E4+B4', 'D3+A3+F#4+A4', 'E3+B3+E4+A4'];
      const strum = (bar, cs, vel = 0.38) => cs.forEach((c, i) => s.arp('pluck', (bar + i) * 6, c, i % 2 ? [0, 2, 3, 1, 3, 2] : [0, 1, 2, 3, 2, 1], 1, { vel, pan: -0.25, ring: 5 }));
      const thin = (bar, cs, vel = 0.32) => cs.forEach((c, i) => s.arp('pluck', (bar + i) * 6, c, [0, null, 2, 3, null, null], 1, { vel, pan: -0.25, ring: 6 }));
      const one = 'E5/3 C#5/2 B4/1 | A4/2 B4/1 C#5/3 | F#5/3 E5/2 C#5/1 | B4/5 _/1 | C#5/2 E5/1 A5/3 | G#5/2 F#5/1 E5/3 | F#5/2 E5/1 C#5/3 | B4/5 _/1';
      const oneEnd = 'E5/3 C#5/2 B4/1 | A4/2 B4/1 C#5/3 | F#5/3 E5/2 C#5/1 | B4/5 _/1 | C#5/2 E5/1 A5/3 | G#5/2 F#5/1 E5/3 | D5/2 C#5/1 B4/3 | A4/5 _/1';
      const two = 'A5/3 F#5/3 | G#5/2 F#5/1 E5/3 | E5/2 G#5/1 B5/3 | A5/5 _/1 | F#5/2 E5/1 D5/3 | E5/2 D5/1 C#5/3 | D5/2 F#5/1 A5/3 | B5/3 G#5/2 _/1';
      const wind = { vel: 0.4, pan: 0.2, hold: 0.92 };
      thin(0, A.slice(0, 4)); strum(4, A); s.play('flute', 24, one, wind);
      strum(12, A); s.play('flute', 72, oneEnd, wind); s.play('kalimba', 72, 'A4/6 E5/6 F#5/6 E5/6 C#5/6 B4/6 F#5/6 E5/5', { vel: 0.26, pan: 0.45 });
      thin(20, ['D3+A3+C#4+F#4', 'A2+E3+B3+E4', 'D3+A3+C#4+F#4', 'E2+B2+A3+E4']);
      strum(24, B); B.forEach((c, i) => s.play('strings', (24 + i) * 6, `${c}/6`, { vel: 0.3 })); s.play('flute', 144, two, { ...wind, vel: 0.44 });
      thin(32, A); s.play('kalimba', 192, one, { vel: 0.38, pan: 0.25 });
      thin(40, ['D3+A3+C#4+F#4', 'A2+E3+C#4+E4', 'B2+F#3+D4+A4', 'E2+B2+A3+E4', 'D3+A3+C#4+F#4', 'A2+E3+C#4+E4'], 0.26); s.play('glass', 243, 'A5/8 _/4 E5/8 _/4 F#5/6', { vel: 0.24 });
      strum(46, B); B.forEach((c, i) => s.play('strings', (46 + i) * 6, `${c}/6`, { vel: 0.34 })); s.play('flute', 276, two, { ...wind, vel: 0.44 }); s.play('kalimba', 276, two, { vel: 0.22, pan: -0.45 });
      strum(54, A); s.play('flute', 324, oneEnd, wind);
      thin(62, ['D3+A3+C#4+F#4', 'A2+E3+B3+E4', 'D3+A3+C#4+F#4', 'A2+E3+B3+E4'], 0.26); s.play('flute', 384, 'F#5/3 E5/6', { ...wind, vel: 0.28 });
      thin(66, ['D3+A3+C#4+F#4', 'E2+B2+A3+D4'], 0.22);
      s.arp('pluck', 408, 'A2+E3+C#4+E4+B4', [0, 1, 2, 3, 4], 1.4, { vel: 0.34, ring: 16 });
    },
  },
  'one-lamp-left-on': {
    // Late evening: piano with long pauses, strings very far back, E flat.
    bpm: 58, seed: 101, reverb: 0.42, room: 4.4, scale: 'Eb F G Ab Bb C D',
    write(s) {
      const hand = (beat, c, vel = 0.34) => s.arp('piano', beat, c, [0, 1, 2, null], 0.75, { vel, pan: -0.2, ring: 8, until: 4 });
      const A = ['Eb2+Bb2+G3', 'C3+G3+Eb4', 'Ab2+Eb3+C4', 'Bb2+F3+Ab3'], B = ['Ab2+Eb3+G3', 'G2+D3+Bb3', 'F2+C3+Ab3', 'Bb2+F3+D4'];
      const verse = (bar, cs, tune, vel = 0.5, far = 0) => {
        cs.forEach((c, i) => { hand((bar + i) * 4, c); if (far) s.play('strings', (bar + i) * 4, `${c}/4`, { vel: far, octave: i % 4 === 0 && c.startsWith('Eb2') ? 1 : 0 }); });
        s.play('piano', bar * 4, tune, { vel, pan: 0.15 });
      };
      const one = '_/1.5 G4/.5 Bb4/1 D5/1 | C5/2.5 _/1.5 | _/1 Eb5/1 C5/.5 Bb4/1.5 | Ab4/1 F4/2.5 _/.5';
      const oneUp = '_/1.5 G4/.5 Bb4/1 F5/1 | Eb5/2.5 _/1.5 | _/1 C5/1 Eb5/.5 G5/1.5 | F5/1 D5/2.5 _/.5';
      const two = '_/1 C5/1 Bb4/.5 G4/1.5 | Bb4/2 D5/1.5 _/.5 | _/1 C5/1 Ab4/.5 F4/1.5 | F4/1 Bb4/2.5 _/.5';
      const home = '_/1.5 G4/.5 Bb4/1 D5/1 | C5/2.5 _/1.5 | _/1 C5/1 Bb4/.5 Ab4/1.5 | F4/1 Eb4/2.5 _/.5';
      verse(1, A, one); verse(6, A, oneUp); verse(11, B, two, 0.5, 0.26); verse(16, A, home, 0.46, 0.26);
      // The lamp hums to itself.
      ['Ab2+Eb3+C4', 'Eb3+Bb3+G4', 'F2+C3+Ab3', 'Bb2+F3+C4'].forEach((c, i) => s.play('pad', 82 + i * 6, `${c}/6`, { vel: 0.55 }));
      s.play('glass', 84, 'G5/5 _/1 Bb5/5 _/1 C5/5 _/1 F5/4', { vel: 0.28, pan: 0.3 });
      verse(27, A, oneUp, 0.52, 0.3); verse(31, B, two, 0.54, 0.34); verse(35, B, '_/1 Eb5/1 C5/.5 G4/1.5 | Bb4/2 G5/1.5 _/.5 | _/1 F5/1 C5/.5 Ab4/1.5 | Bb4/1 D5/2.5 _/.5', 0.54, 0.36);
      verse(40, A, one, 0.42, 0.24); verse(45, A, home, 0.4); hand(200, 'Ab2+Eb3+C4', 0.28); s.play('piano', 201.5, 'G4/1 Bb4/4', { vel: 0.32 });
      s.arp('piano', 207, 'Eb2+Bb2+G3+D4+Bb4', [0, 1, 2, 3, 4], 0.9, { vel: 0.32, ring: 14 }); s.play('strings', 207, 'Eb3+Bb3/12', { vel: 0.24 });
    },
  },
};
