(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const framed = self !== top; // inside a preview, where links and downloads don't work
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  const PRESETS = [
    ['Ribbon', 'hsl(y*1.5 + a - t*0.12, 0.95, 0.5)'],
    ['Candy cane', 'fract(a + y*3 - t*0.15) < 0.5 ? rgb(1, 0.02, 0.1) : rgb(1, 0.9, 0.85)'],
    ['Candles', 'rgb(1, 0.62, 0.22) * (0.25 + 0.75*noise(i*9, t*2.5))'],
    ['Aurora', 'hsl(0.36 + 0.4*noise(x*1.5 + t*0.2, y*2), 1, 0.65*noise(x*2 - t*0.3, y*5 + z))'],
    ['Snowfall', 'rgb(0.75, 0.87, 1) * (0.05 + pow(fract(y + t*0.2 + rnd), 9))'],
    ['Classic', 'hsl(floor(rand(i*7)*4)*0.22, 1, 0.5) * (0.35 + 0.65*pow(sin(t*1.2 + rnd*99)*0.5 + 0.5, 2))'],
    ['Hearth', 'rgb(1.5, 0.45, 0.07) * clamp(noise(x*3 + z*3, y*5 - t*1.6)*2 - y*1.1, 0.02, 1)'],
    ['Bells', 'hsl(0.95 - note*0.45, 0.95, 0.5) * (0.1 + 0.9*smooth(0.3, 0, abs(y - note))*hit) + 0.1*beat'],
    ['Drum', 'y < 0.12 + beat*0.85 ? hsl(0.42 - y*0.45, 1, 0.5) : rgb(0.02, 0.02, 0.12)'],
    ['Comets', 'mix(0.06, hsl(0.55 + y*0.4, 0.8, 0.6), pow(fract(y*3 - a - t*0.4), 5))'],
    ['Plasma', 'hsl(0.8 + 0.22*sin(x*4 + t) + 0.22*cos(y*7 - t*0.8 + z*2), 0.95, 0.5)'],
    ['Lighthouse', 'rgb(1, 0.82, 0.5)*pow(fract(t*0.15 - a), 6) + rgb(0.04, 0.05, 0.3)'],
  ];

  // ---------- program state ----------
  const codeBox = $('code'), paint = $('paint'), status = $('status'), knobs = $('knobs');
  let blend = 0; // how long the next change of program fades, in ms
  let source = '', program = () => [0, 0, 0], history = [];
  const compiled = PRESETS.map(([, code]) => Lang.compile(code));

  function highlight(errorAt) {
    paint.textContent = '';
    const text = codeBox.value;
    let last = 0, marked = false;
    const add = (s, cls) => {
      const el = document.createElement('span');
      el.textContent = s;
      if (cls) el.className = cls;
      paint.append(el);
    };
    for (const tok of Lang.tokenize(text)) {
      if (tok.pos > last) add(text.slice(last, tok.pos));
      let cls = tok.kind === 'num' ? 'num' : tok.kind === 'op' ? 'op' : Object.hasOwn(Lang.FUNCS, tok.text) ? 'fn' : 'var';
      if (errorAt !== undefined && !marked && tok.pos >= errorAt) { cls += ' err'; marked = true; }
      add(tok.text, cls);
      last = tok.pos + tok.text.length;
    }
    add(text.slice(last) + '\u200b');
  }

  /** Try the text in the box. A broken line leaves the last good program running. */
  function run() {
    const text = codeBox.value;
    try {
      program = Lang.compile(text);
      source = text;
      store.set('firloop.code', text);
      status.textContent = 'Running';
      status.className = '';
      highlight();
      markPreset();
      return true;
    } catch (e) {
      if (!('pos' in e)) throw e;
      status.textContent = e.message + '.';
      status.className = 'bad';
      highlight(e.pos);
      return false;
    }
  }
  function load(code) {
    if (codeBox.value && codeBox.value !== code) remember(codeBox.value);
    codeBox.value = code;
    run();
    drawKnobs();
  }
  function remember(code) {
    if (history[history.length - 1] !== code) history.push(code);
    if (history.length > 50) history.shift();
    $('undo').disabled = false;
  }
  $('undo').onclick = () => {
    const code = history.pop();
    $('undo').disabled = !history.length;
    if (code === undefined) return;
    codeBox.value = code;
    run();
    drawKnobs();
  };

  // ---------- knobs: every number in the code becomes a slider ----------
  let knobsFor = ''; // the code the sliders were made from; a half-typed line goes back to it
  function drawKnobs() {
    knobsFor = codeBox.value;
    knobs.textContent = '';
    const toks = Lang.tokenize(codeBox.value);
    const nums = toks.map((tok, k) => ({ tok, k })).filter(o => o.tok.kind === 'num').slice(0, 8);
    for (const { tok, k } of nums) {
      const value = parseFloat(tok.text), max = value <= 1 ? (value > 0.5 ? 2 : 1) : Math.ceil(value * 2);
      const label = document.createElement('label'), text = document.createElement('span'), slider = document.createElement('input');
      const prev = k ? toks[k - 1].text : '';
      const before = prev === ',' ? ', ' : toks.slice(Math.max(0, k - 2), k).map(o => o.text).join('');

      const show = v => {
        const b = document.createElement('b');
        b.textContent = v;
        text.replaceChildren(before, b);
      };
      show(tok.text);
      slider.type = 'range';
      slider.id = 'knob' + k;
      slider.min = 0; slider.max = max; slider.step = max <= 2 ? 0.01 : 0.1;
      slider.value = value;
      slider.setAttribute('aria-label', `Number after ${before || 'the start'}`);
      let fresh = true;
      slider.oninput = () => {
        if (fresh) { remember(codeBox.value); fresh = false; }
        const now = Lang.tokenize(codeBox.value)[k];
        if (!codeBox.value || !now || now.kind !== 'num' || codeBox.value !== knobsFor) { codeBox.value = knobsFor; return slider.oninput(); }
        const v = String(+slider.value);
        codeBox.value = codeBox.value.slice(0, now.pos) + v + codeBox.value.slice(now.pos + now.text.length);
        knobsFor = codeBox.value;
        show(v);
        run();
      };
      slider.onchange = () => { fresh = true; };
      label.append(text, slider);
      knobs.append(label);
    }
  }
  codeBox.oninput = () => { if (run()) drawKnobs(); };
  codeBox.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) e.preventDefault(); };

  // ---------- presets ----------
  const GW = 24, GH = 11;
  function swatch(code, run) {
    const c = document.createElement('canvas');
    c.width = GW; c.height = GH;
    return { c, code, run: run || Lang.compile(code), ctx: c.getContext('2d'), img: new ImageData(GW, GH) };
  }
  const swatches = PRESETS.map(([name, code], k) => {
    const b = document.createElement('button'), s = swatch(code, compiled[k]);
    b.append(s.c, name);
    b.onclick = () => { blend = 600; load(code); };
    $('presets').append(b);
    return { ...s, b };
  });
  function markPreset() { for (const s of swatches) s.b.setAttribute('aria-pressed', s.code === codeBox.value); }
  function drawSwatch({ ctx, img, run }, t, pulse) {
    for (let row = 0; row < GH; row++) for (let col = 0; col < GW; col++) {
      const y = 1 - (row + 0.5) / GH, a = col / GW, i = row * GW + col, s = Math.sin(a * 6.283), q = Math.cos(a * 6.283);
      const c = run({ i, n: GW * GH, x: s * (1 - y), y, z: q * (1 - y), a, rnd: Lang.rand(i), t, ...pulse });
      for (let m = 0; m < 3; m++) img.data[i * 4 + m] = 255 * (c[m] || 0);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  // ---------- surprise ----------
  $('surprise').onclick = () => {
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const num = (lo, hi) => String(+(lo + Math.random() * (hi - lo)).toFixed(2));
    const field = () => pick([
      () => `y*${num(0.5, 3)}`, () => `a + y*${num(0.5, 4)}`, () => `noise(x*${num(1, 4)}, y*${num(2, 6)} - t*${num(0.2, 0.9)})`,
      () => `0.3*sin(y*${num(3, 12)} + x*${num(1, 5)} - t)`, () => `abs(x)*${num(0.4, 1.4)}`, () => `rnd*${num(0.1, 0.5)}`,
    ])();
    const glow = () => pick([
      () => `pow(fract(y*${num(1, 4)} + a - t*${num(0.1, 0.5)}), ${num(2, 6)})`, () => `(0.2 + 0.8*beat)`,
      () => `smooth(0.2, 0.8, noise(x*3 + t*${num(0.2, 0.7)}, y*${num(3, 8)}))`, () => `(0.3 + 0.7*pow(sin(t + rnd*99)*0.5 + 0.5, 3))`,
      () => `(fract(a*${pick([2, 3, 4, 5])} + y*${num(1, 4)} + t*0.1) < 0.5 ? 1 : 0.12)`,
    ])();
    blend = 600;
    load(`hsl(${num(0, 1)} + ${num(0.2, 0.7)}*${field().replace(/^(a .*)$/, '($1)')} + t*${num(0.01, 0.12)}, 0.95, 0.52) * ${glow()}`);
  };

  // ---------- music ----------
  const songIds = Object.keys(Music.SONGS);
  const songButtons = songIds.map(id => {
    const b = document.createElement('button');
    b.textContent = Music.SONGS[id].name;
    b.title = Music.SONGS[id].by;
    b.onclick = () => { Music.playing === id ? Music.stop() : Music.play(id); markSong(); };
    $('songs').append(b);
    return b;
  });
  let lastSong = 'jingle';
  function markSong() {
    if (Music.playing) lastSong = Music.playing;
    $('sound').setAttribute('aria-pressed', !!Music.playing);
    $('lessonPlay').textContent = Music.playing ? 'Stop music' : 'Play music';
    songButtons.forEach((b, k) => b.setAttribute('aria-pressed', Music.playing === songIds[k]));
  }
  markSong();
  $('sound').onclick = $('lessonPlay').onclick = () => { Music.playing ? Music.stop() : Music.play(lastSong); markSong(); };

  for (const [name, text] of Object.entries(Lang.VARS)) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = name; dd.textContent = text;
    $('vars').append(dt, dd);
  }

  // ---------- gifts: the whole present lives in the link ----------
  const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const encode = gift => {
    let bin = '';
    for (const b of new TextEncoder().encode(JSON.stringify(gift))) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  function decode(hash) {
    const m = /^#gift=([\w-]+)$/.exec(hash);
    if (!m) return null;
    try {
      const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
      const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
      const gift = {
        code: clip(raw.code, Lang.MAX_LENGTH), to: clip(raw.to, 40), from: clip(raw.from, 40), msg: clip(raw.msg, 280),
        song: songIds.includes(raw.song) ? raw.song : '', until: /^\d{4}-12-25$/.test(raw.until) ? raw.until : '',
      };
      Lang.compile(gift.code);
      return gift;
    } catch { return null; }
  }
  const morning = until => new Date(+until.slice(0, 4), 11, 25);
  const today = new Date();
  const sealable = !(today.getMonth() === 11 && today.getDate() >= 25);
  $('sealRow').hidden = !sealable;

  const collect = () => ({
    code: source, to: $('to').value.trim(), from: $('from').value.trim(), msg: $('msg').value.trim(), song: $('song').value,
    until: sealable && $('seal').checked ? `${today.getFullYear()}-12-25` : '',
  });
  const giftLink = () => location.href.split('#')[0] + '#gift=' + encode(collect());

  $('song').append(new Option('No music', ''), ...songIds.map(id => new Option(Music.SONGS[id].name, id)));
  $('song').value = 'jingle';
  $('wrap').onclick = () => {
    if (Music.playing) $('song').value = Music.playing;
    $('link').hidden = true;
    $('linkNote').textContent = framed
      ? 'Gift links start working once the site is at its own web address. You can still see what they’ll see.'
      : location.protocol === 'file:' ? 'This link only opens on your computer until the site is online.'
        : 'The gift is stored in the link itself, so anyone with the link can read it.';
    $('copyLink').disabled = framed;
    $('wrapBox').showModal();
  };
  async function copy(text, button, done) {
    const label = button.textContent;
    try { await navigator.clipboard.writeText(text); button.textContent = done; } catch { return false; }
    setTimeout(() => { button.textContent = label; }, 1800);
    return true;
  }
  $('copyLink').onclick = async () => {
    const url = giftLink();
    $('link').value = url;
    $('link').hidden = false;
    if (!await copy(url, $('copyLink'), 'Link copied')) { $('link').select(); $('linkNote').textContent = 'Copying was blocked. Select the link below and copy it yourself.'; }
  };
  for (const id of ['to', 'from', 'msg', 'song', 'seal']) $(id).addEventListener('input', () => { $('link').hidden = true; });

  let gift = null, previewing = false, litAt = null, clock = 0;

  function showGift(g, isPreview) {
    gift = { ...g, program: Lang.compile(g.code) };
    previewing = isPreview;
    litAt = null;
    Music.stop(); markSong();
    endShow();
    document.body.classList.add('gift');
    $('gift').hidden = false;
    $('sealed').hidden = false;
    $('opened').hidden = true;
    $('endPreview').hidden = !isPreview;
    $('gTo').textContent = g.to ? `For ${g.to}` : 'A tree for you';
    $('gFrom').textContent = g.from ? `From ${g.from}` : '';
    $('gMsg').textContent = g.msg || 'Merry Christmas!';
    $('gSign').textContent = g.from;
    $('gMake').textContent = isPreview ? 'Back to editing' : 'Make one to send back';
    clearInterval(clock);
    const tick = () => {
      const left = g.until ? morning(g.until) - Date.now() : 0;
      const locked = left > 0;
      $('gWait').hidden = !locked;
      $('gOpen').hidden = locked && !isPreview;
      $('gOpen').textContent = locked ? 'Preview the opening' : 'Switch on the tree';
      if (!locked) return clearInterval(clock);
      const s = Math.floor(left / 1000), pad = v => String(v).padStart(2, '0'), d = Math.floor(s / 86400);
      $('gClock').textContent = `${d ? `${d} day${d > 1 ? 's' : ''} ` : ''}${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
    };
    if (g.until) clock = setInterval(tick, 1000);
    tick();
  }
  $('gOpen').onclick = () => {
    clearInterval(clock);
    if (calm.matches || !scene) lit = 1; else startFlight('circle', 8.2);
    litAt = performance.now();
    $('sealed').hidden = true;
    $('opened').hidden = false;
    if (gift.song) Music.play(gift.song);
  };
  function leaveGift() {
    const back = previewing;
    clearInterval(clock);
    endShow();
    gift = null;
    previewing = false;
    litAt = null;
    Music.stop(); markSong();
    document.body.classList.remove('gift');
    $('gift').hidden = $('endPreview').hidden = true;
    window.history.replaceState(null, '', location.href.split('#')[0] + '#studio');
    show('studio');
    if (back) $('wrapBox').showModal();
  }
  $('gMake').onclick = $('endPreview').onclick = leaveGift;
  $('preview').onclick = () => { $('wrapBox').close(); showGift(collect(), true); };
  function readHash() {
    const g = decode(location.hash);
    if (g) {
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      showGift(g, false);
      return;
    }
    if (gift) { previewing = false; endShow(); gift = null; clearInterval(clock); Music.stop(); markSong(); document.body.classList.remove('gift'); $('gift').hidden = $('endPreview').hidden = true; }
    if (location.hash.startsWith('#gift')) {
      show('studio');
      status.textContent = 'That gift link is incomplete. Ask the sender to copy it again.';
      status.className = 'bad';
    } else show({ '#studio': 'studio', '#doors': 'doors' }[location.hash] || 'home');
  }

  // ---------- real lights ----------
  $('real').onclick = () => { $('sketch').textContent = Lang.toSketch(source); $('realBox').showModal(); };
  $('copySketch').onclick = async () => {
    if (!await copy($('sketch').textContent, $('copySketch'), 'Copied')) getSelection().selectAllChildren($('sketch'));
  };
  $('saveSketch').hidden = framed;
  $('saveSketch').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('sketch').textContent], { type: 'text/plain' }));
    a.download = 'fir_loop.ino';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('pointerdown', e => {
      const r = d.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (e.target === d && !inside) d.close();
    });
    // Enter in a text box shouldn't trigger the Close button.
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });
  }

  // ---------- views ----------
  function markNav() { document.querySelector('nav').classList.toggle('solid', view === 'home' && $('viewHome').scrollTop > 40); }
  const small = matchMedia('(max-width: 679px)');
  const VIEWS = { home: 'viewHome', studio: 'viewStudio', doors: 'viewDoors' };
  let view = '', placed = false;
  function show(name) {
    if (name === view) return;
    view = name;
    document.body.dataset.view = name;
    if (small.matches) placed = false;
    blend = 900;
    for (const [key, id] of Object.entries(VIEWS)) $(id).hidden = key !== name;
    for (const a of document.querySelectorAll('nav a')) {
      if (a.getAttribute('href') === '#' + name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    $('lesson').hidden = name !== 'doors' || !door;
    document.title = { home: 'Fir Loop', studio: 'Decorate · Fir Loop', doors: 'Advent doors · Fir Loop' }[name];
    if (name !== 'home') endShow();
    wantZoom = 1;
    markNav();
  }

  // ---------- home story: each part of the page sets the tree ----------
  const HERO = Lang.compile('(rnd < 0.34 ? rgb(1, 0.03, 0.12) : rnd < 0.56 ? rgb(0.05, 0.75, 0.3) : rgb(1, 0.6, 0.18)) * (0.45 + 0.55*pow(sin(t*1.3 + i*9)*0.5 + 0.5, 2))');
  const CHAPTERS = [
    { title: 'Start with a colour', code: 'rgb(1, 0.05, 0.15)', text: 'One short line tells all 600 lights what to do. This one just says red.' },
    { title: 'Paint it by height', code: 'hsl(y, 0.9, 0.5)', text: 'Swap a number for y, the height of each light, and a rainbow climbs the tree.' },
    { title: 'Set it moving', code: 'fract(a + y*3 - t*0.2) < 0.5 ? rgb(1, 0.02, 0.1) : rgb(1, 0.9, 0.85)', text: 'Add t for time and the pattern starts to turn. Every number becomes a slider you can drag.' },
    { title: 'Let it hear the music', code: 'y < 0.12 + beat*0.85 ? hsl(0.42 - y*0.45, 1, 0.5) : rgb(0.02, 0.02, 0.12)', text: 'Four carols are built in, and the lights can follow every beat and note.', action: ['Play Jingle Bells', b => { Music.playing ? Music.stop() : Music.play('jingle'); markSong(); b.textContent = Music.playing ? 'Stop the music' : 'Play Jingle Bells'; }] },
    { title: 'Then give it away', dark: true, text: 'Wrap your tree with a name and a message. They open the link, switch it on, and the sleigh comes round to light it.', action: ['Wrap a tree', () => { location.hash = 'studio'; $('wrap').click(); }] },
  ];
  for (const ch of CHAPTERS) {
    const art = document.createElement('article'), box = document.createElement('div'), h = document.createElement('h2'), p = document.createElement('p');
    art.className = 'chapter';
    h.textContent = ch.title; p.textContent = ch.text;
    box.append(h, p);
    if (ch.code) { const c = document.createElement('code'); c.textContent = ch.code; box.append(c); ch.run = Lang.compile(ch.code); }
    if (ch.action) { const b = document.createElement('button'); b.textContent = ch.action[0]; b.className = 'main'; b.onclick = () => ch.action[1](b); box.append(b); }
    art.append(box);
    $('chapters').append(art);
  }
  const chapterAt = () => Math.min(CHAPTERS.length, Math.round($('viewHome').scrollTop / ($('viewHome').clientHeight || 1)));

  const daysWord = n => `${n} day${n === 1 ? '' : 's'}`;
  function countdown() {
    const now = new Date(), xmas = new Date(now.getFullYear(), 11, 25);
    if (now.getMonth() === 11 && now.getDate() === 25) { $('countdown').textContent = 'It’s Christmas Day. Merry Christmas!'; return; }
    if (now > xmas) xmas.setFullYear(xmas.getFullYear() + 1);
    const s = Math.floor((xmas - now) / 1000), pad = v => String(v).padStart(2, '0');
    $('countdown').textContent = `${daysWord(Math.floor(s / 86400))} ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)} until Christmas`;
  }
  countdown();
  setInterval(countdown, 1000);

  // ---------- advent doors ----------
  let door = null, seen = [];
  try { seen = JSON.parse(store.get('firloop.doors')) || []; } catch { /* start fresh */ }
  if (!Array.isArray(seen)) seen = [];
  const lastDoor = () => { const now = new Date(); return now.getMonth() === 11 ? Math.min(24, now.getDate()) : 24; };
  const doors = DOORS.map(d => {
    const b = document.createElement('button'), s = swatch(d.code), n = document.createElement('b');
    n.textContent = d.day;
    b.className = 'door';
    b.append(s.c, document.createElement('i'), document.createElement('i'), n);
    b.onclick = () => openDoor(d.day);
    $('house').append(b);
    return { ...d, ...s, b };
  });
  function paintDoors() {
    const last = lastDoor(), december = new Date().getMonth() === 11;
    for (const d of doors) {
      const open = d.day <= last && seen.includes(d.day);
      d.b.className = 'door' + (open ? ' open' : '') + (d.day > last ? ' locked' : '') + (december && d.day === last && !open ? ' today' : '');
      d.b.setAttribute('aria-label', d.day > last ? `Door ${d.day}, opens on ${d.day} December` : open ? `Door ${d.day}, ${d.title}` : `Door ${d.day}, ready to open`);
      if (door === d) d.b.setAttribute('aria-current', 'true'); else d.b.removeAttribute('aria-current');
    }
    const left = doors.filter(d => d.day <= last && !seen.includes(d.day)).length;
    $('doorStatus').textContent = left ? `${left} ${left === 1 ? 'door' : 'doors'} ready to open` : last < 24 ? `All caught up. Door ${last + 1} opens on ${last + 1} December` : 'All 24 doors are open. Merry Christmas!';
    $('teaserText').textContent = `${december && new Date().getDate() <= 24 ? `Door ${last}` : 'Every door'} can be opened now. Behind each of the 24 is a new trick for the lights.`;
  }
  function openDoor(day) {
    const d = doors[day - 1];
    if (day > lastDoor()) {
      d.b.classList.remove('shake');
      void d.b.offsetWidth; // restart the shake
      d.b.classList.add('shake');
      $('doorStatus').textContent = `Door ${day} opens on ${day} December`;
      return;
    }
    door = d;
    blend = 900;
    if (!seen.includes(day)) { seen.push(day); store.set('firloop.doors', JSON.stringify(seen)); }
    paintDoors();
    $('lessonTitle').textContent = `${day}. ${d.title}`;
    $('lessonCode').textContent = d.code;
    $('lessonText').textContent = d.text;
    $('lessonPlay').hidden = !/beat|note|hit/.test(d.code);
    $('lesson').hidden = false;
    if (small.matches) $('viewDoors').scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  $('lessonUse').onclick = () => { load(door.code); location.hash = 'studio'; };
  const placeLesson = () => { if (small.matches) $('viewDoors').querySelector('header').append($('lesson')); else $('viewDoors').after($('lesson')); };
  small.addEventListener('change', placeLesson);
  placeLesson();
  paintDoors();
  setInterval(() => { if (!document.hidden && view === 'doors' && lastDoor() !== shownDay) { shownDay = lastDoor(); paintDoors(); } }, 30000);
  let shownDay = lastDoor();
  const teasers = [1, 2, 4, 6, 8, 9, 12, 14, 16, 17, 19, 22].map(day => { const s = swatch(DOORS[day - 1].code); $('teaser').append(s.c); return s; });

  // ---------- tree ----------
  const canvas = $('tree');
  let scene = null;
  try { scene = Scene.create(canvas); } catch (e) { console.error(e); }
  if (!scene) { canvas.hidden = true; $('nogl').hidden = false; }

  let grab = null, spin = 0, idle = 0, wantZoom = 1;
  if (scene) {
    const { cam } = scene;
    const tilt = d => { cam.pitch = Math.min(0.75, Math.max(0, cam.pitch + d)); };
    canvas.onpointerdown = e => { grab = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => {
      if (!grab) return;
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
      cam.yaw -= dx * 0.007; spin = -dx * 0.007;
      tilt(dy * 0.004);
      grab = { x: e.clientX, y: e.clientY };
      idle = 0;
    };
    canvas.onpointerup = canvas.onpointercancel = () => { grab = null; };
    canvas.addEventListener('wheel', e => { e.preventDefault(); wantZoom = Math.min(1.25, Math.max(0.5, wantZoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
    canvas.onkeydown = e => {
      const move = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
      if (!move) return;
      e.preventDefault();
      cam.yaw += move[0];
      tilt(move[1]);
      idle = 0;
    };
  }

  // ---------- the sleigh ----------
  // `lit` is how much of the tree is switched on; a flight raises it as the sleigh climbs.
  let flight = null, lit = 1, burstAt = -1e9, nextPass = 0;
  function startFlight(name, seconds) {
    flight = { name, seconds, start: performance.now(), path: Scene.FLIGHTS[name] };
    if (name !== 'pass') lit = 0;
  }
  function arrive() {
    $('viewHome').scrollTop = 0;
    document.body.classList.add('arriving');
    $('skip').hidden = false;
    startFlight('arrive', 10.5);
  }
  function reveal() {
    document.body.classList.remove('arriving');
    $('skip').hidden = true;
  }
  function endShow() {
    flight = null;
    lit = 1;
    reveal();
    if (scene) scene.fly(null);
  }
  function flySleigh(now) {
    if (!flight) { scene.fly(null); return; }
    const { path, name, start, seconds } = flight;
    const d = (now - start) / 1000 * path.length / seconds;
    scene.fly(name, d);
    if (name !== 'pass' && lit < 1) {
      lit = Math.max(lit, path.find(d - 1.65).lit);
      if (lit > 0.985) { lit = 1; burstAt = now; reveal(); }
    }
    if (d > path.length + 11) { flight = null; nextPass = now + 20000; }
  }
  $('skip').onclick = endShow;
  $('viewHome').addEventListener('scroll', () => { markNav(); if ($('viewHome').scrollTop > 60 && document.body.classList.contains('arriving')) endShow(); });
  $('replay').onclick = () => {
    Music.play('jingle'); markSong();
    if (scene && !calm.matches) arrive();
  };

  /** Where the tree should stand, given what else is on screen. */
  function frameFor() {
    const W = innerWidth;
    if (gift) return litAt ? { w: 1, h: 0.82, x: 0, y: 0.13 } : { w: 1, h: 1, x: 0, y: 0 };
    if (view === 'home') return small.matches ? { w: 1.05, h: 0.6, x: 0, y: 0.3 } : { w: 0.62, h: 0.97, x: 0.36, y: -0.02 };
    if (small.matches) return { w: 1, h: 0.84, x: 0, y: -0.09 }; // the canvas itself stops at the panel
    const p = $(VIEWS[view]).offsetWidth / W, under = view === 'doors' && door ? 0.16 : 0;
    return { w: 1 - p, h: 0.92 - under, x: -p, y: -0.04 + under };
  }

  let shown = HERO, fading = null, fadeStart = 0, fadeFor = 1;
  function pickProgram(now) {
    const ch = view === 'home' && !gift ? CHAPTERS[chapterAt() - 1] : null;
    const want = gift ? gift.program : view === 'studio' ? program : view === 'doors' ? (door ? door.run : HERO) : (ch && ch.run) || HERO;
    if (want !== shown) {
      if (view === 'home' && !blend) blend = 700;
      fading = blend ? shown : null;
      fadeStart = now; fadeFor = blend; blend = 0;
      shown = want;
    }
    if (!fading) return shown;
    const k = (now - fadeStart) / fadeFor;
    if (k >= 1) { fading = null; return shown; }
    const from = fading, to = shown;
    return e => { const p = from(e), q = to(e); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; };
  }

  const start = performance.now();
  let before = start, turn = 0, power = 1;
  function step(now) {
    const dt = Math.min(0.1, Math.max(0, now - before) / 1000), t = (now - start) / 1000;
    before = now;
    const pulse = Music.read(dt, t);
    if (scene) {
      const { cam } = scene, near = placed ? 1 - Math.exp(-3.2 * dt) : 1, at = frameFor(), chapter = view === 'home' && !gift ? chapterAt() : 0;
      placed = true;
      for (const k of ['w', 'h', 'x', 'y']) cam[k] += (at[k] - cam[k]) * near;
      idle += dt;
      const arriving = flight && flight.name !== 'pass' && lit < 1;
      if (view === 'home' || (gift && flight)) {
        const aim = Scene.HOME_YAW + (arriving ? 0 : chapter * 0.5 + (calm.matches ? 0 : 0.07 * Math.sin(t * 0.2)));
        cam.yaw += Math.atan2(Math.sin(aim - cam.yaw), Math.cos(aim - cam.yaw)) * near;
        cam.pitch += (0.03 - cam.pitch) * near;
        wantZoom = arriving ? 1.16 : [1, 0.82, 0.95, 0.74, 0.95, 1.05][chapter] || 1;
      } else if (!grab) {
        cam.yaw += spin;
        spin *= Math.exp(-4 * dt);
        if (!calm.matches && idle > 1.5) cam.yaw += dt * 0.07;
      }
      cam.zoom += (wantZoom - cam.zoom) * (1 - Math.exp(-2 * dt));
      if (view === 'home' && !gift && !flight && !calm.matches && now > nextPass && chapter === 0) startFlight('pass', 13);
      flySleigh(now);
      const dark = chapter && CHAPTERS[chapter - 1].dark;
      power += ((dark ? 0 : 1) - power) * (1 - Math.exp(-2.5 * dt));
      const on = gift ? (litAt ? lit : 0) : Math.min(lit, power > 0.97 ? 1 : power);
      const glow = (on >= 1 ? 1 : 0) * (0.75 + 0.25 * pulse.beat) || Math.max(0, on - 0.85) * 4;
      scene.setBurst((now - burstAt) / 1000);
      scene.shade(pickProgram(now), t, pulse, on);
      scene.draw(t, glow, calm.matches ? 0 : t);
    }
    if (gift) return; // small previews take turns, so the tree stays smooth
    const list = view === 'studio' ? swatches : view === 'doors' ? doors.filter(d => seen.includes(d.day) && d.day <= lastDoor()) : $('viewHome').scrollTop > $('viewHome').clientHeight * 4.5 ? teasers : [];
    if (list.length) drawSwatch(list[turn++ % list.length], calm.matches ? 2 : t, pulse);
  }
  const loop = now => { step(now); if (!self.__hold) requestAnimationFrame(loop); };

  const saved = store.get('firloop.code');
  codeBox.value = saved || PRESETS[0][1];
  if (!run()) { codeBox.value = PRESETS[0][1]; run(); }
  drawKnobs();
  addEventListener('hashchange', readHash);
  readHash();
  nextPass = start + 20000;
  if (view === 'home' && !gift && scene && !calm.matches) arrive();
  requestAnimationFrame(loop);
  self.FirLoop = { step, scene, decode, encode, PRESETS };
})();
