'use strict';
/* THROWAWAY test page. Made-up dogs, runs and times. Nothing is sent anywhere. */

let st;                  // today's state, saved on every change
let view = 'today';
let query = '';
let allFaces = false;
let quiz = false;
let lastPhoto = null;    // { url, kb, ms }
const thumbs = new Map(); // dog id -> object URL of its face photo

const label = RB.label;
const isIn = RB.isIn;
const S = (d) => st.dogs[d.id];
const byName = (a, b) => label(a).localeCompare(label(b));
const today = () => RB.dogsOf(st).filter((d) => st.dogs[d.id]);
const findDog = (id) => RB.dogsOf(st).find((d) => d.id === id);
const names = (ids) => ids.map((id) => label(findDog(id))).join(' + ');
const stamp = () => new Date().toISOString();
const clock = (d = new Date()) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(3)) {
    if (kid == null || kid === false || kid === '') continue;
    el.append(kid.nodeType ? kid : String(kid));
  }
  return el;
}

function toast(msg, cls) {
  const t = h('div', { class: 'toast ' + (cls || '') }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), cls === 'red' ? 5000 : 2600);
}

// Every change is saved the moment it happens, plus one new line in the log.
async function save(kind, fields) {
  await RB.put('kv', 'state', st);
  await RB.add({ t: stamp(), kind, ...(fields || {}) });
}

function face(d, big) {
  const el = h('span', { class: big ? 'face big' : 'face' });
  const url = thumbs.get(d.id);
  if (url) el.append(h('img', { src: url, alt: '' }));
  else {
    el.style.background = RB.colorOf(d);
    el.textContent = d.name[0] + d.initial;
  }
  return el;
}

function tags(s) {
  const t = [];
  if (s.kind === 'boarder') t.push(s.yard ? 'boarder, group play' : 'boarder');
  if (s.lunch) t.push('lunch');
  if (s.half) t.push('half day');
  return t.join(' · ');
}

/* ---------- picking from a list ---------- */

function choose(title, items, searchable) {
  return new Promise((resolve) => {
    let done = false;
    const list = h('div', { class: 'choices' });
    const finish = (v) => {
      if (done) return;
      done = true;
      sheet.remove();
      resolve(v);
    };
    const fill = (q) => {
      const n = (q || '').toLowerCase();
      list.replaceChildren(...items.filter((it) => !n || it.label.toLowerCase().includes(n)).map((it) =>
        h('button', { class: 'choice' + (it.warn ? ' warn' : ''), onclick: () => finish(it.value) },
          h('span', {}, it.label), it.sub ? h('small', {}, it.sub) : null)));
    };
    const sheet = h('div', { class: 'sheet' },
      h('div', { class: 'top' }, h('button', { class: 'back', onclick: () => finish(null) }, 'Cancel'), h('b', {}, title)),
      searchable ? h('input', { type: 'search', placeholder: 'Type to narrow', oninput: (e) => fill(e.target.value) }) : null,
      list);
    fill('');
    document.body.append(sheet);
  });
}

/* ---------- Today ---------- */

function banners() {
  const es = RB.enemyStatus(st);
  const red = new Set(es.sameYard.map((c) => c.a + '-' + c.b));
  return h('div', { class: 'banners' },
    es.sameYard.map((c) => h('button', { class: 'banner red', onclick: () => openDog(c.a) },
      `ENEMIES, ${c.yard.toUpperCase()}: ${names([c.a, c.b])}`,
      h('small', {}, c.now ? 'Both should be out there now' : 'Both set for the same yard today'))),
    es.inBoth.filter(([a, b]) => !red.has(a + '-' + b)).map(([a, b]) => h('button', { class: 'banner amber', onclick: () => openDog(a) },
      `Enemies both in: ${names([a, b])}`,
      h('small', {}, `${st.dogs[a].yard || 'no yard'} and ${st.dogs[b].yard || 'no yard'}`))));
}

function viewToday() {
  const all = today();
  return h('div', { class: 'today' },
    banners(),
    h('div', { class: 'bar' },
      h('input', { type: 'search', placeholder: 'Type a name or run', value: query, oninput: (e) => { query = e.target.value; fillList(); } }),
      h('button', { class: 'primary', onclick: intake }, '+ Intake')),
    h('div', { class: 'count' }, `${all.filter((d) => isIn(S(d))).length} here · ${all.filter((d) => !S(d).here).length} expected · ${clock()}`),
    h('div', { id: 'list' }));
}

