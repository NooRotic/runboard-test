// THROWAWAY test page. Made-up dogs, made-up runs, made-up times.
// No real animals, people or building. Shared by the page (app.js) and the service worker (sw.js).
(function (G) {
  'use strict';

  const NAMES = ['Biscuit', 'Maple', 'Ranger', 'Pickle', 'Juno', 'Waffles', 'Scout', 'Olive', 'Tank', 'Pepper',
    'Moose', 'Ziggy', 'Nacho', 'Hazel', 'Bruno', 'Poppy', 'Gizmo', 'Otis', 'Pebbles', 'Rocket', 'Honey', 'Dexter',
    'Fern', 'Cooper', 'Mabel', 'Koda', 'Lou', 'Daisy', 'Bo', 'Pretzel', 'Clover', 'Sprout', 'Noodle', 'Ruby',
    'Chief', 'Toffee', 'Willow', 'Bandit', 'Mochi', 'Peanut', 'Sage', 'Turbo', 'Button', 'Rosie', 'Diesel',
    'Nugget', 'Ivy', 'Murphy', 'Tater', 'Penny', 'Ollie', 'Blue', 'Ginger', 'Rex', 'Lulu', 'Banjo', 'Cricket',
    'Kiwi', 'Fudge', 'Sunny', 'Bean', 'Atlas', 'Dolly', 'Ripley', 'Taco', 'Echo', 'Marble', 'Comet', 'Tilly', 'Bear'];
  const LETTERS = 'ABCDEFGHJKLMNPRSTVW';
  const SIDES = [{ id: 'K', runs: 12 }, { id: 'M', runs: 12 }, { id: 'P', runs: 8 }];
  const YARDS = ['Yard 1', 'Yard 2', 'Yard 3', 'Yard 4'];

  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  // 200 made-up dogs, the same on every load and in the service worker.
  const DOGS = [];
  (function () {
    const r = rng(12), seen = new Set();
    const add = (name, initial) => {
      if (seen.has(name + initial)) return;
      seen.add(name + initial);
      DOGS.push({ id: DOGS.length + 1, name, initial });
    };
    add('Biscuit', 'T');
    add('Biscuit', 'B');
    while (DOGS.length < 200) add(pick(r, NAMES), pick(r, LETTERS));
  })();

  const label = (d) => `${d.name} ${d.initial}`;
  const isIn = (s) => !!(s && s.here && !s.home);
  const allRuns = () => SIDES.flatMap((s) => Array.from({ length: s.runs }, (_, i) => `${s.id} ${i + 1}`));
  const localDay = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const blank = (yard = '') =>
    ({ here: false, home: false, run: '', yard, kind: 'daycare', lunch: false, half: false, note: '', pulled: '' });

  // Today: dogs 1 to 26 are in, 27 to 32 are expected. The other 168 exist only on Faces.
  // Made-up enemy pairs: 2 and 10 share a yard (red), 5 and 27 (27 not in yet), 12 and 150 (150 not booked).
  function freshState(day) {
    const r = rng(7);
    const runs = allRuns();
    for (let i = runs.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [runs[i], runs[j]] = [runs[j], runs[i]];
    }
    const dogs = {};
    for (let id = 1; id <= 32; id++) {
      const s = blank(pick(r, YARDS));
      s.here = id <= 26;
      s.run = s.here ? runs[id - 1] : '';
      s.kind = [4, 9, 15].includes(id) ? 'boarder' : 'daycare';
      if (id === 15) s.yard = ''; // a boarder not in group play
      s.lunch = [3, 11, 20].includes(id);
      s.half = [7, 18].includes(id);
      if (id === 6) s.note = 'in grooming today';
      dogs[id] = s;
    }
    dogs[10].yard = dogs[2].yard;
    if (dogs[5].yard === dogs[27].yard) dogs[27].yard = YARDS[(YARDS.indexOf(dogs[5].yard) + 1) % YARDS.length];
    return { v: 2, day, dogs, extra: [], enemies: [[2, 10, 'sheet'], [5, 27, 'lead'], [12, 150, 'sheet']] };
  }
  const dogsOf = (st) => DOGS.concat((st && st.extra) || []);

  // Where a dog should be now. Times are MADE UP for this test: yards 9 to 5, lunch 12 to 1.
  // It always says "should be". The app can't see the dog.
  function guess(s, d) {
    const m = d.getHours() * 60 + d.getMinutes();
    const run = s.run ? `its run, ${s.run}` : 'its run';
    if (!s.yard) return { text: run, why: 'not in group play', short: 'run' };
    if (m < 540) return { text: run, why: 'yards open at 9:00', short: 'run' };
    if (s.lunch && m >= 720 && m < 780) return { text: run + ', lunch', why: 'lunch dog, 12:00 to 1:00', short: 'lunch' };
    if (s.half && m >= 780) return { text: run, why: 'half day, in from 1:00', short: 'run' };
    if (m >= 1020) return { text: run, why: 'yards close at 5:00', short: 'run' };
    return { text: s.yard, why: 'yards 9:00 to 5:00', short: s.yard.replace('Yard ', 'Yd '), inYard: true };
  }
  function whereNow(s, d = new Date()) {
    if (!s) return { short: '', text: 'Not booked today', why: '' };
    if (s.home) return { short: 'home', text: 'Gone home', why: 'you tapped Home' };
    if (!s.here) return { short: 'expected', text: 'Not taken in yet', why: 'expected today' };
    if (s.pulled) return { short: 'pulled', text: 'Pulled: ' + s.pulled, why: 'you tapped Pulled' };
    const g = guess(s, d);
    return { short: s.note ? 'note' : g.short, text: 'Should be: ' + g.text, why: 'made-up times: ' + g.why, inYard: !!g.inYard };
  }

  // Enemies: only the pairs the owner entered. Never "no enemies".
  const pairs = (st) => ((st && st.enemies) || []).filter((p) => p[0] !== p[1]);
  const enemiesOf = (st, id) => pairs(st).flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
  const enemiesIn = (st, id) => enemiesOf(st, id).filter((x) => isIn(st.dogs[x]));
  function enemyStatus(st, d = new Date()) {
    const inBoth = [], sameYard = [];
    for (const [a, b] of pairs(st)) {
      const sa = st.dogs[a], sb = st.dogs[b];
      if (!isIn(sa) || !isIn(sb)) continue;
      inBoth.push([a, b]);
      // Counted even if a note says one is elsewhere: a false alarm beats a missed one.
      if (sa.yard && sa.yard === sb.yard)
        sameYard.push({ a, b, yard: sa.yard, now: whereNow(sa, d).inYard && whereNow(sb, d).inYard });
    }
    return { inBoth, sameYard };
  }

  // The glossary. Made-up definitions for the test; the owner writes the real ones.
  const TYPES = [
    { id: 'daycare', name: 'Daycare', means: 'In for the day for group play, home the same day', test: (s) => isIn(s) && s.kind === 'daycare' },
    { id: 'boarder', name: 'Boarder', means: 'Stays overnight in a run', test: (s) => isIn(s) && s.kind === 'boarder' },
    { id: 'bgp', name: 'Boarder in group play', means: 'A boarder booked into the yards', test: (s) => isIn(s) && s.kind === 'boarder' && !!s.yard },
    { id: 'lunch', name: 'Lunch dog', means: 'In its run for lunch (made-up: 12 to 1)', test: (s) => isIn(s) && s.lunch },
    { id: 'half', name: 'Half day', means: 'In its run from 1:00 (made-up)', test: (s) => isIn(s) && s.half },
    { id: 'note', name: 'Has a note today', means: 'Your note shows first', test: (s) => isIn(s) && !!s.note },
    { id: 'enemy', name: 'Has an enemy in', means: 'Its enemy is in the building too', test: (s, id, st) => isIn(s) && enemiesIn(st, id).length > 0 },
    { id: 'expected', name: 'Expected', means: 'Booked, not taken in yet', test: (s) => !!s && !s.here },
    { id: 'home', name: 'Gone home', means: 'You tapped Home', test: (s) => !!s && s.home },
  ];

  // Spoken letters, as voice typing may write them.
  const SAID = {
    a: ['a', 'ay', 'eh'], b: ['b', 'bee', 'be'], c: ['c', 'see', 'sea', 'cee'], d: ['d', 'dee'], e: ['e', 'ee'],
    f: ['f', 'eff', 'ef'], g: ['g', 'gee', 'jee'], h: ['h', 'aitch', 'age'], i: ['i', 'eye'], j: ['j', 'jay'],
    k: ['k', 'kay', 'okay'], l: ['l', 'el', 'ell'], m: ['m', 'em'], n: ['n', 'en'], o: ['o', 'oh'],
    p: ['p', 'pee', 'pea'], q: ['q', 'queue', 'cue'], r: ['r', 'ar', 'are'], s: ['s', 'es', 'ess'],
    t: ['t', 'tee', 'tea'], u: ['u', 'you'], v: ['v', 'vee'], w: ['w', 'double'], x: ['x', 'ex'],
    y: ['y', 'why'], z: ['z', 'zee', 'zed'],
  };
  const STOP = new Set(['where', 'wheres', 'is', 'the', 'run', 'runs', 'at', 'what', 'whats', 'find', 'dog', 'his',
    'her', 'its', 'in', 'for', 'please', 'show', 'me', 'which', 'to', 'go', 'does', 'did', 'should', 'be', 'now']);
  const letterOf = (w) => Object.keys(SAID).find((k) => SAID[k].includes(w)) || null;
  function lev(a, b) {
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++)
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[a.length][b.length];
  }
  // Allows small mishearings: 1 letter off for short names, 2 for names of 6 letters or more.
  // The answer always repeats the name, so a wrong match shows.
  const close = (name, w) => name === w || (name.length >= 4 && w.length >= 3 && lev(name, w) <= (name.length >= 6 ? 2 : 1));

  function matchDog(said, list) {
    const words = said.toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z ]/g, ' ')
      .split(/\s+/).filter(Boolean).filter((w) => !STOP.has(w));
    for (let i = 0; i < words.length; i++) {
      const hits = list.filter((d) => close(d.name.toLowerCase(), words[i]));
      if (!hits.length) continue;
      const L = words[i + 1] ? letterOf(words[i + 1]) : null;
      const withLetter = L ? hits.filter((d) => d.initial.toLowerCase() === L) : [];
      return withLetter.length ? withLetter : hits;
    }
    return [];
  }

  // What the watch shows for one dog.
  function cardFor(dog, st, d = new Date()) {
    const s = st.dogs[dog.id], w = whereNow(s, d);
    if (!isIn(s)) return { title: `${label(dog)}: ${w.text.toLowerCase()}`, body: '' };
    const list = dogsOf(st);
    const nm = (id) => label(list.find((x) => x.id === id));
    const foes = enemiesIn(st, dog.id);
    const same = foes.filter((x) => s.yard && st.dogs[x].yard === s.yard);
    const parts = [s.note ? 'Note: ' + s.note : w.text];
    if (same.length) parts.push(`ENEMY IN ${s.yard.toUpperCase()}: ${same.map(nm).join(', ')}`);
    else if (foes.length) parts.push('Enemy in: ' + foes.map(nm).join(', '));
    return { title: `${s.run || 'No run'} - ${label(dog)}`, body: parts.join('. ') };
  }

  function answerFor(said, st, d = new Date()) {
    const heard = (said || '').trim();
    if (!heard) return { title: "Didn't catch a name", body: 'Tap Ask, then say the name and letter, like Biscuit T' };
    let hits = matchDog(heard, dogsOf(st));
    if (hits.length > 1) {
      const inNow = hits.filter((x) => isIn(st.dogs[x.id]));
      if (inNow.length === 1) hits = inNow;
    }
    if (!hits.length) return { title: `No dog called "${heard}"`, body: 'Say the name and letter, like Biscuit T' };
    if (hits.length > 1)
      return { title: hits.slice(0, 3).map(label).join(' or ') + '?', body: `Heard "${heard}". Ask again with the letter` };
    const c = cardFor(hits[0], st, d);
    return { title: c.title, body: (c.body ? c.body + '. ' : '') + `Heard "${heard}"` };
  }

  const colorOf = (d) => `hsl(${(d.id * 47) % 360} 42% 46%)`;

  // Small IndexedDB helpers, used by the page and the service worker.
  let dbp = null;
  function db() {
    return dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open('rbtest', 1);
      r.onupgradeneeded = () => {
        const x = r.result;
        x.createObjectStore('log', { autoIncrement: true });
        x.createObjectStore('kv');
        x.createObjectStore('photos');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
  }
  async function tx(store, mode, fn) {
    const x = await db();
    return new Promise((res, rej) => {
      const t = x.transaction(store, mode);
      const q = fn(t.objectStore(store));
      t.oncomplete = () => res(q ? q.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
  const put = (store, key, val) => tx(store, 'readwrite', (s) => s.put(val, key));
  const add = (val) => tx('log', 'readwrite', (s) => s.add(val));
  const all = (store) => tx(store, 'readonly', (s) => s.getAll());
  const clear = () => Promise.all(['log', 'kv', 'photos'].map((n) => tx(n, 'readwrite', (s) => s.clear())));

  G.RB = { DOGS, SIDES, YARDS, TYPES, label, isIn, allRuns, localDay, blank, freshState, dogsOf, whereNow,
    enemiesOf, enemiesIn, enemyStatus, matchDog, cardFor, answerFor, colorOf, get, put, add, all, clear };
})(self);
