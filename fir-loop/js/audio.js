/*
 * A small bell synth that plays public-domain carols and reports every beat
 * and note, so programs can react to the music. No audio files are used.
 *
 * Scores: note name, octave marks (' up, , down), then length in beats.
 * Chords are listed one per `span` beats.
 */
(function () {
  'use strict';

  const JB = 'e1 e1 e2 e1 e1 e2 e1 g1 c1.5 d.5 e4 f1 f1 f1.5 f.5 f1 e1 e1 e.5 e.5';
  const DH = "g1.5 f.5 e1 d1 c1 d1 e1 c1 d.5 e.5 f.5 d.5 e1.5 d.5 c1 b,1 c2";

  const SONGS = {
    jingle: {
      name: 'Jingle Bells', by: 'James Pierpont, 1857', bpm: 184, bar: 4, span: 4, lead: 0,
      score: `${JB} e1 d1 d1 e1 d2 g2 ${JB} g1 g1 f1 d1 c4`,
      chords: 'C C C C F C D G C C C C F C G C',
    },
    deck: {
      name: 'Deck the Halls', by: 'Welsh melody, 1500s', bpm: 168, bar: 4, span: 2, lead: 0,
      score: `${DH} ${DH} d1.5 e.5 f1 d1 e1.5 f.5 g1 d1 e.5 f#.5 g1 a.5 b.5 c'1 b1 a1 g2 g1.5 f.5 e1 d1 c1 d1 e1 c1 a.5 a.5 a.5 a.5 g1.5 f.5 e1 d1 c2`,
      chords: 'C C C C G C G C C C C C G C G C G G C G C G D G C C C C F C G C',
    },
    silent: {
      name: 'Silent Night', by: 'Franz Gruber, 1818', bpm: 88, bar: 3, span: 3, lead: 0,
      score: "g1.5 a.5 g1 e3 g1.5 a.5 g1 e3 d'2 d'1 b3 c'2 c'1 g3 a2 a1 c'1.5 b.5 a1 g1.5 a.5 g1 e3 a2 a1 c'1.5 b.5 a1 g1.5 a.5 g1 e3 d'2 d'1 f'1.5 d'.5 b1 c'3 e'3 c'1 g1 e1 g1.5 f.5 d1 c3 c3",
      chords: 'C C C C G G C C F F C C F F C C G G C C C G C C',
    },
    wish: {
      name: 'We Wish You a Merry Christmas', by: 'English carol', bpm: 176, bar: 3, span: 3, lead: 1,
      score: 'g,1 c1 c.5 d.5 c.5 b,.5 a,1 a,1 a,1 d1 d.5 e.5 d.5 c.5 b,1 g,1 g,1 e1 e.5 f.5 e.5 d.5 c1 a,1 g,.5 g,.5 a,1 d1 b,1 c2 g,1 c1 c1 c1 b,2 b,1 c1 b,1 a,1 g,2 d1 e1 d1 c1 g1 g,1 g,.5 g,.5 a,1 d1 b,1 c2',
      chords: 'C F D G E Am G C C G D G C G G C',
    },
  };

  const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const CHORD = { C: [0, 4, 7], D: [2, 6, 9], E: [4, 8, 11], F: [5, 9, 12], G: [7, 11, 14], Am: [9, 12, 16] };

  for (const song of Object.values(SONGS)) {
    let at = 0;
    song.notes = song.score.split(' ').map(tok => {
      const [, letter, sharp, oct, len] = /^([a-g])(#?)([',]?)([\d.]+)$/.exec(tok);
      const midi = 72 + STEP[letter] + (sharp ? 1 : 0) + (oct === "'" ? 12 : oct === ',' ? -12 : 0);
      const note = { at, midi, len: +len };
      at += +len;
      return note;
    });
    song.beats = at;
    const pitches = song.notes.map(k => k.midi);
    song.low = Math.min(...pitches);
    song.high = Math.max(...pitches);
    song.chordList = song.chords.split(' ');
  }

  let ctx, out, hush, song = null, events = [], timer = 0, startAt = 0, queue = [], cursor = 0, loopNo = 0;
  const pulse = { beat: 0, hit: 0, note: 0.5 };
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);

  function boot() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createDynamicsCompressor();
    const volume = ctx.createGain();
    volume.gain.value = 0.75;
    master.connect(volume).connect(ctx.destination);
    // A cold, roomy echo: two seconds of decaying noise.
    const length = ctx.sampleRate * 2, impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let k = 0; k < length; k++) data[k] = (Math.random() * 2 - 1) * (1 - k / length) ** 3;
    }
    const room = ctx.createConvolver(), wet = ctx.createGain();
    room.buffer = impulse;
    wet.gain.value = 0.28;
    out = ctx.createGain();
    out.connect(master);
    out.connect(room).connect(wet).connect(master);
    hush = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const d = hush.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
  }

  function tone(freq, when, gain, decay, type = 'sine') {
    const osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(gain, when + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    osc.connect(amp).connect(songBus);
    osc.start(when);
    osc.stop(when + decay + 0.02);
  }
  const bell = (midi, when, gain) => {
    const f = hz(midi);
    tone(f, when, gain, 1.5);
    tone(f * 2, when, gain * 0.35, 0.9);
    tone(f * 3.01, when, gain * 0.16, 0.45);
    tone(f * 5.4, when, gain * 0.07, 0.2);
  };
  function shaker(when, gain) {
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), amp = ctx.createGain();
    src.buffer = hush;
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + 0.08);
    src.connect(filter).connect(amp).connect(songBus);
    src.start(when);
  }

  let songBus = null; // one gain per performance, so stopping is instant

  function score(s) {
    const list = s.notes.map(k => ({ at: k.at, kind: 'note', midi: k.midi }));
    for (let b = 0; b < s.beats; b++) {
      const since = b - s.lead;
      const chord = since >= 0 ? CHORD[s.chordList[Math.floor(since / s.span)]] : null;
      const down = since >= 0 && since % s.span === 0;
      const strong = since >= 0 && since % s.bar === 0;
      list.push({ at: b, kind: 'beat', chord, down, strong, step: since });
    }
    return list.sort((p, q) => p.at - q.at);
  }

  function schedule() {
    const beat = 60 / song.bpm;
    for (;;) {
      if (cursor === events.length) { cursor = 0; loopNo++; }
      const ev = events[cursor];
      const when = startAt + (ev.at + loopNo * song.beats) * beat;
      if (when > ctx.currentTime + (document.hidden ? 2.5 : 0.25)) return; // background tabs run timers slowly
      cursor++;
      if (when < ctx.currentTime - 0.05) continue; // the tab was asleep
      if (ev.kind === 'note') {
        bell(ev.midi, when, 0.2);
        queue.push({ when, hit: 1, note: (ev.midi - song.low) / (song.high - song.low) });
      } else {
        if (ev.chord) {
          if (ev.down) tone(hz(36 + ev.chord[0]), when, 0.26, 0.9, 'triangle');
          else for (const k of ev.chord) tone(hz(60 + k), when, 0.045, 0.5, 'triangle');
        }
        shaker(when, ev.strong ? 0.1 : 0.05);
        queue.push({ when, beat: ev.strong ? 1 : 0.7 });
      }
    }
  }

  const Music = {
    SONGS,
    get playing() { return song && song.id; },
    play(id) {
      Music.stop();
      if (!Object.hasOwn(SONGS, id)) return;
      if (!ctx) boot();
      ctx.resume();
      song = { ...SONGS[id], id };
      events = score(song);
      songBus = ctx.createGain();
      songBus.connect(out);
      cursor = loopNo = 0;
      startAt = ctx.currentTime + 0.12;
      timer = setInterval(schedule, 60);
      schedule();
    },
    stop() {
      clearInterval(timer);
      if (songBus) { songBus.disconnect(); songBus = null; }
      song = null;
      queue = [];
    },
    /** Called once a frame. With no music, the beat keeps a steady 100 a minute. */
    read(dt, t) {
      if (!song) {
        pulse.beat = pulse.hit = Math.exp(-5 * ((t * 100 / 60) % 1));
        pulse.note = 0.5 + 0.5 * Math.sin(Math.floor(t * 100 / 60) * 1.7);
        return pulse;
      }
      pulse.beat *= Math.exp(-5 * dt);
      pulse.hit *= Math.exp(-4 * dt);
      while (queue.length && queue[0].when <= ctx.currentTime) {
        const ev = queue.shift();
        if (ev.hit) { pulse.hit = 1; pulse.note = ev.note; } else pulse.beat = ev.beat;
      }
      return pulse;
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Music;
  else self.Music = Music;
})();