function fillList() {
  const list = document.getElementById('list');
  if (!list) return;
  const q = query.trim().toLowerCase().replace(/\s+/g, '');
  const hit = (d) => !q || label(d).toLowerCase().replace(/\s+/g, '').includes(q) ||
    (S(d).run || '').toLowerCase().replace(/\s+/g, '') === q;
  const es = RB.enemyStatus(st);
  const clash = new Set(es.sameYard.flatMap((c) => [c.a, c.b]));
  const foe = new Set(es.inBoth.flat());
  const now = new Date();
  const row = (d) => {
    const s = S(d), w = RB.whereNow(s, now);
    const cls = 'row' + (s.note ? ' noted' : '') + (clash.has(d.id) ? ' clash' : foe.has(d.id) ? ' foe' : '') + (isIn(s) ? '' : ' grey');
    return h('button', { class: cls, onclick: (e) => openDog(d.id, e.timeStamp) },
      face(d),
      h('span', { class: 'nm' }, label(d), h('small', {}, tags(s))),
      h('span', { class: 'rn' }, s.run || '-'),
      h('span', { class: 'wh' }, clash.has(d.id) ? 'ENEMY' : w.short));
  };
  const all = today().filter(hit).sort(byName);
  const inNow = all.filter((d) => isIn(S(d)));
  const exp = all.filter((d) => !S(d).here);
  const gone = all.filter((d) => S(d).home);
  list.replaceChildren(...[
    ...inNow.map(row),
    exp.length && h('div', { class: 'sect' }, 'Expected, not in yet'),
    ...exp.map(row),
    gone.length && h('div', { class: 'sect' }, 'Gone home'),
    ...gone.map(row),
    !all.length && h('div', { class: 'empty' }, 'No dog matches. All 200 are on Faces.'),
  ].filter(Boolean));
}

/* ---------- Runs ---------- */

const freeRuns = () => RB.allRuns().filter((r) => !today().some((d) => isIn(S(d)) && S(d).run === r));

function viewRuns() {
  const occ = new Map();
  for (const d of today()) if (isIn(S(d)) && S(d).run) occ.set(S(d).run, d);
  const clash = new Set(RB.enemyStatus(st).sameYard.flatMap((c) => [c.a, c.b]));
  return h('div', {},
    h('p', { class: 'hint' }, 'Made-up runs. Tap an empty run, photograph its card, then pick the dog. (The test can\'t read cards yet.)'),
    h('div', { class: 'runs' }, RB.SIDES.map((side) => h('div', { class: 'side' },
      h('div', { class: 'side-h' }, side.id),
      Array.from({ length: side.runs }, (_, i) => {
        const run = `${side.id} ${i + 1}`, d = occ.get(run);
        return h('button', {
          class: 'run' + (d ? '' : ' empty') + (d && clash.has(d.id) ? ' clash' : ''),
          onclick: (e) => (d ? openDog(d.id, e.timeStamp) : fillRun(run)),
        }, h('span', { class: 'rnum' }, i + 1), h('span', { class: 'rdog' }, d ? label(d) : '.'));
      })))));
}

async function fillRun(run) {
  const how = await choose(`Run ${run}`, [
    { label: 'Photo of the run card, then pick the dog', value: 'photo' },
    { label: 'Just pick the dog', value: 'pick' }]);
  if (!how) return;
  let photo = false;
  if (how === 'photo') {
    const blob = await camera('Run card for ' + run);
    if (!blob) return;
    await savePhoto(`card-${run}-${Date.now()}`, blob);
    photo = true;
  }
  const cands = today().filter((d) => !S(d).home && (!S(d).here || !S(d).run)).sort(byName);
  const d = await choose(`Who is in ${run}?`, cands.map((x) => ({ label: label(x), sub: S(x).here ? 'here, no run' : 'expected', value: x })), true);
  if (!d) return;
  await placeDog(d, 'placed', run, photo);
}

/* ---------- placing dogs ---------- */

async function pickYard(d, current) {
  const items = RB.YARDS.map((y) => {
    const foes = RB.enemiesOf(st, d.id).filter((id) => isIn(st.dogs[id]) && st.dogs[id].yard === y);
    return { label: y, value: y, foes, warn: foes.length > 0,
      sub: foes.length ? 'ENEMY HERE: ' + names(foes) : y === current ? 'last time' : '' };
  });
  items.push({ label: 'Not in group play', value: '-' });
  const y = await choose(`Yard for ${label(d)}`, items);
  if (!y) return null;
  const it = items.find((i) => i.value === y);
  if (it.warn && !confirm(`${names(it.foes)} is in ${y} and is an enemy of ${label(d)}.\n\nPut ${label(d)} in ${y} anyway?`)) return null;
  return y;
}

