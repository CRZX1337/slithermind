#!/usr/bin/env bun
// Offline simulation and unit checks for SlitherMind.
// Run with: bun scripts/sim-test.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CODE = fs.readFileSync(path.join(ROOT, 'slither-ai-bot.user.js'), 'utf8');
const VERSION = /@version\s+([\d.]+)/.exec(CODE)[1];
const RUN = new Function('window', 'document', 'localStorage', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'requestAnimationFrame', 'console', 'Worker', CODE + '\n//# sourceURL=slither-ai-bot.user.js');

class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...names) { for (const n of names) this.set.add(n); }
  remove(...names) { for (const n of names) this.set.delete(n); }
  contains(name) { return this.set.has(name); }
  toggle(name, force) {
    const on = force === undefined ? !this.set.has(name) : !!force;
    if (on) this.set.add(name); else this.set.delete(name);
    return on;
  }
}

class FakeEl {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.style = {};
    this.classList = new FakeClassList();
    this.children = [];
    this.listeners = {};
    this._text = '';
    this._html = '';
    this._q = {};
    this.checked = false;
    this.value = '';
    this.offsetParent = {};
    this.removed = false;
    this.parent = null;
    this.href = '';
    this.download = '';
    this.id = '';
  }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  appendChild(el) { if (el) { el.parent = this; this.children.push(el); } return el; }
  remove() {
    this.removed = true;
    if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this);
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, extra = {}) {
    const ev = { target: this, stopPropagation() {}, preventDefault() {}, ...extra };
    for (const fn of this.listeners[type] || []) fn(ev);
  }
  click() { this.dispatch('click'); }
  blur() {}
  querySelector(sel) { return this._q[sel] || (this._q[sel] = new FakeEl('div')); }
  querySelectorAll(sel) { return [this.querySelector(sel)]; }
}

function makeStorage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
    _map: map,
  };
}

function loadBot(opts = {}) {
  const clock = { now: opts.startAt == null ? 1000 : opts.startAt };
  const storage = makeStorage(opts.storage);
  const intervals = new Map();
  let timerSeq = 0;
  let playClicks = 0;
  const playButton = { offsetParent: {}, click() { playClicks++; } };
  const created = [];
  const doc = {
    head: new FakeEl('head'),
    body: new FakeEl('body'),
    createElement: (tag) => { const el = new FakeEl(tag); created.push(el); return el; },
    querySelector: (sel) => (sel === '#playh .btnt' ? playButton : null),
    querySelectorAll: () => [],
  };
  const win = {};
  win.requestAnimationFrame = () => 0;
  const accel = [];
  win.setAcceleration = (v) => { accel.push(v); };
  const logs = [], errors = [];
  const fakeConsole = {
    log: (...a) => logs.push(a),
    warn: (...a) => logs.push(a),
    table: (x) => logs.push(x),
    error: (...a) => { errors.push(a); },
  };
  const setIntervalMock = (fn) => { const id = ++timerSeq; intervals.set(id, fn); return id; };
  const clearIntervalMock = (id) => { intervals.delete(id); };
  const setTimeoutMock = (fn) => { const id = ++timerSeq; return id; };
  const clearTimeoutMock = () => {};
  RUN(win, doc, storage, { now: () => clock.now }, setIntervalMock, clearIntervalMock, setTimeoutMock, clearTimeoutMock, win.requestAnimationFrame, fakeConsole, undefined);
  const bot = win.slitherMind;
  if (!bot) throw new Error('userscript did not expose window.slitherMind');
  return {
    win, doc, storage, clock, bot, logs, errors, accel, created,
    step(ms = 40) {
      clock.now += ms;
      for (const fn of [...intervals.values()]) fn();
    },
    stop() { try { bot.stop(); } catch (e) { /* ignore */ } },
    playClicks: () => playClicks,
  };
}

