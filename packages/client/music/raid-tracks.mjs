// The raid's tune, original like the rest (see tracks.mjs): spooky, not horrifying. Tiptoeing low notes in D minor,
// a creaky little melody and a far-off bell.
export const RAID_TRACKS = {
  'something-at-the-gate': {
    bpm: 108, seed: 131, reverb: 0.34, room: 3.6, scale: 'D E F G A Bb C C#', echo: { beats: 1.5, feedback: 0.3 },
    write(s) {
      const chords = ['D2+A2+F3', 'D2+A2+F3', 'Bb1+F2+D3', 'A1+E2+C#3', 'D2+A2+F3', 'G2+D3+Bb3', 'Bb1+F2+D3', 'A1+E2+C#3'];
      // Tiptoe: one low note on each beat, with a little skip at the end of the bar.
      const creep = (bar, vel = 0.5) => chords.forEach((c, i) => {
        const [root, fifth, third] = c.split('+');
        s.play('pluck', (bar + i) * 4, `${root}/1 ${fifth}/1 ${third}/1 ${fifth}/.5 ${fifth}/.5`, { vel, pan: -0.25, octave: 1 });
      });
      const heart = (bar, vel = 0.5) => chords.forEach((c, i) => s.play('bass', (bar + i) * 4, `${c.split('+')[0]}/.5 ${c.split('+')[0]}/1.5 _/2`, { vel, octave: 1 }));
      const low = (bar, vel = 0.5) => chords.forEach((c, i) => s.play('strings', (bar + i) * 4, `${c}/4`, { vel, octave: 1 }));
      const knock = (bar) => chords.forEach((c, i) => s.play('marimba', (bar + i) * 4 + 1.5, `${c.split('+')[1]}/.5 _/1.5 ${c.split('+')[1]}/.5`, { vel: 0.38, pan: 0.35, octave: 1 }));
      const sneak = 'D5/1 _/.5 F5/.5 E5/1 D5/1 | A4/3 _/1 | Bb4/1 _/.5 D5/.5 F5/1 E5/1 | C#5/3 _/1 | D5/1 _/.5 F5/.5 A5/1 F5/1 | G5/1.5 F5/.5 D5/2 | F5/1 E5/1 D5/1 Bb4/1 | A4/3 _/1';
      const answer = 'A5/.5 _/.5 A5/.5 _/.5 G5/1 F5/1 | E5/1 F5/1 D5/2 | F5/.5 _/.5 F5/.5 _/.5 E5/1 D5/1 | E5/1 C#5/1 A4/2 | A5/.5 _/.5 A5/.5 _/.5 Bb5/1 A5/1 | G5/2 D5/2 | D5/1 F5/1 Bb5/1 A5/1 | E5/3 _/1';
      creep(0, 0.4); low(0, 0.32);
      creep(8); heart(8); s.play('ocarina', 32, sneak, { vel: 0.46, pan: 0.15, hold: 0.9 });
      creep(16); heart(16); knock(16); s.play('musicbox', 64, answer, { vel: 0.4, pan: 0.3, echo: 0.25 });
      creep(24); heart(24); low(24, 0.45); knock(24); s.play('ocarina', 96, sneak, { vel: 0.5, pan: 0.15, hold: 0.9 });
      s.play('glass', 98, 'A5/6 _/6 E6/6 _/6 A5/6', { vel: 0.2, pan: -0.4 });
      creep(32, 0.42); low(32, 0.4); s.play('glass', 128, 'D5/4 A4/4 Bb4/4 C#5/4 D5/4 G5/4 F5/4 E5/4', { vel: 0.3, pan: 0.2, echo: 0.3 });
      creep(40); heart(40); knock(40); low(40, 0.4); s.play('musicbox', 160, answer, { vel: 0.42, pan: 0.3, echo: 0.25 }); s.play('ocarina', 160, 'D4/4 D4/4 Bb3/4 A3/4 D4/4 D4/4 D4/4 C#4/3', { vel: 0.24, pan: -0.15 });
      s.play('pad', 192, 'D2+A2+F3/8', { vel: 0.45 }); s.play('glass', 193, 'A5/2 D5/6', { vel: 0.26 });
    },
  },
};