async function placeDog(d, kind, run, photo) {
  const before = st.dogs[d.id];
  const s = { ...(before || RB.blank('')) };
  if (!run) {
    run = await choose(`Run for ${label(d)}`, [...freeRuns().map((r) => ({ label: r, value: r })), { label: 'No run', value: '-' }]);
    if (!run) return false;
  }
  if (!s.here || kind === 'move-yard') {
    const yard = await pickYard(d, s.yard);
    if (!yard) return false;
    s.yard = yard === '-' ? '' : yard;
  }
  const wasIn = !!(before && before.here);
  s.here = true;
  s.home = false;
  s.run = run === '-' ? '' : run;
  st.dogs[d.id] = s;
  await save(wasIn ? kind : 'intake', { dog: label(d), run: s.run, yard: s.yard, photo: !!photo });
  const c = RB.enemyStatus(st).sameYard.find((x) => x.a === d.id || x.b === d.id);
  if (c) {
    const msg = `ENEMIES, ${c.yard.toUpperCase()}: ${names([c.a, c.b])}`;
    toast(msg, 'red');
    if ('Notification' in window && Notification.permission === 'granted') notify(msg, `Both are set for ${c.yard}.`, 0, true);
  } else toast(`${label(d)}: ${s.run || 'no run'}, ${s.yard || 'not in group play'}`);
  render();
  return true;
}

async function intake() {
  const items = today().filter((d) => !S(d).here).sort(byName).map((d) => ({ label: label(d), sub: 'expected', value: d }));
  items.push({ label: '+ A dog not on the list', value: 'new' });
  let d = await choose('Intake: who came in?', items, true);
  if (!d) return;
  if (d === 'new') d = newDog();
  if (d) await placeDog(d, 'intake');
}