function makeWorld(ctrl, opts = {}) {
  const W = ctrl.win;
  const cx = opts.x == null ? 10800 : opts.x, cy = opts.y == null ? 10800 : opts.y;
  W.playing = opts.playing !== false;
  W.grd = opts.grd == null ? 21600 : opts.grd;
  W.rank = opts.rank == null ? 1 : opts.rank;
  W.slither_count = opts.count == null ? 2 : opts.count;
  W.fpsls = null; W.fmlts = null;
  const me = {
    id: 1, xx: cx, yy: cy, ang: opts.ang == null ? 0 : opts.ang, sc: opts.sc == null ? 1 : opts.sc,
    sp: opts.sp == null ? 5.7 : opts.sp, sct: opts.len == null ? 60 : opts.len, rsc: 0, fam: 0,
    kill_count: opts.kills == null ? 0 : opts.kills, dead: false, dead_amt: 0,
  };
  W.slither = me;
  W.slithers = [me];
  W.foods = [];
  W.foods_c = 0;
  W.preys = [];
  ctrl.bot.applyPreset(opts.preset || 'balanced');
  if (opts.cfg) Object.assign(ctrl.bot.cfg, opts.cfg);
  return { W, me, cx, cy };
}

function addFood(world, dx, dy, sz = 5) {
  const f = { xx: world.me.xx + dx, yy: world.me.yy + dy, sz, eaten: false };
  world.W.foods.push(f);
  world.W.foods_c = world.W.foods.length;
  return f;
}

function makeBody(x, y, ang, len) {
  const n = Math.max(6, Math.min(180, Math.round(len * 0.9)));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const back = i * 10;
    pts.push({ xx: x - Math.cos(ang) * back, yy: y - Math.sin(ang) * back });
  }
  return pts;
}

function addEnemy(world, opts = {}) {
  const x = world.me.xx + (opts.dx || 0), y = world.me.yy + (opts.dy || 0);
  const ang = opts.ang == null ? 0 : opts.ang;
  const len = opts.len == null ? 30 : opts.len;
  const enemy = {
    id: opts.id == null ? 2 : opts.id, xx: x, yy: y, ang,
    sc: opts.sc == null ? 1 : opts.sc, sp: opts.sp == null ? 5.7 : opts.sp,
    sct: len, rsc: 0, fam: 0, dead: false, dead_amt: 0,
    pts: opts.pts || makeBody(x, y, ang, len),
  };
  world.W.slithers.push(enemy);
  return enemy;
}

function addArcEnemy(world, opts) {
  const radius = opts.radius, start = opts.start, end = opts.end, n = opts.points || 14;
  const cx = world.me.xx, cy = world.me.yy;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = start + (end - start) * (i / (n - 1));
    pts.push({ xx: cx + Math.cos(a) * radius, yy: cy + Math.sin(a) * radius });
  }
  const head = pts[pts.length - 1];
  const tangent = end + Math.PI / 2;
  const enemy = {
    id: opts.id, xx: head.xx, yy: head.yy, ang: opts.headAng == null ? tangent : opts.headAng,
    sc: 1, sp: 5.7, sct: opts.len || 40, rsc: 0, fam: 0, dead: false, dead_amt: 0, pts,
  };
  world.W.slithers.push(enemy);
  return enemy;
}

function makeResult() { return { passed: 0, failed: 0, failures: [] }; }