function newDog() {
  const raw = (prompt('New dog: name, a space, then the first letter of the last name.\nLike: Biscuit T') || '').trim();
  const m = raw.match(/^([A-Za-z][A-Za-z' -]*?)\s+([A-Za-z])\.?$/);
  if (!m) {
    if (raw) toast('Type the name, a space, and one letter');
    return null;
  }
  const name = m[1].charAt(0).toUpperCase() + m[1].slice(1);
  const d = { id: 1000 + st.extra.length + 1, name, initial: m[2].toUpperCase() };
  st.extra.push(d);
  return d;
}

async function move(d) {
  const what = await choose(`Move ${label(d)}`, [{ label: 'To another run', value: 'run' }, { label: 'To another yard', value: 'yard' }]);
  if (what === 'run') return placeDog(d, 'move-run');
  if (what === 'yard') return placeDog(d, 'move-yard', S(d).run || '-');
  return false;
}

async function manageEnemies(d) {
  const mine = RB.enemiesOf(st, d.id);
  const items = mine.map((id) => ({ label: 'Remove ' + label(findDog(id)), sub: 'enemy now', value: { rm: id } }));
  items.push({ label: '+ Add an enemy', value: { add: true } });
  const c = await choose(`Enemies of ${label(d)}`, items);
  if (!c) return false;
  if (c.rm) {
    if (!confirm(`Remove ${label(findDog(c.rm))} as an enemy of ${label(d)}?`)) return false;
    st.enemies = st.enemies.filter(([a, b]) => !((a === d.id && b === c.rm) || (a === c.rm && b === d.id)));
    await save('enemy-removed', { dog: label(d), other: label(findDog(c.rm)) });
    return true;
  }
  const pool = RB.dogsOf(st).filter((x) => x.id !== d.id && !mine.includes(x.id)).sort(byName);
  const o = await choose(`Enemy of ${label(d)}`, pool.map((x) => ({ label: label(x), sub: isIn(st.dogs[x.id]) ? 'in today' : '', value: x })), true);
  if (!o) return false;
  const src = await choose('Where did you learn it?', [
    { label: 'On a sheet', value: 'sheet' }, { label: 'A lead told me', value: 'lead' }, { label: 'I saw it', value: 'seen' }]);
  if (!src) return false;
  st.enemies.push([d.id, o.id, src]);
  await save('enemy-added', { dog: label(d), other: label(o), from: src });
  return true;
}

/* ---------- one dog ---------- */

function openDog(id, t0) {
  const start = t0 || performance.now();
  const d = findDog(id), s = st.dogs[id], w = RB.whereNow(s);
  const ms = h('span', { class: 'ms' });
  const sheet = h('div', { class: 'sheet dog' });
  const close = () => sheet.remove();
  const body = [];
  if (!s) {
    body.push(h('p', { class: 'line' }, 'Not booked today.'),
      h('div', { class: 'btns' }, act('Take in', () => placeDog(d, 'intake'), close, 'primary')));
  } else {
    const foes = RB.enemiesOf(st, id).map((fid) => {
      const fs = st.dogs[fid];
      const same = isIn(fs) && isIn(s) && fs.yard && fs.yard === s.yard;
      return h('p', { class: 'foe-line' + (same ? ' red' : '') },
        `${same ? 'ENEMY, SAME YARD' : 'Enemy'}: ${label(findDog(fid))} · `,
        isIn(fs) ? `in, ${fs.run || 'no run'}, ${fs.yard || 'no yard'}` : 'not in');
    });
    body.push(
      h('p', { class: 'line' }, s.kind === 'boarder' ? 'Boarder' : 'Daycare', tags(s) ? ' · ' + tags(s) : '',
        s.here ? '' : ' · expected, not in yet', s.home ? ' · gone home' : ''),
      foes,
      h('p', { class: 'run-line' }, 'Run ', h('b', {}, s.run || '-'), s.yard ? ` · ${s.yard}` : ''),
      s.note ? h('p', { class: 'note' }, 'Note: ' + s.note) : null,
      h('p', { class: 'where' + (s.note ? ' grey' : '') }, w.text + (s.note && isIn(s) ? ' (see note)' : '')),
      w.why ? h('p', { class: 'why' }, w.why) : null,
      h('p', { class: 'door' }, 'Check the door. The card on the door always wins.'),
      h('div', { class: 'btns' }, actions(d, s, close)));
  }
  sheet.append(
    h('div', { class: 'top' }, h('button', { class: 'back', onclick: close }, '<'), ms),
    face(d, true), h('h2', {}, label(d).toUpperCase()), ...body.flat().filter(Boolean));
  document.body.append(sheet);
  requestAnimationFrame(() => setTimeout(() => { ms.textContent = `shown in ${Math.round(performance.now() - start)} ms`; }, 0));
}

// A button that runs fn, then closes the dog screen and redraws unless fn returns false.
function act(txt, fn, close, cls) {
  return h('button', { class: cls || '', onclick: async () => { if ((await fn()) !== false) { close(); render(); } } }, txt);
}

function actions(d, s, close) {
  const b = (txt, fn, cls) => act(txt, fn, close, cls);
  if (!s.here) return [b('Take in', () => placeDog(d, 'intake'), 'primary'), b('Enemies', () => manageEnemies(d))];
  if (s.home) return [b('Undo home', async () => { s.home = false; await save('undo-home', { dog: label(d) }); })];
  return [
    s.pulled
      ? b('Returned', async () => { s.pulled = ''; await save('returned', { dog: label(d) }); }, 'primary')
      : b('Pulled', async () => {
        const to = await choose(`Pulled ${label(d)} to`, [
          { label: `Its run (${s.run || 'none'})`, value: 'its run' }, { label: 'Quiet room', value: 'quiet room' }, { label: 'Other spot', value: 'other spot' }]);
        if (!to) return false;
        s.pulled = `${to}, ${clock()}`;
        await save('pulled', { dog: label(d), to });
      }),
    b('Move', () => move(d)),
    b('Note', async () => {
      const n = prompt(`Today note for ${label(d)}. No client names, no medicine. Empty clears it.`, s.note);
      if (n === null) return false;
      s.note = n.trim();
      await save('note', { dog: label(d), note: s.note });
    }),
    b('Enemies', () => manageEnemies(d)),
    b('Face photo', async () => {
      const blob = await camera('Face photo: ' + label(d));
      if (!blob) return false;
      await savePhoto('dog-' + d.id, blob);
      thumbs.set(d.id, lastPhoto.url);
      toast(`Saved in ${lastPhoto.ms} ms`);
    }),
    b('Send to watch', async () => { const c = RB.cardFor(d, st); await notify(c.title, c.body); return false; }),
    b('Home', async () => {
      if (!confirm(`${label(d)} went home?`)) return false;
      s.home = true;
      await save('home', { dog: label(d) });
    }, 'warn'),
  ];
}

/* ---------- Faces ---------- */

function viewFaces() {
  const list = (allFaces ? RB.dogsOf(st) : today().filter((d) => isIn(S(d)))).slice().sort(byName);
  const seg = (txt, on, fn) => h('button', { class: on ? 'on' : '', onclick: fn }, txt);
  return h('div', {},
    h('div', { class: 'seg' },
      seg('Here today', !allFaces, () => { allFaces = false; render(); }),
      seg(`All ${RB.dogsOf(st).length}`, allFaces, () => { allFaces = true; render(); }),
      seg('Hide names', quiz, () => { quiz = !quiz; render(); })),
    quiz ? h('p', { class: 'hint' }, 'Guess the name, then tap to check. Tap again to open the dog.') : null,
    h('div', { class: 'grid' + (quiz ? ' quiz' : '') }, list.map((d) => h('button', {
      class: 'cell',
      onclick: (e) => {
        const c = e.currentTarget;
        if (quiz && !c.classList.contains('shown')) { c.classList.add('shown'); return; }
        openDog(d.id, e.timeStamp);
      },
    }, face(d), h('span', { class: 'lbl' }, label(d))))));
}

/* ---------- Types (glossary) ---------- */

function viewTypes() {
  const all = today();
  const inNow = all.filter((d) => isIn(S(d)));
  const parts = [
    { n: inNow.filter((d) => S(d).kind === 'daycare').length, cls: 't-daycare', txt: 'daycare' },
    { n: inNow.filter((d) => S(d).kind === 'boarder').length, cls: 't-boarder', txt: 'boarders' },
    { n: all.filter((d) => !S(d).here).length, cls: 't-expected', txt: 'expected' },
  ];
  const total = parts.reduce((a, p) => a + p.n, 0) || 1;
  const bar = h('div', { class: 'compo' }, parts.map((p) => {
    const seg = h('span', { class: p.cls });
    seg.style.width = (100 * p.n) / total + '%';
    return seg;
  }));
  return h('div', {},
    h('h3', {}, 'Today'),
    bar,
    h('p', { class: 'legend' }, parts.map((p) => h('span', {}, h('i', { class: 'chip ' + p.cls }), `${p.n} ${p.txt}`))),
    h('h3', {}, 'Types of dog'),
    RB.TYPES.map((t) => {
      const dogs = all.filter((d) => t.test(S(d), d.id, st));
      return h('button', { class: 'type', onclick: () => listDogs(t.name, dogs) },
        h('i', { class: 'chip t-' + t.id }), h('span', { class: 'tn' }, h('b', {}, t.name), h('small', {}, t.means)),
        h('span', { class: 'tc' }, String(dogs.length)));
    }),
    h('p', { class: 'hint' }, 'Made-up definitions for this test. In the real app you write and correct them, and stats are split by these types, so your theories can be checked. Red and yellow cards and PPS come in the real app.'));
}

async function listDogs(title, dogs) {
  const d = await choose(title, dogs.slice().sort(byName).map((x) => ({ label: label(x), sub: S(x).run || '', value: x })));
  if (d) openDog(d.id);
}

/* ---------- camera and photos ---------- */

function drawToBlob(src, w, hgt, maxW) {
  const k = Math.min(1, maxW / w);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(hgt * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
}

// The camera inside the page: the picture never goes to the phone's Gallery.
function camera(title) {
  return new Promise((resolve) => {
    let stream = null;
    const video = h('video', { autoplay: true, playsinline: true });
    video.muted = true;
    const msg = h('div', { class: 'cam-msg' }, 'Starting camera...');
    const done = (blob) => {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      ov.remove();
      resolve(blob);
    };
    const shoot = async () => {
      if (!stream || !video.videoWidth) return;
      done(await drawToBlob(video, video.videoWidth, video.videoHeight, 1600));
    };
    const ov = h('div', { class: 'camera' }, h('div', { class: 'cam-title' }, title), video, msg,
      h('div', { class: 'cam-btns' }, h('button', { onclick: () => done(null) }, 'Cancel'), h('button', { class: 'shutter', onclick: shoot }, 'Take')));
    document.body.append(ov);
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => { stream = s; video.srcObject = s; msg.textContent = ''; return video.play(); })
      .catch((e) => { msg.textContent = `Camera didn't open (${e.name}). Try "Phone camera" on the Test tab.`; });
  });
}

// Photos are redrawn, which drops the location and other hidden details.
async function fromFile(file) {
  const bmp = await createImageBitmap(file);
  return drawToBlob(bmp, bmp.width, bmp.height, 1600);
}

async function savePhoto(key, blob) {
  const t0 = performance.now();
  const bmp = await createImageBitmap(blob);
  const thumb = await drawToBlob(bmp, bmp.width, bmp.height, 240);
  await RB.put('photos', key, { key, full: blob, thumb, at: stamp() });
  const ms = Math.round(performance.now() - t0);
  const kb = Math.round(blob.size / 1024);
  await RB.add({ t: stamp(), kind: 'photo', key, kb, ms });
  lastPhoto = { url: URL.createObjectURL(thumb), kb, ms };
  return key;
}

/* ---------- watch ---------- */

async function notify(title, body, delay, quiet) {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return toast('No notifications in this browser');
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted')
    return toast('Notifications are off for this app');
  const reg = await navigator.serviceWorker.ready;
  reg.active.postMessage({ type: 'notify', title, body, delay: delay || 0 });
  if (!quiet) toast(delay ? `Sending in ${delay / 1000} s. Lock the phone and pocket it.` : 'Sent');
}

/* ---------- Test tab ---------- */

async function saveDayFile() {
  const lines = await RB.all('log');
  const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: `runboard-test-${st.day}.jsonl` });
  document.body.append(a);
  a.click();
  a.remove();
  await save('day-file', { lines: lines.length });
  toast(`Saved ${lines.length} lines to Downloads`);
}

function viewTest() {
  const sec = (title, ...kids) => h('section', { class: 't' }, h('h3', {}, title), kids);
  const btn = (txt, fn, cls) => h('button', { class: cls || '', onclick: fn }, txt);
  const opens = h('div', { class: 'mono' }, '...');
  RB.get('kv', 'opens').then((o) => {
    opens.textContent = (o || []).map((x) => `${(x.ms / 1000).toFixed(2)} s · ${x.standalone ? 'installed' : 'in a tab'}${x.noSignal ? ' · no signal' : ''}`).join('\n') || 'none yet';
  });
  const fileIn = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await savePhoto('test-' + Date.now(), await fromFile(f));
    render();
  };
  const camIn = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: fileIn });
  const galIn = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: fileIn });
  const stor = h('p', {}, '...');
  if (navigator.storage && navigator.storage.persisted) {
    Promise.all([navigator.storage.persisted(), navigator.storage.estimate()]).then(([p, e]) => {
      stor.textContent = `Protected from cleanup: ${p ? 'yes' : 'no'}. Using ${(e.usage / 1e6).toFixed(1)} MB.`;
    });
  }
  const log = h('div', { class: 'mono' }, '...');
  RB.all('log').then((l) => {
    log.textContent = l.slice(-15).reverse().map((x) => [new Date(x.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      x.kind, x.dog, x.run, x.yard, x.said != null ? `"${x.said}"` : '', x.answer, x.ms != null ? x.ms + ' ms' : ''].filter(Boolean).join(' ')).join('\n');
  });
  const perm = 'Notification' in window ? Notification.permission : 'not available';
  const cached = !!(navigator.serviceWorker && navigator.serviceWorker.controller);

  return h('div', { class: 'test' },
    h('p', { class: 'hint' }, 'Throwaway test. Made-up dogs, runs and times. Nothing leaves this phone.'),
    sec('1. Opens fast',
      h('div', { class: 'mono' }, 'Last opens (page only; Chrome starting is extra):'), opens,
      h('p', { class: 'hint' }, 'Pass: close the app fully, open it from the home screen, and it is ready in under 2 s by your own count.')),
    sec('2. Camera', camIn, galIn,
      h('div', { class: 'btns' },
        btn('In-page camera', async () => { const b = await camera('Test picture'); if (b) { await savePhoto('test-' + Date.now(), b); render(); } }, 'primary'),
        btn('Phone camera', () => camIn.click()),
        btn('From gallery', () => galIn.click())),
      h('div', { class: 'shot' }, lastPhoto ? [h('img', { src: lastPhoto.url, alt: '' }), `${lastPhoto.kb} KB, saved in ${lastPhoto.ms} ms`] : 'No picture yet'),
      h('p', { class: 'hint' }, 'Pass: the in-page camera works, and that picture is NOT in Gallery afterwards.')),
    sec('3. Watch',
      h('p', {}, `Notifications: ${perm}`),
      h('div', { class: 'btns' },
        btn('Send now', () => notify('Runboard test', 'If you can read this on your watch, it works. Tap Ask to try your voice.')),
        btn('Send in 10 s', () => notify('Runboard test, from your pocket', 'The phone was locked and this still reached the watch.', 10000))),
      h('p', { class: 'hint' }, 'Pass: lock the phone, put it in your pocket, and the watch buzzes and shows it.'),
      h('p', { class: 'hint' }, `Bonus: on the watch, tap Ask and say "Biscuit T". An answer with a run should come back. Also try "${label(findDog(10))}": its enemy is in the same yard.`),
      h('p', { class: 'hint' }, 'Nothing on a Galaxy Watch? In the Galaxy Wearable app go to Watch settings > Notifications > App notifications, show All, and turn on Runboard and Chrome. Both are off by default. (The Apps screen lists only apps on the watch, so they are not there.) While the phone is in your hand the watch stays quiet; that is normal. Install this page from Chrome, not Samsung Internet.')),
    sec('4. No signal',
      h('p', {}, `Saved for no signal: ${cached ? 'yes' : 'not yet (open the app once more)'}`),
      h('p', { class: 'hint' }, 'Pass: airplane mode on, close the app fully, open it again. The dogs are still there.')),
    sec('5. Day file to the PC',
      h('div', { class: 'btns' }, btn('Save day file', saveDayFile, 'primary')),
      h('p', { class: 'hint' }, `It goes to Downloads as runboard-test-${st.day}.jsonl. Pass: the PC copy script finds it and copies it.`)),
    sec('6. Keep the data', stor,
      h('div', { class: 'btns' }, btn('Ask Chrome to keep it', async () => {
        const ok = navigator.storage && (await navigator.storage.persist());
        toast(ok ? 'Chrome will keep it' : 'Chrome said no. Install the app first, then try again.');
        render();
      }))),
    sec('Log, newest first', log,
      h('p', { class: 'hint' }, 'Every tap adds a line. Nothing is changed or deleted, except by Reset.')),
    sec('Reset',
      h('div', { class: 'btns' }, btn('Reset test data', async () => {
        if (!confirm('Delete all test data on this phone?')) return;
        await RB.clear();
        location.reload();
      }, 'warn'))));
}

/* ---------- start ---------- */

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
  const views = { today: viewToday, runs: viewRuns, faces: viewFaces, types: viewTypes, test: viewTest };
  document.getElementById('main').replaceChildren(views[view]());
  if (view === 'today') fillList();
}

async function recordOpen() {
  const ms = Math.round(performance.now());
  const standalone = matchMedia('(display-mode: standalone)').matches;
  const noSignal = !navigator.onLine;
  const opens = (await RB.get('kv', 'opens')) || [];
  opens.unshift({ ms, standalone, noSignal, at: stamp() });
  await RB.put('kv', 'opens', opens.slice(0, 8));
  await RB.add({ t: stamp(), kind: 'opened', ms, standalone, noSignal });
  document.getElementById('ready').textContent = `ready in ${(ms / 1000).toFixed(2)} s`;
}

async function start() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('No service worker:', e));
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'log' && view === 'test' && !document.querySelector('.sheet')) render();
    });
  }
  const day = RB.localDay();
  st = await RB.get('kv', 'state');
  if (!st || st.v !== 2 || st.day !== day) {
    const had = !!st;
    st = RB.freshState(day);
    await save(had ? 'new-day' : 'first-start', { day });
  }
  for (const p of await RB.all('photos')) if (p.key.startsWith('dog-')) thumbs.set(+p.key.slice(4), URL.createObjectURL(p.thumb));
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => { view = b.dataset.v; render(); }));
  render();
  requestAnimationFrame(() => setTimeout(recordOpen, 0));
  // Once a minute, redraw Today so "should be" follows the clock (not while typing a search).
  setInterval(() => {
    if (view === 'today' && !document.querySelector('.sheet') && document.activeElement.tagName !== 'INPUT') render();
  }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.querySelector('.sheet')) render(); });
}

start().catch((e) => { document.getElementById('main').textContent = 'Could not start: ' + e.message; });