function check(res, cond, name, detail) {
  if (cond) { res.passed++; console.log('  ok  ' + name); }
  else { res.failed++; res.failures.push(name + (detail ? ': ' + detail : '')); console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}

function test(name, fn, res) {
  console.log('\n' + name);
  try { fn(res); } catch (err) { res.failed++; res.failures.push(name + ': ' + (err && err.stack || err)); console.log('FAIL  ' + name + ' — ' + (err && err.message || err)); }
}

function main() {
  const res = makeResult();

  test('userscript loads with panel and public API', (r) => {
    const ctrl = loadBot();
    check(r, ctrl.bot.version === VERSION, 'version exposed', `${ctrl.bot.version} vs ${VERSION}`);
    check(r, typeof ctrl.bot.report === 'function' && typeof ctrl.bot.exportStats === 'function' && typeof ctrl.bot.importStats === 'function', 'analytics API exposed');
    check(r, ctrl.bot.presets && Object.keys(ctrl.bot.presets).length === 4, 'four presets exposed');
    check(r, ctrl.doc.body.children.some((el) => el.id === 'smind'), 'panel is mounted');
    check(r, ctrl.errors.length === 0, 'no console errors during load', String(ctrl.errors[0] || ''));
    ctrl.stop();
  }, res);

  test('FEED steers toward food without wasting boost', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 12, ang: 0 });
    addFood(world, 280, 0, 5);
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'FEED' && s.intent === 'FOOD', 'intent is FEED/FOOD', JSON.stringify(s));
    check(r, ctrl.win.xm > 0 && Math.abs(ctrl.win.ym) < 80, 'heading points toward food', `xm=${ctrl.win.xm} ym=${ctrl.win.ym}`);
    check(r, ctrl.accel[ctrl.accel.length - 1] === 0, 'no boost on a tiny meal');
    ctrl.stop();
  }, res);

  test('FEAST commits to a remains pile', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 100, ang: 0 });
    for (let i = 0; i < 8; i++) addFood(world, 180 + (i % 4) * 10, -15 + Math.floor(i / 4) * 15, 14);
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'FEAST' && s.intent === 'FOOD', 'intent is FEAST/FOOD', JSON.stringify(s));
    check(r, ctrl.win.xm > 0, 'heading points toward remains', `xm=${ctrl.win.xm} ym=${ctrl.win.ym}`);
    ctrl.stop();
  }, res);

  test('EVADE reacts to a close head threat', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 70, ang: 0, preset: 'balanced' });
    addFood(world, 300, 0, 5);
    addEnemy(world, { id: 2, dx: 140, dy: 120, ang: Math.atan2(-120, -140), len: 80 });
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'EVADE' && s.intent === 'EVADE', 'EVADE beats food when a close head threatens', JSON.stringify(s));
    check(r, s && s.enclosed === false, 'enclosure flag is false');
    ctrl.stop();
  }, res);

  test('ESCAPE takes over when bodies enclose the snake', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 80, ang: 0 });
    const R = 180;
    addArcEnemy(world, { id: 2, radius: R, start: -Math.PI * 0.98, end: -Math.PI / 3, len: 60 });
    addArcEnemy(world, { id: 3, radius: R, start: -Math.PI / 3, end: Math.PI / 3, len: 60 });
    addArcEnemy(world, { id: 4, radius: R, start: Math.PI / 3, end: Math.PI * 0.98, len: 60 });
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'ESCAPE', 'intent is ESCAPE', JSON.stringify(s));
    check(r, s && s.enclosed === true, 'enclosure flag is true');
    ctrl.stop();
  }, res);

  test('COIL curls when space is tight but not yet enclosed', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 60, ang: 0, preset: 'balanced' });
    const R = 260, gap = 0.8, N = 6;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2 + gap / 2;
      const a1 = ((i + 1) / N) * Math.PI * 2 - gap / 2;
      addArcEnemy(world, { id: 2 + i, radius: R, start: a0, end: a1, len: 20, points: Math.max(3, Math.round((a1 - a0) * R / 12)) });
    }
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'COIL' && s.intent === 'COIL', 'intent is COIL', JSON.stringify(s));
    check(r, s && s.enclosed === false, 'enclosure flag is false');
    ctrl.stop();
  }, res);

  test('PANIC picks the least risky heading when no safe heading exists', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 20, ang: 0, preset: 'balanced' });
    for (const [id, dx, ang] of [[2, 70, Math.PI], [3, -70, 0]]) {
      const e = addEnemy(world, { id, dx, dy: 0, ang, len: 10 });
      e.pts = [{ xx: e.xx, yy: e.yy }];
    }
    ctrl.step();
    const s = ctrl.bot.state;
    check(r, s && s.mode === 'PANIC' && s.intent === 'PANIC', 'intent is PANIC', JSON.stringify(s));
    check(r, s && s.enclosed === false, 'enclosure flag is false');
    ctrl.stop();
  }, res);

  test('attack planner selects CUT, INTERCEPT, ENCIRCLE and STALK', (r) => {
    const cases = [
      { strat: 'CUT', preset: 'hunter', len: 21, dx: -40, dy: 69.3, ang: 5.76, elen: 20, boost: true },
      { strat: 'INTERCEPT', preset: 'balanced', len: 20, dx: 360, dy: 0, ang: 2.749, elen: 20 },
      { strat: 'ENCIRCLE', preset: 'balanced', len: 120, dx: 270, dy: 0, ang: 0.393, elen: 20 },
      { strat: 'STALK', preset: 'hunter', len: 20, dx: 0, dy: 140, ang: 3.927, elen: 20 },
    ];
    for (const c of cases) {
      const ctrl = loadBot();
      const world = makeWorld(ctrl, { len: c.len, ang: 0, preset: c.preset });
      addEnemy(world, { id: 2, dx: c.dx, dy: c.dy, ang: c.ang, len: c.elen, sp: 5.7 });
      ctrl.step();
      const s = ctrl.bot.state;
      check(r, s && s.mode === 'ATTACK' && s.strat === c.strat, `planner picks ${c.strat}`, JSON.stringify(s));
      check(r, s && s.targetId === 2 && s.abort === null, `${c.strat} locks target without abort`);
      if (c.boost) check(r, s.boost === true && ctrl.accel[ctrl.accel.length - 1] === 1, 'CUT uses boost into the line');
      ctrl.stop();
    }
  }, res);

  test('attack telemetry records starts, aborts and kills', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 21, ang: 0, preset: 'hunter' });
    addEnemy(world, { id: 2, dx: -40, dy: 69.3, ang: 5.76, len: 20, sp: 5.7 });
    ctrl.step();
    check(r, ctrl.bot.state && ctrl.bot.state.mode === 'ATTACK', 'lock starts');
    world.me.kill_count = 1;
    ctrl.step(40);
    world.W.slithers = world.W.slithers.filter((s) => s === world.me);
    ctrl.step(40);
    check(r, ctrl.bot.state && ctrl.bot.state.abort === 'target_lost', 'missing target reports target_lost', JSON.stringify(ctrl.bot.state));
    world.W.playing = false;
    ctrl.step(40);
    const g = ctrl.bot.stats.games[0];
    check(r, g && g.attackStarts >= 1, 'run records attack starts', JSON.stringify(g && g.attackStarts));
    check(r, g && g.attackAborts && g.attackAborts.target_lost >= 1, 'run records abort reasons', JSON.stringify(g && g.attackAborts));
    check(r, g && g.killsByMode && g.killsByMode.ATTACK >= 1, 'kill is attributed to ATTACK', JSON.stringify(g && g.killsByMode));
    const report = ctrl.bot.report();
    check(r, report.all.attackStarts >= 1 && report.all.attackKills >= 1, 'report computes attack conversion');
    check(r, report.all.aborts.target_lost >= 1, 'report aggregates abort reasons');
    ctrl.stop();
  }, res);

  test('FEAST episodes are recorded for tuning', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 100, ang: 0 });
    for (let i = 0; i < 8; i++) addFood(world, 180 + (i % 4) * 10, -15 + Math.floor(i / 4) * 15, 14);
    ctrl.step();
    check(r, ctrl.bot.state && ctrl.bot.state.mode === 'FEAST', 'feast starts');
    world.W.foods = []; world.W.foods_c = 0;
    ctrl.step(1600);
    check(r, ctrl.bot.feasts.length === 1, 'feast episode is closed', String(ctrl.bot.feasts.length));
    world.W.playing = false;
    ctrl.step(40);
    const g = ctrl.bot.stats.games[0];
    check(r, g && Array.isArray(g.feasts) && g.feasts.length === 1, 'run stores feast episodes', JSON.stringify(g && g.feasts));
    check(r, ctrl.bot.report().all.feasts === 1, 'report counts feast episodes');
    ctrl.stop();
  }, res);

  test('death saves a structured run and report summarises it', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 44, ang: 0, preset: 'hunter' });
    addFood(world, 260, 0, 5);
    ctrl.step();
    ctrl.step();
    // die on the next tick and let the bot save the run
    world.W.playing = false;
    ctrl.step();
    const games = ctrl.bot.stats.games;
    check(r, games.length === 1, 'one run saved', String(games.length));
    const g = games[0];
    check(r, g.ver === VERSION && g.preset === 'hunter', 'run records version and preset', JSON.stringify({ ver: g.ver, preset: g.preset }));
    const setupKeys = ['preset', 'AUTO_RESPAWN', ...Object.keys(ctrl.bot.presets.hunter)];
    check(r, g.setup && setupKeys.every((k) => k in g.setup) && g.setup.GREED > 0.7 && g.setup.AUTO_RESPAWN === true, 'run records the full tuning snapshot', JSON.stringify(g.setup));
    check(r, Array.isArray(g.trace) && g.trace.length > 0, 'run records trace rows');
    check(r, g.attackAborts && typeof g.attackAborts === 'object' && g.killsByMode && typeof g.killsByMode === 'object', 'run records attack telemetry');
    check(r, g.modeMs && g.modeMs.FEED > 0 && Array.isArray(g.feasts), 'run records mode time and feasts');
    const report = ctrl.bot.report();
    check(r, report && report.all.games === 1 && report.all.avgLen === 44, 'report has summary metrics', JSON.stringify(report && report.all.games));
    check(r, report.all.modePct && report.all.modePct.FEED > 0, 'report has mode shares', JSON.stringify(report.all.modePct));
    check(r, report.all.causes && Object.keys(report.all.causes).length === 1, 'report has death causes', JSON.stringify(report.all.causes));
    check(r, report.byPreset && report.byPreset.hunter && report.byPreset.hunter.games === 1, 'report groups by preset');
    check(r, report['v' + VERSION] && report['v' + VERSION].games === 1, 'report groups by version');
    ctrl.stop();
  }, res);

  test('open FEAST episode is flushed on death', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 100, ang: 0 });
    for (let i = 0; i < 8; i++) addFood(world, 180 + (i % 4) * 10, -15 + Math.floor(i / 4) * 15, 14);
    ctrl.step();
    check(r, ctrl.bot.state && ctrl.bot.state.mode === 'FEAST', 'feast starts before death');
    ctrl.step(40);
    world.me.sct = 112;
    ctrl.step(40);
    world.W.playing = false;
    ctrl.step(40);
    const g = ctrl.bot.stats.games[0];
    check(r, g && g.feasts.length === 1, 'death flushes the open feast episode', JSON.stringify(g && g.feasts));
    check(r, g && g.feasts[0].endMode === 'death', 'episode records death as end mode');
    check(r, g && g.feasts[0].gain === 12 && g.feasts[0].ms >= 80, 'episode keeps gain and duration', JSON.stringify(g && g.feasts[0]));
    check(r, ctrl.bot.report().all.feasts === 1, 'report counts the flushed feast');
    ctrl.stop();
  }, res);

  test('stats export/import is validated and round-trips', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 33, ang: 0 });
    addFood(world, 250, 0, 5);
    ctrl.step();
    world.W.playing = false;
    ctrl.step();
    const before = ctrl.bot.report();
    const json = ctrl.bot.exportStats();
    const parsed = JSON.parse(json);
    check(r, parsed.format === 'slithermind-stats' && parsed.stats.games.length === 1, 'export has schema and run');
    ctrl.bot.clearStats();
    check(r, ctrl.bot.stats.games.length === 0 && ctrl.bot.report() === null, 'clearStats removes runs');
    const imported = ctrl.bot.importStats(json);
    check(r, imported.games === 1 && imported.best === before.all.best, 'import restores count and best', JSON.stringify(imported));
    check(r, ctrl.bot.report().all.avgLen === 33, 'imported run keeps its stats');
    let threw = false;
    try { ctrl.bot.importStats('{not json'); } catch (e) { threw = true; }
    check(r, threw, 'invalid JSON is rejected');
    threw = false;
    try { ctrl.bot.importStats({ games: [{ nope: true }] }); } catch (e) { threw = true; }
    check(r, threw, 'invalid game list is rejected');
    threw = false;
    try { ctrl.bot.importStats({ games: 'nope' }); } catch (e) { threw = true; }
    check(r, threw, 'missing games array is rejected');
    // exported trace entries are truncated to a safe size and the store stays bounded
    const huge = { games: Array.from({ length: 60 }, (_, i) => ({ len: i + 1, trace: ['x'.repeat(1000)] })) };
    const bounded = ctrl.bot.importStats(huge);
    check(r, bounded.games === 40, 'import caps history at 40 runs', String(bounded.games));
    check(r, ctrl.bot.stats.games[0].trace[0].length === 240, 'import truncates long trace strings');
    ctrl.stop();
  }, res);

  test('import rejects malformed numeric, trace and map fields', (r) => {
    const ctrl = loadBot();
    const bads = [
      { len: '12' }, { len: true }, { len: null }, { len: '' }, { len: -1 }, { len: 1e99 },
      { len: 5, trace: [null, 5, {}] }, { len: 5, trace: 'not array' },
      { len: 5, timeline: [1, '2'] },
      { len: 5, modeMs: { FEED: '12' } },
      { len: 5, attackAborts: { target_lost: '1' } },
      { len: 5, setup: { preset: 5 } },
      { len: 5, setup: { MARGIN: '14' } },
      { len: 5, kills: '2' }, { len: 5, secs: true },
    ];
    let allRejected = true;
    for (const bad of bads) {
      let threw = false;
      try { ctrl.bot.importStats({ games: [bad] }); } catch (e) { threw = true; }
      if (!threw) { allRejected = false; check(r, false, 'rejects ' + JSON.stringify(bad)); }
    }
    check(r, allRejected, `all ${bads.length} malformed games are rejected`);
    const mixed = ctrl.bot.importStats({ games: [{ len: '12' }, { len: 7, trace: ['ok'] }, { len: 9, trace: [null] }] });
    check(r, mixed.games === 1 && ctrl.bot.stats.games[0].len === 7, 'mixed payload keeps only valid games', JSON.stringify(mixed));
    const signed = ctrl.bot.importStats({ games: [{ len: 8, modeMs: { FEED: 60000 }, gainByMode: { FEED: -5 } }] });
    check(r, signed.games === 1 && ctrl.bot.report().all.gainByMode.FEED === -5, 'signed length deltas survive import', JSON.stringify(signed));
    ctrl.stop();
  }, res);

  test('hostile keys are isolated and legacy storage nulls do not crash reports', (r) => {
    const legacy = {
      best: 10,
      games: [null, { len: 'bad' }, {
        len: 10, ver: '2.1.0', cause: 'body', kills: 1, secs: 4, trace: ['F 0'],
        modeMs: { FEED: 2000 }, gainByMode: { FEED: 5 }, boostMs: 0,
      }],
    };
    const ctrl = loadBot({ storage: { slitherMindStats: JSON.stringify(legacy) } });
    let report, legacyOk = true;
    try { report = ctrl.bot.report(); } catch (e) { legacyOk = false; check(r, false, 'legacy storage does not crash report', e.message); }
    check(r, legacyOk && ctrl.bot.stats.games.length === 1 && report.all.games === 1, 'legacy load keeps only valid runs');
    if (legacyOk) check(r, report.all.avgLen === 10 && report.all.causes.body === 1, 'legacy run metrics survive load', JSON.stringify(report.all.causes));
    const hostile = {
      games: [{
        len: 12, kills: 0, secs: 1, cause: 'constructor', ver: '__proto__', preset: '__proto__',
        setup: { preset: '__proto__', MARGIN: 10, AUTO_RESPAWN: true },
        trace: ['x'],
        modeMs: JSON.parse('{"__proto__":100,"toString":200,"FEED":1000}'),
        gainByMode: JSON.parse('{"constructor":99,"FEED":4}'),
        killsByMode: JSON.parse('{"prototype":9,"ATTACK":1}'),
        attackAborts: JSON.parse('{"__proto__":5,"hasOwnProperty":6,"target_lost":2}'),
        feasts: [{ v: 50, d: 100, minD: 20, ms: 500, boost: 50, gain: 2, endMode: 'FEED' }],
      }],
    };
    const imported = ctrl.bot.importStats(hostile);
    check(r, imported.games === 1, 'hostile game is accepted after safe normalisation', JSON.stringify(imported));
    let out, hostileOk = true;
    try { out = ctrl.bot.report(); } catch (e) { hostileOk = false; check(r, false, 'report does not crash on hostile keys', e.message); }
    check(r, hostileOk, 'report does not crash on hostile keys');
    if (hostileOk) {
      check(r, out.all.causes.unknown === 1 && Object.keys(out.all.causes).length === 1, 'unknown death cause is isolated', JSON.stringify(out.all.causes));
      check(r, out.byPreset.custom && out.byPreset.custom.games === 1 && Object.keys(out.byPreset).length === 1, 'hostile preset is normalised to custom', JSON.stringify(Object.keys(out.byPreset)));
      check(r, out.all.modeMs.FEED === 1000 && Object.keys(out.all.modeMs).length === 1, 'unknown mode keys are ignored', JSON.stringify(out.all.modeMs));
      check(r, out.all.aborts.target_lost === 2 && Object.keys(out.all.aborts).length === 1, 'unknown abort keys are ignored', JSON.stringify(out.all.aborts));
      check(r, out.all.killsByMode.ATTACK === 1 && Object.keys(out.all.killsByMode).length === 1, 'unknown kill modes are ignored', JSON.stringify(out.all.killsByMode));
    }
    ctrl.stop();
  }, res);

  test('panel Export downloads saved runs as JSON', (r) => {
    const ctrl = loadBot();
    const world = makeWorld(ctrl, { len: 25, ang: 0 });
    addFood(world, 250, 0, 5);
    ctrl.step();
    world.W.playing = false;
    ctrl.step();
    const panel = ctrl.doc.body.children.find((el) => el.id === 'smind');
    const note = panel.querySelector('[data-f=note]');
    panel.querySelector('[data-b=exp]').click();
    check(r, /exported 1 runs as JSON/.test(note.textContent), 'Export button reports a download', note.textContent);
    const anchor = ctrl.created.find((el) => el.tagName === 'A');
    check(r, anchor && /^slithermind-stats-\d{4}-\d{2}-\d{2}\.json$/.test(anchor.download), 'download uses a dated filename', anchor && anchor.download);
    check(r, anchor && anchor.removed === true, 'temporary download link is removed');
    ctrl.stop();
  }, res);

  test('auto respawn clicks the Play button only when playing has ended', (r) => {
    const ctrl = loadBot();
    ctrl.win.playing = false;
    ctrl.step();
    ctrl.step(2600);
    check(r, ctrl.playClicks() === 1, 'Play button clicked once', String(ctrl.playClicks()));
    ctrl.win.playing = true;
    ctrl.step(5000);
    check(r, ctrl.playClicks() === 1, 'no click while a game is running', String(ctrl.playClicks()));
    ctrl.stop();
  }, res);

  console.log(`\nResult: ${res.passed} passed, ${res.failed} failed`);
  if (res.failed) {
    for (const f of res.failures) console.error(' - ' + f);
    process.exit(1);
  }
}

module.exports = { loadBot, makeWorld, addFood, addEnemy, addArcEnemy, makeBody };

if (require.main === module) main();
