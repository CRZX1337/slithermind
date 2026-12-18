// ==UserScript==
// @name         SlitherMind AI
// @namespace    https://github.com/CRZX1337/slithermind
// @version      2.2.0
// @description  Standalone slither.io AI with an intent-based planner, committed aggressive attacks, hunter tracking, food route planner, preset playstyles and a compact control panel.
// @author       CRZX1337
// @license      MIT
// @homepageURL  https://github.com/CRZX1337/slithermind
// @supportURL   https://github.com/CRZX1337/slithermind/issues
// @updateURL    https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.meta.js
// @downloadURL  https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.user.js
// @match        *://slither.io/*
// @match        *://slither.com/io*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==
//
// SlitherMind 2.2 - standalone AI bot for slither.io. Started as a fork of slither-bot v3.3;
// the decision core, attack planner, hunter memory, playstyle presets and panel are rewritten here.
// Shared with slither-bot v3.3: game state reading, collision/path grid helpers and food route helpers
// (about half of the file lines). The old attack/decision functions are removed; the decision core is new.
// No mod menu, no skins, no overlay, no global hotkeys.
//
// Panel (top left): presets (Safe, Balanced, Hunter, Farmer), bot on/off, auto respawn,
// fine tuning sliders, Defaults, Report, Clear stats. Click the title to fold the panel.
// Console: slitherMind.report(), slitherMind.applyPreset('hunter'), slitherMind.state, slitherMind.stop().
// Settings: localStorage slitherMindCfg, stats: slitherMindStats.

(() => {
  'use strict';
  const W = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window);
  const VERSION = '2.2.0';
  const prevBot = W.slitherMind || W.slitherBot;
  if (prevBot && prevBot.stop) prevBot.stop();

  const CFG = {
    GREED: 0.4,              // aggression 0..1: drives attack range, target size, boost, commitment and safety
    ENCIRCLE_MIN_LEN: 120,   // our length (segments) before we try to ring a snake (greed lowers it)
    ENCIRCLE_SIZE_RATIO: 3,  // and we must be this many times its length
    PREY_WEIGHT: 1.5,        // moving prey counts as this many times its size
    DYING_PT_VALUE: 24,      // every 2nd body point of a dying snake counts as food of this size (remains are ~14 each)
    PLAN_CELL: 160,          // food route planner: grid cell size
    PLAN_W: 8,               // pull toward the planned food spot in FEED
    REMAINS_MULT: 1.8,       // dead-snake remains (size >= FEED_BIG_SZ) count this many times their size in the plan
    HEADINGS: 48,
    UNITS_PER_SP: 32,        // game "sp" -> units/second (measured ~182 u/s at sp 5.7)
    LOOK_TIME: 1.4,          // seconds of travel we check for body collisions
    MIN_LOOK: 380,
    HEAD_HORIZON: 1.3,       // seconds we predict enemy heads ahead
    HEAD_SWERVE: 0.6,        // radians an enemy head may swerve toward us
    TURN_RATE: 4.2,          // rad/s at sc=1 (measured ~3.8 at sc 1.26), divided by sqrt(sc)
    MARGIN: 14,              // extra collision margin (grows with our size)
    BIG_MARGIN: 40,          // extra distance from snakes more than twice our length
    LAG_MARGIN: 25,          // extra margin for 15 s after a network stall
    LATENCY: 0.12,           // seconds before a new steering angle takes effect
    REACT: 0.3,              // seconds an enemy needs to react to us
    REACH_RANGE: 600,        // enemy heads this close: check every point they could reach
    LEAD_RANGE: 700,         // enemy heads this close: also predict an intercept course
    LEAD_MAX: 1.0,

    // v3 prediction
    TRAIL: true,             // the path an enemy head is about to take counts as body
    TAIL_EXPIRE: true,       // enemy tail points vanish as the tail moves on
    NORMAL_V: 5.3 * 32,      // slowest speed a snake moves (its tail moves away at least this fast)
    TAIL_SLACK: 1.25,        // tail timing safety factor (growing snakes keep their tail longer)
    TAIL_PAD: 0.15,
    ENEMY_BOOST_ASSUME: 1.25, // a close enemy that can boost may reach this many times its current speed
    ENEMY_BOOST_RANGE: 400,
    ENEMY_BOOST_MIN_LEN: 15,

    // food
    FOOD_RADIUS: 1000,
    ENEMY_RADIUS: 1300,
    FOOD_NEAR_HEAD: 260,     // food this close to an enemy head is discounted
    FOOD_RIVAL: true,        // food an enemy reaches first (and is heading for) is discounted
    FOOD_RIVAL_RATIO: 0.85,
    FEED_BIG_SZ: 10,         // normal pellets are ~5; dead-snake remains ~14
    FEED_BOOST_FOOD: 70,     // boost for food only if big pellets ahead add up to this
    FEED_BOOST_MIN_LEN: 30,
    FEAST_MIN: 60,
    FEAST_SAFE_LEN: 80,
    FEAST_PER_DIST: 0.15,
    FEAST_RIVAL_R: 220,
    FEAST_CLUSTER_R: 150,
    FEAST_MAX_COVER: 0.45,
    FEAST_BOOST_MIN_LEN: 15,
    FEAST_BOOST_DIST: 160,
    FEAST_BOOST_MAX_DIST: 450,
    FEAST_BOOST_V: 200,
    CENTRE_AVOID_R: 0.25,    // the crowded map centre: push outward inside this fraction of the radius
    CENTRE_AVOID_W: 4,

    // modes
    COIL_FREE_FRAC: 0.18,    // fewer free headings than this -> coil
    COIL_MIN_LEN: 25,
    ATTACK_RANGE: 650,
    ATTACK_MAX_SIZE_RATIO: 2.0,
    ATTACK_BOOST_MIN_LEN: 20,
    ESCAPE_BOOST_MIN_LEN: 10, // speed to escape at almost any size: length < life
    ENCLOSE_COVER: 0.5,      // fraction of directions blocked by nearby bodies = encircled
    WRAP_COVER: 0.4,         // one snake covering this much of our surroundings = it is circling us
    ESCAPE_LOOK_MULT: 2.5,   // look this much further when hunting for a gap
    SHADOW_DIST: 260,        // enemy head this close (beyond widths) = danger

    // boost
    BOOST_SPEED_MULT: 2.1,   // boosting speed vs normal
    BOOST_MAX_TURN: 0.7,     // only boost when the wanted heading is within this (rad)
    URGENT_MAX_TURN: 1.3,    // same, for ESCAPE / EVADE / PANIC

    // heading choice
    STICKY: 0.15,            // preference for keeping the previous heading

    AUTO_RESPAWN: true,
    TICK_MS: 30,
  };

  const TAU = Math.PI * 2;
  const angDiff = (a, b) => { let d = (a - b + Math.PI) % TAU; if (d < 0) d += TAU; return d - Math.PI; };
  const clampAbs = (v, m) => (v > m ? m : v < -m ? -m : v);

  // decision state (read by the path simulation too)
  let coilSide = 1, coilUntil = 0, lastTheta = null, lastMode = '', costEma = 0, lastStallAt = -1e9, lastInfo = null;
  const nbHist = [];   // [time, nearest body gap] for closing-speed detection

  // ---------------- state ----------------
  function leadAngs(s, dx, dy, st, sw) {
    const angs = [s.ang, s.ang + sw];
    const d = Math.hypot(dx, dy);
    if (d < CFG.LEAD_RANGE) {
      const t = d / Math.max((s.sp || 5.7) * CFG.UNITS_PER_SP, 1);
      const la = Math.atan2(Math.sin(st.ang) * st.v * t - dy, Math.cos(st.ang) * st.v * t - dx);
      angs.push(s.ang + clampAbs(angDiff(la, s.ang), CFG.LEAD_MAX));
    }
    return angs;
  }

  const tracks = new Map();   // enemy id -> { t, ang, om (turn rate), seen }
  let trackPrune = 0;
  function readState() {
    const me = W.slither || W.snake;
    if (!W.playing || !me || me.dead || me.dead_amt > 0) return null;
    const tNow = performance.now();
    const hx = me.xx, hy = me.yy;
    // real length: the game's own formula (sct + rsc segments, fam = fraction of the next one)
    const sct = (me.sct || 0) + (me.rsc || 0), fp = W.fpsls, fm = W.fmlts;
    const score = fp && fm && fp[sct] !== undefined && fm[sct] ? Math.floor((fp[sct] + (me.fam || 0) / fm[sct] - 1) * 15 - 5) : sct;
    const st = {
      x: hx, y: hy, ang: me.ang, w: (me.sc || 1) * 29, sc: me.sc || 1, len: me.sct || 0, score,
      rank: W.rank || 0, count: W.slither_count || 0,
      v: (me.sp || 5.7) * CFG.UNITS_PER_SP, grd: W.grd || 21600,
      kills: me.kill_count || 0, foods: [], enemies: [],
    };
    const fr2 = CFG.FOOD_RADIUS ** 2;
    const foods = W.foods || [];
    const fc = typeof W.foods_c === 'number' ? Math.min(W.foods_c, foods.length) : foods.length;   // slots past foods_c are empty
    for (let i = 0; i < fc; i++) {
      const f = foods[i];
      if (!f || f.eaten) continue;
      const dx = f.xx - hx, dy = f.yy - hy;
      if (dx * dx + dy * dy < fr2) st.foods.push([dx, dy, f.sz || 1]);
    }
    for (const p of W.preys || []) {   // moving prey: worth more
      if (!p || p.eaten) continue;
      const dx = p.xx - hx, dy = p.yy - hy;
      if (dx * dx + dy * dy < fr2) st.foods.push([dx, dy, (p.sz || 5) * CFG.PREY_WEIGHT]);
    }
    const er2 = CFG.ENEMY_RADIUS ** 2;
    const look = Math.max(CFG.MIN_LOOK, st.v * CFG.LOOK_TIME);
    const nr2 = (look + 120) ** 2, far2 = (look * CFG.ESCAPE_LOOK_MULT + 120) ** 2;
    for (const s of W.slithers || W.snakes || []) {
      if (!s || s === me || s.id === me.id) continue;
      if (s.dead || s.dead_amt > 0) {   // dying: its body turns into big food here in a moment, so go before the others notice
        const sp = s.pts || [];
        for (let k = 0; k < sp.length; k += 2) {
          const p = sp[k];
          if (!p) continue;
          const px = p.xx - hx, py = p.yy - hy;
          if (px * px + py * py < fr2) st.foods.push([px, py, CFG.DYING_PT_VALUE]);
        }
        continue;
      }
      const dx = s.xx - hx, dy = s.yy - hy;
      const ev = (s.sp || 5.7) * CFG.UNITS_PER_SP;
      const raw = s.pts || [], n = raw.length;
      // the game stores pts tail -> head; check which end is at the head so tail timing never lands on the head end
      let tailFirst = true, firstLive = null, lastLive = null;
      for (let k = 0; k < n; k++) { const p = raw[k]; if (p && !p.dying) { firstLive = p; break; } }
      for (let k = n - 1; k >= 0; k--) { const p = raw[k]; if (p && !p.dying) { lastLive = p; break; } }
      if (firstLive && lastLive) {
        tailFirst = (lastLive.xx - s.xx) ** 2 + (lastLive.yy - s.yy) ** 2 <= (firstLive.xx - s.xx) ** 2 + (firstLive.yy - s.yy) ** 2;
      }
      const tailV = Math.min(ev, CFG.NORMAL_V);
      const pts = [];
      let near = dx * dx + dy * dy < er2, cum = 0, prev = null;
      for (let k = 0; k < n; k++) {
        const p = raw[tailFirst ? k : n - 1 - k];
        if (!p || p.dying) continue;
        if (prev) cum += Math.hypot(p.xx - prev.xx, p.yy - prev.yy);
        prev = p;
        const px = p.xx - hx, py = p.yy - hy;
        if (px * px + py * py < er2) {
          // seconds until the tail has moved past this point
          const exp = CFG.TAIL_EXPIRE ? (cum / tailV) * CFG.TAIL_SLACK + CFG.TAIL_PAD : Infinity;
          pts.push([px, py, exp]);
          near = true;
        }
      }
      if (!near) continue;
      // turn-rate tracking: how fast this snake's heading is changing (rad/s, smoothed)
      const len = s.sct || 0, d = Math.hypot(dx, dy);
      const toMe = Math.atan2(-dy, -dx);
      let tr = tracks.get(s.id);
      if (!tr) tracks.set(s.id, (tr = { t: tNow, ang: s.ang, om: 0, hunt: 0, huntT: tNow, seen: tNow }));
      else {
        if (tNow - tr.seen > 800) { tr.hunt = 0; tr.om = 0; tr.huntT = tNow; tr.t = tNow; tr.ang = s.ang; }   // out of sight for a while or id reused: forget hunter memory
        const dts = (tNow - tr.t) / 1000;
        if (dts > 0.005) {
          tr.om = dts < 0.5 ? tr.om * 0.65 + clampAbs(angDiff(s.ang, tr.ang) / dts, 6) * 0.35 : 0;
          tr.t = tNow; tr.ang = s.ang;
        }
        tr.seen = tNow;
      }
      // hunter memory: a snake that keeps steering at us is a real threat, not random traffic
      const hdt = Math.min(0.25, Math.max(0, (tNow - tr.huntT) / 1000));
      tr.huntT = tNow;
      if (d < 900 && Math.abs(angDiff(toMe, s.ang)) < 0.35) tr.hunt = Math.min(1.5, tr.hunt + hdt);
      else tr.hunt = Math.max(0, tr.hunt - hdt * 0.6);
      const hunter = tr.hunt > 0.28;
      const sw = clampAbs(angDiff(toMe, s.ang), CFG.HEAD_SWERVE);
      const canBoost = len > CFG.ENEMY_BOOST_MIN_LEN && ev < CFG.NORMAL_V * 1.5 && d < CFG.ENEMY_BOOST_RANGE;
      const angs = leadAngs(s, dx, dy, st, sw);
      if (Math.abs(tr.om) > 0.3) angs.push(s.ang + clampAbs(tr.om * 0.5, 1));   // where its current turn takes it
      st.enemies.push({
        id: s.id, x: dx, y: dy, d, ang: s.ang, ca: Math.cos(s.ang), sa: Math.sin(s.ang), om: tr.om,
        w: (s.sc || 1) * 29, len, v: ev, vr: canBoost ? ev * CFG.ENEMY_BOOST_ASSUME : ev, pts,
        fast: ev > CFG.NORMAL_V * 1.5,                                // boosting right now
        near: pts.filter((p) => p[0] * p[0] + p[1] * p[1] < nr2),   // points a normal-range path can reach
        far: pts.filter((p) => p[0] * p[0] + p[1] * p[1] < far2),   // for ESCAPE's longer look
        angs, reach: d < CFG.REACH_RANGE, hunter,
        turn: CFG.TURN_RATE / Math.sqrt(Math.max(1, s.sc || 1)),
      });
    }
    if (++trackPrune % 300 === 0) for (const [id, tr] of tracks) if (tNow - tr.seen > 5000) tracks.delete(id);
    return st;
  }

  // ---------------- per-heading safety ----------------
  // Spatial grid of enemy body points, so each simulated step checks only nearby cells.
  // Each entry: x, y, squared collision radius, time the point disappears (tail timing).
  function buildGrid(st, margin, set, look) {
    let cs = 40;
    for (const e of st.enemies) cs = Math.max(cs, (st.w + e.w) / 2 + margin + CFG.BIG_MARGIN);
    const cells = new Map();
    for (const e of st.enemies) {
      const R = (st.w + e.w) / 2 + margin + (e.len > st.len * 2 ? CFG.BIG_MARGIN : 0), R2 = R * R;   // keep away from much bigger snakes (they coil small ones)
      for (const p of e[set]) {
        const k = (Math.floor(p[0] / cs) + 32768) * 65536 + Math.floor(p[1] / cs) + 32768;
        let c = cells.get(k);
        if (!c) cells.set(k, (c = []));
        c.push(p[0], p[1], R2, p[2]);
      }
    }
    const heads = [];
    for (const e of st.enemies) {
      const RT = (st.w + e.w) / 2 + margin, RH = RT + margin * 1.5;
      if (e.d > look + Math.max(e.v, e.vr) * CFG.HEAD_HORIZON + RH) continue;
      heads.push({ e, RH, RH2: RH * RH, RT2: RT * RT, ac: e.angs.map((a) => Math.cos(a)), as: e.angs.map((a) => Math.sin(a)) });
    }
    return { cs, cells, heads };
  }

  function gridHit(cells, cs, x, y, t) {
    const ix = Math.floor(x / cs), iy = Math.floor(y / cs);
    for (let gx = ix - 1; gx <= ix + 1; gx++) {
      for (let gy = iy - 1; gy <= iy + 1; gy++) {
        const c = cells.get((gx + 32768) * 65536 + gy + 32768);
        if (!c) continue;
        for (let j = 0; j < c.length; j += 4) {
          if (t < c[j + 3] && (c[j] - x) ** 2 + (c[j + 1] - y) ** 2 < c[j + 2]) return true;
        }
      }
    }
    return false;
  }

  // Can an enemy head (or the body it leaves behind) be at (x, y) at time t?
  // softId: the snake we are attacking; its "could turn and reach" zone is where we want to be, so only
  // its straight-ahead head and trail are checked.
  function headHit(hl, x, y, t, softId) {
    for (const h of hl) {
      const e = h.e, rx = x - e.x, ry = y - e.y, d2 = rx * rx + ry * ry;
      if (d2 > (Math.max(e.v, e.vr) * t + h.RH) ** 2) continue;
      if (e.reach && e.id !== softId) {   // close heads: any point they can turn to and reach after reacting
        const dist = Math.sqrt(d2) - h.RH, te = t - CFG.REACT;
        if (dist <= 0 || (te > 0 && dist <= e.vr * (te - Math.abs(angDiff(Math.atan2(ry, rx), e.ang)) / e.turn))) return true;
      }
      const ev = e.v * t;
      for (let q = 0; q < h.ac.length; q++) {
        const cq = h.ac[q], sq = h.as[q];
        if (CFG.TRAIL) {   // the stretch its head crosses before t is body by then
          const proj = rx * cq + ry * sq;
          if (proj > 0 && proj < ev - e.w) {
            const ox = rx - cq * proj, oy = ry - sq * proj;
            if (ox * ox + oy * oy < h.RT2) return true;
          }
        }
        const hx = rx - cq * ev, hy = ry - sq * ev;
        if (hx * hx + hy * hy < h.RH2) return true;
      }
    }
    return false;
  }

  // Simulates the real path: the snake turns toward theta at its max turn rate (an arc, not an instant
  // pivot; the first LATENCY seconds still follow the previous command), then goes straight.
  // clear: path length we can travel before touching a body or the edge
  // headT: earliest time an enemy head (or its fresh trail) may meet us on that path (Infinity if none)
  function analyseHeading(theta, st, margin, v = st.v, lookMult = 1, softId = null) {
    const look = Math.max(CFG.MIN_LOOK, st.v * CFG.LOOK_TIME) * lookMult;
    const dt = 0.05, steps = Math.ceil(look / (v * dt));
    const turn = (CFG.TURN_RATE / Math.sqrt(Math.max(1, st.sc))) * dt;
    const g = st.grd, rEdge = g * 0.98 - st.w, ox = st.x - g, oy = st.y - g;
    const set = lookMult > 1 ? 'far' : 'near';
    const gs = st._grids || (st._grids = {}), gk = set + margin;
    const G = gs[gk] || (gs[gk] = buildGrid(st, margin, set, look));
    let x = 0, y = 0, a = st.ang, clear = look, headT = Infinity;
    for (let i = 1; i <= steps; i++) {
      const t = i * dt;
      a += clampAbs(angDiff(t < CFG.LATENCY && lastTheta !== null ? lastTheta : theta, a), turn);
      x += Math.cos(a) * v * dt;
      y += Math.sin(a) * v * dt;
      if ((ox + x) ** 2 + (oy + y) ** 2 > rEdge * rEdge || gridHit(G.cells, G.cs, x, y, t)) {
        clear = Math.max(0, (i - 1) * v * dt);
        break;
      }
      if (headT === Infinity && t <= CFG.HEAD_HORIZON && headHit(G.heads, x, y, t, softId)) headT = t;
    }
    return { clear, look, headT };
  }

  // ---------------- objectives ----------------
  function foodScore(theta, st) {
    if (!st._fw) {
      const fw = (st._fw = []);
      for (const [dx, dy, sz] of st.foods) {
        const dist = Math.hypot(dx, dy) + 1, tMe = dist / st.v;
        let w = sz / dist ** 1.1;
        for (const e of st.enemies) {
          const ex = dx - e.x, ey = dy - e.y, dE = Math.hypot(ex, ey);
          if (dE < CFG.FOOD_NEAR_HEAD) { w *= sz >= CFG.FEED_BIG_SZ ? 0.6 : 0.25; break; }
          if (CFG.FOOD_RIVAL && dE < 700 && dE / e.v < tMe * CFG.FOOD_RIVAL_RATIO && ex * e.ca + ey * e.sa > 0.5 * dE) { w *= 0.4; break; }
        }
        fw.push(dx / dist, dy / dist, w);
      }
    }
    const cx = Math.cos(theta), cy = Math.sin(theta), fw = st._fw;
    let s = 0;
    for (let i = 0; i < fw.length; i += 3) {
      const al = fw[i] * cx + fw[i + 1] * cy;
      if (al <= 0.2) continue;
      const a2 = al * al;
      s += fw[i + 2] * a2 * a2;
    }
    return s * 120;
  }

  // FEAST: densest cluster of big pellets (dead-snake remains), value per distance
  // Food route planner: sum food value on a coarse grid (remains weigh more), then pick the spot whose
  // two-stop route (spot, then the best spot after it) gives the most food per second of travel.
  // Spots an enemy head reaches first, or that sit next to an enemy head, are discounted.
  function foodPlan(st, g) {
    const CS = CFG.PLAN_CELL, cells = new Map();
    for (const [dx, dy, sz] of st.foods) {
      const w = sz >= CFG.FEED_BIG_SZ ? sz * CFG.REMAINS_MULT : sz;
      const k = (Math.floor(dx / CS) + 512) * 1024 + Math.floor(dy / CS) + 512;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { v: 0, x: 0, y: 0 }));
      c.v += w; c.x += dx * w; c.y += dy * w;
    }
    const myTurn = CFG.TURN_RATE / Math.sqrt(Math.max(1, st.sc));
    const spots = [];
    for (const c of cells.values()) {
      if (c.v < 15) continue;
      const x = c.x / c.v, y = c.y / c.v, dist = Math.hypot(x, y);
      const t = dist / st.v + Math.abs(angDiff(Math.atan2(y, x), st.ang)) / myTurn;
      let v = c.v;
      for (const e of st.enemies) {
        const ex = x - e.x, ey = y - e.y, dE = Math.hypot(ex, ey);
        if (dE < CFG.FOOD_NEAR_HEAD) { v *= 0.35; break; }
        if (dE < 700 && dE / e.v < t * CFG.FOOD_RIVAL_RATIO && ex * e.ca + ey * e.sa > 0.5 * dE) { v *= 0.4; break; }
      }
      spots.push({ x, y, v, t });
    }
    if (!spots.length) return null;
    spots.sort((a, b) => b.v - a.v);
    const top = spots.slice(0, 24);
    let best = null;
    for (const a of top) {
      let next = 0;
      for (const b of top) {
        if (b === a) continue;
        const tab = Math.hypot(b.x - a.x, b.y - a.y) / st.v;
        next = Math.max(next, (b.v * 0.7) / (tab + 0.5));
      }
      const score = (a.v * (0.8 + 0.4 * g)) / (a.t + 0.3) + next * 0.5;
      if (!best || score > best.score) best = { x: a.x, y: a.y, v: a.v, score };
    }
    return best;
  }

  function findFeast(st, g) {
    const feastMin = CFG.FEAST_MIN * (1.4 - g);
    const big = [];
    for (const f of st.foods) if (f[2] >= CFG.FEED_BIG_SZ) big.push(f);
    if (big.length < 3) return null;
    const r2 = CFG.FEAST_CLUSTER_R ** 2, step = Math.max(1, Math.floor(big.length / 60));
    let best = null;
    for (let i = 0; i < big.length; i += step) {
      const sx = big[i][0], sy = big[i][1];
      let v = 0, cx = 0, cy = 0;
      for (const [x, y, sz] of big) if ((x - sx) ** 2 + (y - sy) ** 2 < r2) { v += sz; cx += x * sz; cy += y * sz; }
      if (v < feastMin) continue;
      cx /= v; cy /= v;
      const dist = Math.hypot(cx, cy);
      if (v < feastMin + dist * CFG.FEAST_PER_DIST) continue;
      let rival = false;   // another head already on it, or getting there first
      for (const e of st.enemies) {
        const ex = cx - e.x, ey = cy - e.y, dE = Math.hypot(ex, ey);
        if (dE < CFG.FEAST_RIVAL_R ||
            (CFG.FOOD_RIVAL && dE < 700 && dE / e.v < (dist / st.v) * 0.9 && ex * e.ca + ey * e.sa > 0.5 * dE)) { rival = true; break; }
      }
      if (rival) continue;
      if (st.len < CFG.FEAST_SAFE_LEN) {   // small snakes only eat remains with no bodies around them
        let crowded = false;
        for (const e of st.enemies) {
          for (const p of e.near) if ((p[0] - cx) ** 2 + (p[1] - cy) ** 2 < 40000) { crowded = true; break; }
          if (crowded) break;
        }
        if (crowded) continue;
      }
      const score = v / (dist + 200);
      if (!best || score > best.score) best = { x: cx, y: cy, dist, v, score };
    }
    return best;
  }

  // ---------------- intent planner (SlitherMind 2.1) ----------------
  // New decision core: choose an intent with commitment, filter headings for hard safety, then steer.
  // Attack planner: test several crossing points on the target's forecast path, estimate arrival from the
  // turn arc + latency, and keep the target while a safe line exists. No old weighted safety score.
  let attackOrder = null;     // { targetId, side, until, since, pressSince, strat }: current attack commitment
  let lastAbort = null;       // { targetId, reason, at }: shown in slitherMind.state
  const skipUntil = new Map(); // target id -> time: snake that just escaped an attack, leave it alone briefly
  let evadeHoldUntil = 0;     // short hold so EVADE does not flip to FEED every tick
  let attackCooldownUntil = 0; // short pause after an aborted attack before starting a fresh one
  const aggression = (g) => { const a = Math.max(0, Math.min(1, g)); return a * a * (3 - 2 * a); };
  const heat = (aggro) => Math.max(0, Math.min(1, (aggro - 0.55) / 0.45));   // extra drive above Hunter +, zero for Safe/Balanced

  function forecastHead(e) {
    const out = [], step = 0.08;
    let x = e.x, y = e.y, a = e.ang;
    for (let i = 1; i <= 19; i++) {
      const t = i * step;
      a += e.om * Math.exp(-t / 0.7) * step;
      x += Math.cos(a) * e.v * step; y += Math.sin(a) * e.v * step;
      out.push({ t, x, y, a });
    }
    return out;
  }

  function killOdds(st, e, px, py, rush) {
    let p = 0.95;
    p *= 1 - 0.35 * Math.min(1, Math.abs(e.om) / 1.8);      // turning targets are harder to pin down
    if (e.fast) p = Math.min(1, p + 0.03);                  // boosting targets run straight
    const ratio = e.len / Math.max(1, st.len);
    if (ratio > 1) p /= 1 + 0.7 * (ratio - 1);              // bigger snakes are riskier to cut
    for (const o of st.enemies) {
      if (o === e) continue;
      if ((o.x - px) ** 2 + (o.y - py) ** 2 < 330 ** 2) p *= o.hunter ? 0.55 : 0.72;   // another head near the point
    }
    p *= 1 - 0.22 * Math.min(1, rush);                      // arriving at the last moment is less reliable
    return Math.max(0.04, p);
  }

  // Soften the target's turn zone only when it is not steering at us from close range; otherwise it can easily
  // turn into the cut. This is the difference between a clean interception and a head-on crash.
  function attackSoftId(st, e) {
    const aimingAtUs = Math.abs(angDiff(Math.atan2(-e.y, -e.x), e.ang)) < 0.75;
    if ((e.hunter || aimingAtUs) && e.d < 430) return null;
    return e.id;
  }

  function ringOption(e, base, sideHint) {
    const { st, g, aggro, analyseAt, myTurn } = base;
    if (st.len < CFG.ENCIRCLE_MIN_LEN * (1.3 - 0.75 * g) || st.len < e.len * CFG.ENCIRCLE_SIZE_RATIO || e.d > 560) return null;
    const soft = attackSoftId(st, e);
    const r = Math.max(112, e.w * 2 + st.w * 1.5);
    if (st.len * 42 * 0.85 < TAU * r) return null;          // body too short to close the ring
    const cx = e.x + e.ca * e.v * 0.32, cy = e.y + e.sa * e.v * 0.32;
    const d = Math.hypot(cx, cy), phi = Math.atan2(cy, cx);
    const side = sideHint || (angDiff(st.ang, phi) >= 0 ? 1 : -1);
    const aim = phi + side * (Math.PI / 2 - 0.9 * clampAbs((d - r) / r, 1));   // tangent, bent inward from outside
    const turnNeed = Math.abs(angDiff(aim, st.ang));
    const a = analyseAt(aim, st.v, 1, soft);
    const need = Math.max(st.w + st.v * 0.25, Math.min(d, a.look) * (0.95 - 0.25 * aggro));
    if (a.clear < need || a.headT < 0.55 - 0.2 * aggro) return null;
    const eta = d / st.v + (turnNeed / myTurn) * 0.45 + CFG.LATENCY;
    return { aim, boost: false, strat: 'ENCIRCLE', side, eta, targetId: e.id,
      value: ((e.len + 18) * killOdds(st, e, cx, cy, 0.2) / (eta + 0.9)) * 1.25 };
  }

  function cutOption(e, forecast, base) {
    const { st, aggro, analyseAt, myTurn, canBoost, vBoost, boostTurnMax, margin } = base;
    const soft = attackSoftId(st, e);
    const hot = heat(aggro);
    let best = null;
    const lead = e.w + st.w * 0.5 + 30 + 16 * aggro;        // crossing point ahead of the target's nose
    const clearFrac = 0.98 - 0.28 * aggro - 0.04 * hot;
    const headPad = 0.22 - 0.14 * aggro - 0.02 * hot;
    const maxTurn = 1.55 + 0.95 * aggro + 0.08 * hot;
    const timing = 0.60 + 0.45 * aggro + 0.10 * ((Math.max(0, aggro - 0.5) / 0.5) ** 2) + 0.03 * hot;
    for (const f of forecast) {
      const px = f.x + Math.cos(f.a) * lead, py = f.y + Math.sin(f.a) * lead;
      const dP = Math.hypot(px, py), aim = Math.atan2(py, px);
      const turnNeed = Math.abs(angDiff(aim, st.ang));
      if (turnNeed > maxTurn) continue;                     // no U-turn attacks
      const turnCost = (turnNeed / myTurn) * 0.45 + CFG.LATENCY;
      const deadline = f.t * timing;                        // arrive with a head start; more aggression allows a later cut
      if (deadline < turnCost + 0.1) continue;
      const tCruise = dP / st.v + turnCost;
      const tBoost = canBoost && turnNeed <= boostTurnMax ? dP / vBoost + turnCost : Infinity;
      let boost = false, eta = tCruise;
      if (tCruise > deadline) {
        if (tBoost <= deadline) { boost = true; eta = tBoost; } else continue;
      } else if (tBoost <= deadline && tCruise > deadline * (0.86 - 0.3 * aggro)) {
        boost = true; eta = tBoost;
      }
      let a = analyseAt(aim, boost ? vBoost : st.v, 1, soft);
      const needFor = (look) => Math.max(st.w + st.v * 0.22, Math.min(dP, look) * clearFrac);
      if ((a.clear < needFor(a.look) || a.headT < eta + headPad) && boost && tCruise <= deadline) {
        boost = false; eta = tCruise;                       // proactive boost line blocked: take the safe cruise line
        a = analyseAt(aim, st.v, 1, soft);
      }
      if (a.clear < needFor(a.look) || a.headT < eta + headPad) continue;
      const rush = Math.max(0, Math.min(1, eta / Math.max(deadline, 0.05)));
      const value = ((e.len + 16) * killOdds(st, e, px, py, rush)) / (eta + 0.35);
      if (!best || value > best.value) best = { aim, boost, strat: f.t <= 0.45 ? 'CUT' : 'INTERCEPT', eta, targetId: e.id, value };
    }
    return best;
  }

  function pressureOption(e, forecast, base, sideHint) {
    const { st, aggro, analyseAt, canBoost, vBoost, myTurn, boostTurnMax } = base;
    if (aggro < 0.38) return null;                          // only Hunter and higher press an attack
    if (e.len > st.len * (1.05 + 0.55 * aggro + 0.15 * heat(aggro))) return null;  // do not stalk a much bigger snake
    const d0 = Math.hypot(e.x, e.y);
    if (d0 > Math.min(base.reach, 540 + 140 * aggro)) return null;   // start pressure only at close range
    const tp = Math.min(1.0, Math.max(0.4, d0 / (st.v * 1.25)));
    const f = forecast[Math.min(forecast.length - 1, Math.max(0, Math.round(tp / 0.08) - 1))];
    const bearingFromTarget = angDiff(Math.atan2(-e.y, -e.x), f.a);
    const side = sideHint || (bearingFromTarget >= 0 ? 1 : -1);
    const wide = (st.w + e.w) * 0.5 + 74 + 44 * (1 - aggro);
    const ahead = e.w * 0.5 + 18;
    const px = f.x + Math.cos(f.a) * ahead - Math.sin(f.a) * side * wide;
    const py = f.y + Math.sin(f.a) * ahead + Math.cos(f.a) * side * wide;
    const dP = Math.hypot(px, py), aim = Math.atan2(py, px);
    if (dP > st.v * 1.5 + 180) return null;                 // pressure point too far to reach while it matters
    const turnNeed = Math.abs(angDiff(aim, st.ang));
    if (turnNeed > 2.15 + 0.4 * aggro) return null;
    const turnCost = (turnNeed / myTurn) * 0.45 + CFG.LATENCY;
    const tCruise = dP / st.v + turnCost;
    const maxArrive = tp + 0.55;
    if (tCruise > maxArrive + 0.6) return null;
    let boost = false, eta = tCruise;
    if (canBoost && turnNeed <= boostTurnMax && (tCruise > maxArrive * 0.85 || (aggro > 0.6 && tCruise > tp * 0.7))) {
      boost = true; eta = dP / vBoost + turnCost;
    }
    const soft = attackSoftId(st, e);
    let a = analyseAt(aim, boost ? vBoost : st.v, 1, soft);
    const needFor = (look) => Math.max(st.w + st.v * 0.15, Math.min(dP, look) * (0.93 - 0.25 * aggro));
    if ((a.clear < needFor(a.look) || a.headT < eta + 0.12) && boost) {   // boost line blocked: approach at cruise speed
      boost = false; eta = tCruise;
      a = analyseAt(aim, st.v, 1, soft);
    }
    if (a.clear < needFor(a.look) || a.headT < eta + 0.12) return null;
    const value = ((e.len + 10) * killOdds(st, e, px, py, 0.5) / (eta + 0.55)) * (0.42 + 0.35 * aggro);
    return { aim, boost, strat: 'STALK', side, eta, targetId: e.id, value };
  }

  // Keep a committed attack alive when the exact cut is blocked for a moment: hold the target's flank
  // at cruise speed on a safe heading instead of flipping to EVADE/FEED on every tick.
  function holdOption(e, forecast, base, side) {
    const { st, analyseAt, myTurn } = base;
    const d0 = Math.hypot(e.x, e.y);
    if (d0 < 250) return null;
    const atOurHead = Math.abs(angDiff(Math.atan2(-e.y, -e.x), e.ang));
    if (d0 < 400 && atOurHead < 0.65) return null;               // it could turn straight into us
    const tp = Math.min(0.9, Math.max(0.3, d0 / (st.v * 1.3)));
    const fi = Math.min(forecast.length - 1, Math.max(0, Math.round(tp / 0.08) - 1));
    const f = forecast[fi];
    const wide = (st.w + e.w) * 0.5 + 78;
    const px = f.x - Math.sin(f.a) * side * wide, py = f.y + Math.cos(f.a) * side * wide;
    const want = Math.atan2(py, px), dP = Math.hypot(px, py);
    const turnCost = (Math.abs(angDiff(want, st.ang)) / myTurn) * 0.45 + CFG.LATENCY;
    const need = Math.max(st.w + st.v * 0.15, Math.min(dP, 360) * 0.78);
    let aim = null, bs = -Infinity;
    for (let k = -5; k <= 5; k++) {
      const th = want + k * 0.28;
      const a = analyseAt(th, st.v, 1, null);
      if (a.clear < need || a.headT < 0.3) continue;
      const s = Math.cos(angDiff(th, want)) - 0.18 * Math.abs(angDiff(th, st.ang)) + 0.15 * (a.clear / a.look);
      if (s > bs) { bs = s; aim = th; }
    }
    if (aim === null) return null;
    return { aim, boost: false, strat: 'STALK', side, eta: dP / st.v + turnCost, targetId: e.id, value: 0 };
  }

  function planAttack(st, ctx) {
    const { g, aggro, now, reach, sizeMax, lockMs, canBoost, vBoost, myTurn, boostTurnMax, margin, analyseAt, holdBack } = ctx;
    const hot = heat(aggro);
    if (CFG.ATTACK_RANGE <= 0) {
      if (attackOrder) { lastAbort = { targetId: attackOrder.targetId, reason: 'disabled', at: now }; attackOrder = null; }
      return null;
    }
    const base = { st, g, aggro, reach, analyseAt, margin, canBoost, vBoost, myTurn, boostTurnMax };
    const evaluate = (e, sideHint) => {
      // Never start a cut on a close snake that is pointing straight at our head: that is a head-on duel.
      const atOurHead = Math.abs(angDiff(Math.atan2(-e.y, -e.x), e.ang));
      if (e.d < 340 && atOurHead < 0.5) return null;
      // A close, sharply turning snake can also pivot into the cut.
      if (e.d < 280 && Math.abs(e.om) > 1.1 && atOurHead < 0.9) return null;
      const forecast = forecastHead(e);
      let best = ringOption(e, base, sideHint);
      const cut = cutOption(e, forecast, base);
      if (cut && (!best || cut.value > best.value)) best = cut;
      const press = pressureOption(e, forecast, base, sideHint);
      if (press && (!best || press.value > best.value)) best = press;
      return best;
    };
    const lock = attackOrder;
    if (lock) {
      const e = st.enemies.find((x) => x.id === lock.targetId);
      if (!e) { lastAbort = { targetId: lock.targetId, reason: 'target_lost', at: now }; attackOrder = null; }
      else if (e.len > st.len * sizeMax * 1.08) { lastAbort = { targetId: e.id, reason: 'too_big', at: now }; attackOrder = null; }
      else if (e.d > reach * 1.55) { lastAbort = { targetId: e.id, reason: 'out_of_range', at: now }; attackOrder = null; }
      else if (now > lock.until) { lastAbort = { targetId: e.id, reason: 'expired', at: now }; attackOrder = null; }
      else if (now - lock.since > lockMs * (2.0 + 0.6 * aggro)) {   // long chase did not turn into a kill
        lastAbort = { targetId: e.id, reason: 'too_long', at: now };
        skipUntil.set(e.id, now + 5000 - 600 * hot); attackOrder = null;
      }
      else {
        const opt = evaluate(e, lock.side);
        if (opt) {
          if (opt.strat === 'STALK') {
            if (!lock.pressSince) lock.pressSince = now;
            if (now - lock.pressSince > 700 + 500 * aggro) {   // no cut after pressing: leave this target for a while
              lastAbort = { targetId: e.id, reason: 'no_cut', at: now };
              skipUntil.set(e.id, now + 4000 - 600 * hot); attackOrder = null;
            } else {
              lock.until = now + 350;
              lock.strat = opt.strat; if (opt.side) lock.side = opt.side;
              return opt;
            }
          } else {
            lock.pressSince = 0;
            lock.until = now + lockMs;
            lock.strat = opt.strat; if (opt.side) lock.side = opt.side;
            return opt;
          }
        } else {
          // The cut line broke. Hunter+ may hold the flank briefly (safe line, not closing) before aborting once.
          const hold = aggro >= 0.5 && !holdBack ? holdOption(e, forecastHead(e), base, lock.side) : null;
          const grace = now - lock.since <= lockMs * (0.9 + 0.7 * aggro);
          if (hold) {
            if (!lock.pressSince) lock.pressSince = now;
            if (grace && now - lock.pressSince <= 650 + 450 * aggro) {
              lock.until = now + 350;
              lock.strat = 'STALK'; if (hold.side) lock.side = hold.side;
              return hold;
            }
            lastAbort = { targetId: e.id, reason: 'no_cut', at: now };
            skipUntil.set(e.id, now + 4000 - 600 * hot);   // no cut after pressing: leave this target for a while
          } else {
            lastAbort = { targetId: e.id, reason: 'no_safe_line', at: now };
            skipUntil.set(e.id, now + 2500 - 600 * hot);   // one clean break instead of attack/evade flicker
          }
          attackOrder = null;
        }
      }
    }
    let best = null;
    const bigLimit = st.len * (1.15 + 0.85 * aggro + 0.15 * hot);
    const bigRange = 650 + 150 * hot;
    for (const e of st.enemies) {
      if (e.d > reach * 1.25 || e.len > st.len * sizeMax) continue;
      if ((skipUntil.get(e.id) || 0) > now) continue;
      if (e.len > bigLimit && e.d > bigRange) continue;     // much bigger snakes only at closer range
      const opt = evaluate(e, null);
      if (!opt) continue;
      if (!best || opt.value > best.value) best = opt;
    }
    if (!best) return null;
    attackOrder = { targetId: best.targetId, side: best.side || 1, strat: best.strat,
      until: best.strat === 'STALK' ? now + 350 : now + lockMs, since: now, pressSince: best.strat === 'STALK' ? now : 0 };
    return best;
  }

  // Survey bodies and heads around us: coverage, wrap, narrowing gap, free arc.
  function surveyThreats(st, now, freeFrac) {
    const BINS = 36, encR = 450 + st.w * 4, encR2 = encR * encR;
    const bins = new Uint8Array(BINS);
    let wrap = 0, gapMin = Infinity, near = null, nearD = Infinity, hunters = 0;
    for (const e of st.enemies) {
      const sideDist = e.d - (st.w + e.w) / 2;
      if (e.hunter) hunters++;
      if (sideDist < nearD) { nearD = sideDist; near = e; }
      const own = new Uint8Array(BINS);
      for (const p of e.pts) {
        const d2 = p[0] * p[0] + p[1] * p[1];
        if (d2 < encR2) {
          const bin = Math.floor(((Math.atan2(p[1], p[0]) + Math.PI) / TAU) * BINS) % BINS;
          bins[bin] = 1; own[bin] = 1;
        }
        const gap = Math.sqrt(d2) - (st.w + e.w) / 2;
        if (gap < gapMin) gapMin = gap;
      }
      let c = 0;
      for (let i = 0; i < BINS; i++) c += own[i];
      if (c / BINS > wrap) wrap = c / BINS;
    }
    let covered = 0;
    for (let i = 0; i < BINS; i++) covered += bins[i];
    const cover = covered / BINS;
    let arcLen = 0, arcStart = 0;
    for (let run = 0, start = 0, i = 0; i < BINS * 2; i++) {
      if (!bins[i % BINS]) {
        if (!run) start = i;
        run++;
        if (run > arcLen && run <= BINS) { arcLen = run; arcStart = start; }
      } else run = 0;
    }
    const gapAng = ((arcStart + arcLen / 2) / BINS) * TAU - Math.PI;
    nbHist.push([now, gapMin]);
    while (nbHist.length && now - nbHist[0][0] > 300) nbHist.shift();
    const closing = nbHist.length > 2 && gapMin < 260 &&
      (nbHist[0][1] - gapMin) / ((now - nbHist[0][0]) / 1000 + 1e-3) > st.v * 0.6;
    const enclosed = (cover >= CFG.ENCLOSE_COVER && (freeFrac < 0.35 || closing)) ||
      (wrap >= CFG.WRAP_COVER && cover >= CFG.WRAP_COVER);
    return { cover, wrap, closing, enclosed, hunters, gapLen: arcLen, gapAng, near, nearD, gapMin };
  }

  // Boost is the last step: only when lined up and the path is clear at boost speed.
  function boostOK(theta, st, margin, softId, urgent, closing, analyseAt) {
    if (Math.abs(angDiff(theta, st.ang)) > (urgent ? CFG.URGENT_MAX_TURN : CFG.BOOST_MAX_TURN)) return false;
    const vb = st.v * CFG.BOOST_SPEED_MULT;
    const fast = analyseAt(theta, vb, 1, softId);
    if (urgent) {
      const slow = analyseAt(theta, st.v, 1, softId);
      return fast.clear >= st.w * (closing ? 0.9 : 1.5) && (fast.headT >= 0.3 || fast.headT >= slow.headT);
    }
    return fast.clear >= Math.min(fast.look, vb * 0.45) && fast.headT >= 0.4;
  }

  // ---------------- decision ----------------
  const marginFor = (st) => CFG.MARGIN + Math.min(40, st.len / 40) + (performance.now() - lastStallAt < 15000 ? CFG.LAG_MARGIN : 0);

  function decide(st) {
    const now = performance.now();
    const margin = marginFor(st);
    const g = Math.max(0, Math.min(1, CFG.GREED));
    const aggro = aggression(g);
    const cache = new Map();
    const analyseAt = (theta, v = st.v, lookMult = 1, softId = null) => {
      const key = Math.round(theta * 1000) + ':' + Math.round(v) + ':' + lookMult + ':' + softId;
      let res = cache.get(key);
      if (!res) cache.set(key, (res = analyseHeading(theta, st, margin, v, lookMult, softId)));
      return res;
    };
    const stick = (theta) => (lastTheta === null ? 0 : Math.cos(angDiff(theta, lastTheta)));
    const turnTo = (theta) => Math.abs(angDiff(theta, st.ang));

    // 1. sample headings in world coordinates and filter for hard safety
    const minClear = st.w + st.v * 0.35;
    const NH = costEma > 14 ? 24 : costEma > 8 || st.enemies.length > 8 ? 32 : CFG.HEADINGS;
    const choices = [], safe = [];
    let freeDir = 0;
    for (let i = 0; i < NH; i++) {
      const theta = -Math.PI + (i * TAU) / NH;
      const a = analyseAt(theta);
      const ok = a.clear >= minClear && a.headT > 0.45;
      const open = a.clear >= a.look * 0.6 && a.headT === Infinity;
      if (open) freeDir++;
      const risk = (a.clear < a.look ? (1 - a.clear / a.look) * 3 : 0) + (a.headT < 2 ? 2 - Math.min(2, a.headT) : 0);
      const item = { theta, a, ok, open, risk };
      choices.push(item);
      if (ok) safe.push(item);
    }
    const freeFrac = freeDir / NH;
    const cur = analyseAt(st.ang);

    // 2. survey surroundings
    const S = surveyThreats(st, now, freeFrac);
    const { cover, wrap, closing, enclosed, hunters, gapLen, gapAng, near, nearD } = S;
    const shadowed = !!near && nearD < CFG.SHADOW_DIST * (1 - 0.28 * aggro - 0.04 * heat(aggro)) * (near.hunter ? 1.3 : 1);
    const awayAng = near ? Math.atan2(-near.y, -near.x) : 0;
    const pressure = (theta) => {
      let p = 0;
      for (const e of st.enemies) {
        if (e.d > 460) continue;
        const al = Math.cos(angDiff(theta, Math.atan2(e.y, e.x)));
        if (al > 0) p += (e.hunter ? 1.55 : 1) * 1.15 * (1 - e.d / 460) * al * al;
      }
      return p;
    };
    const baseInfo = { freeFrac, cover, wrap, closing, enclosed, hunters };
    const emit = (d) => {
      const ab = lastAbort && now - lastAbort.at < 1800 ? lastAbort : null;
      const tid = d.targetId != null ? d.targetId : (attackOrder ? attackOrder.targetId : (ab ? ab.targetId : null));
      const fresh = ab && (d.mode !== 'ATTACK' || ab.at === now);
      return { ...d, ...baseInfo, intent: d.intent || d.mode, targetId: tid, abort: fresh ? ab.reason : null };
    };

    // 3. enclosed -> escape through the widest long-range gap
    if (enclosed) {
      let best = null, bs = -Infinity;
      for (const h of choices) {
        const far = analyseAt(h.theta, st.v, CFG.ESCAPE_LOOK_MULT);
        const gapPull = gapLen > 0 && gapLen < 36 ? 0.65 * Math.cos(angDiff(h.theta, gapAng)) : 0;
        const headGap = h.a.headT === Infinity ? 4 : h.a.headT;
        const s = (far.clear / far.look) * 2 + 0.35 * (h.a.clear / h.a.look) + gapPull
          - 0.5 / Math.max(0.1, headGap - 0.3) - pressure(h.theta) - 0.08 * turnTo(h.theta) + 0.4 * stick(h.theta);
        if (s > bs) { bs = s; best = h; }
      }
      if (best) {
        const boost = st.len > CFG.ESCAPE_BOOST_MIN_LEN && boostOK(best.theta, st, margin, null, true, closing, analyseAt);
        return emit({ theta: best.theta, boost, mode: 'ESCAPE', intent: 'ESCAPE' });
      }
    }

    // 4. nothing safe -> PANIC: take the least risky heading
    if (!safe.length) {
      let best = choices[0], bs = -Infinity;
      for (const h of choices) {
        const s = -h.risk + 0.3 * stick(h.theta);
        if (s > bs) { bs = s; best = h; }
      }
      const boost = st.len > CFG.ESCAPE_BOOST_MIN_LEN && boostOK(best.theta, st, margin, null, true, closing, analyseAt);
      return emit({ theta: best.theta, boost, mode: 'PANIC', intent: 'PANIC' });
    }

    // 5. chased in tight space -> COIL while the turn stays open
    if (st.len >= CFG.COIL_MIN_LEN && !enclosed && !closing && (freeFrac < CFG.COIL_FREE_FRAC || now < coilUntil)) {
      if (now >= coilUntil) {
        let left = 0, right = 0;
        for (const h of safe) {
          const rel = angDiff(h.theta, st.ang);
          const gain = h.a.clear / h.a.look + (h.a.headT === Infinity ? 0.4 : Math.min(0.4, h.a.headT / 3));
          if (rel > 0) right += gain; else left += gain;
        }
        coilSide = right >= left ? 1 : -1;
        coilUntil = now + 900;
      }
      const theta = st.ang + coilSide * 1.4;
      const a = analyseAt(theta);
      if (a.clear >= minClear * 1.5 && a.headT > 0.8) return emit({ theta, boost: false, mode: 'COIL', intent: 'COIL' });
      coilUntil = 0;
    }

    // 6. attack intent: committed target, pressure when no clean cut yet
    // Low aggression still holds back when the current course is threatened or a snake is already too close.
    const reach = CFG.ATTACK_RANGE * (0.72 + 0.88 * aggro);
    const sizeMax = CFG.ATTACK_MAX_SIZE_RATIO * (0.68 + 0.62 * aggro + 0.5 * aggro * aggro);
    const lockMs = (0.35 + 0.95 * aggro) * 1000;
    const hot = heat(aggro);
    const holdBack = closing || cur.clear < cur.look * (0.45 - 0.06 * hot) || cur.headT < 0.55 - 0.18 * aggro - 0.06 * hot || (shadowed && aggro < 0.45);
    const hadLock = !!attackOrder;
    const atk = (attackOrder || (!holdBack && now >= attackCooldownUntil)) ? planAttack(st, { g, aggro, now, margin, reach, sizeMax, lockMs, analyseAt, holdBack,
      canBoost: st.len > CFG.ATTACK_BOOST_MIN_LEN, vBoost: st.v * CFG.BOOST_SPEED_MULT,
      myTurn: CFG.TURN_RATE / Math.sqrt(Math.max(1, st.sc)), boostTurnMax: CFG.BOOST_MAX_TURN }) : null;
    if (!atk && hadLock && !attackOrder && lastAbort && lastAbort.at === now && aggro >= 0.5) attackCooldownUntil = now + 450 + 350 * aggro;
    if (atk) return emit({ theta: atk.aim, boost: atk.boost, mode: 'ATTACK', strat: atk.strat, targetId: atk.targetId, intent: 'ATTACK' });

    // 7. FEAST: remains pile (own safety checks; can run while a nearby head is still far enough)
    const currentDanger = cur.clear < cur.look * (0.5 - 0.06 * aggro) || cur.headT < 0.8 - 0.16 * aggro || closing || shadowed;
    const feast = findFeast(st, g);
    if (feast && !closing && cover < CFG.FEAST_MAX_COVER && now - lastStallAt > 15000) {
      const theta = Math.atan2(feast.y, feast.x);
      const a = analyseAt(theta);
      if (a.clear >= Math.min(feast.dist, a.look) * (lastMode === 'FEAST' ? 0.72 : 0.9) && a.headT > (currentDanger ? 0.8 : 0.5) &&
          (!shadowed || nearD > CFG.SHADOW_DIST * 0.55)) {
        let boost = st.len > CFG.FEAST_BOOST_MIN_LEN && feast.dist > CFG.FEAST_BOOST_DIST && feast.dist < CFG.FEAST_BOOST_MAX_DIST &&
          feast.v >= CFG.FEAST_BOOST_V * (1.4 - g) && a.headT === Infinity;
        if (boost) boost = boostOK(theta, st, margin, null, false, false, analyseAt);
        return emit({ theta, boost, mode: 'FEAST', fv: Math.round(feast.v), fd: Math.round(feast.dist), intent: 'FOOD' });
      }
    }

    // 8. protect the current course (near target itself no longer blocks an attack above)
    const stillTight = shadowed || closing || cur.headT < 1.0 || cur.clear < cur.look * 0.7;
    if (currentDanger || (now < evadeHoldUntil && near && stillTight)) {
      let best = null, bs = -Infinity;
      for (const h of safe) {
        const headGap = h.a.headT === Infinity ? 4 : h.a.headT;
        const s = 1.35 * (h.a.clear / h.a.look) + 0.35 * Math.min(1.5, headGap) / 1.5
          - 0.45 / Math.max(0.1, headGap - 0.3) + (shadowed ? 0.65 : 0.15) * Math.cos(angDiff(h.theta, awayAng))
          - pressure(h.theta) + 0.002 * foodScore(h.theta, st) + 0.2 * stick(h.theta) - 0.05 * turnTo(h.theta);
        if (s > bs) { bs = s; best = h; }
      }
      const urgent = cur.headT < 0.9 || cur.clear < st.v * 0.6 || closing || (near && nearD < CFG.SHADOW_DIST * (near.hunter ? 0.9 : 0.65));
      const boost = st.len > CFG.ESCAPE_BOOST_MIN_LEN && urgent && boostOK(best.theta, st, margin, null, true, closing, analyseAt);
      evadeHoldUntil = now + (200 - 70 * aggro);
      return emit({ theta: best.theta, boost, mode: 'EVADE', intent: 'EVADE' });
    }

    // 9. FEED: safe headings score food, route plan, room and a small turn cost
    const rC = Math.hypot(st.x - st.grd, st.y - st.grd);
    const outward = Math.atan2(st.y - st.grd, st.x - st.grd);
    const innerR = st.grd * CFG.CENTRE_AVOID_R;
    const plan = foodPlan(st, g);
    const planAng = plan ? Math.atan2(plan.y, plan.x) : 0;
    let best = null, bs = -Infinity;
    for (const h of safe) {
      const food = foodScore(h.theta, st);
      const planPull = plan ? Math.max(0, Math.cos(angDiff(h.theta, planAng))) : 0;
      const drift = rC < innerR ? Math.cos(angDiff(h.theta, outward)) * CFG.CENTRE_AVOID_W * (1 - rC / innerR) : 0;
      const caution = 5.6 - 1.9 * g;
      const safety = 1.15 * (h.a.clear / h.a.look) - (h.a.headT === Infinity ? 0 : 1.8 / (h.a.headT + 0.2));
      const s = food * (0.55 + g) + CFG.PLAN_W * (0.6 + g) * planPull + safety * caution
        - pressure(h.theta) + drift + 1.5 * stick(h.theta) - 0.7 * turnTo(h.theta);
      if (s > bs) { bs = s; best = h; }
    }
    let bigAhead = 0;
    const bx = Math.cos(best.theta), by = Math.sin(best.theta);
    for (const [dx, dy, sz] of st.foods) {
      const dist = Math.hypot(dx, dy), al = (dx * bx + dy * by) / (dist + 1);
      if (dist < 120 || dist > 420 || sz < CFG.FEED_BIG_SZ || al < 0.86) continue;
      bigAhead += sz;
    }
    let boost = st.len > CFG.FEED_BOOST_MIN_LEN && bigAhead >= CFG.FEED_BOOST_FOOD * (1.4 - g) && best.a.headT === Infinity;
    if (boost) boost = boostOK(best.theta, st, margin, null, false, false, analyseAt);
    return emit({ theta: best.theta, boost, mode: 'FEED', intent: 'FOOD' });
  }

  // How the last game ended, from the last tick before death.
  function deathCause(s) {
    if (!s) return 'unknown';
    if (s.lag) return 'lag';
    if (s.edge < 80) return 'edge';
    if (s.enclosed) return 'encircled';
    if (s.nh < 250 && s.nh - s.nb < 80) return 'cutoff';   // the closest thing was a head or right next to it
    return 'body';
  }

  const noop = function () {};
  let savedMouse = typeof W.onmousemove === 'function' ? W.onmousemove : null;
  const setMouse = (on) => {
    if (on) { if (W.onmousemove === noop) W.onmousemove = savedMouse; }
    else { if (typeof W.onmousemove === 'function' && W.onmousemove !== noop) savedMouse = W.onmousemove; W.onmousemove = noop; }
  };
  setMouse(false);

  // ---------------- stats ----------------
  // per-game results persist in localStorage so traces survive a reload / closed tab
  const LS_KEY = 'slitherMindStats', GAME_LIMIT = 40;
  const MODES = ['FEED', 'FEAST', 'EVADE', 'PANIC', 'ATTACK', 'COIL', 'ESCAPE'];
  const ABORT_REASONS = ['target_lost', 'too_big', 'out_of_range', 'expired', 'too_long', 'no_cut', 'no_safe_line', 'disabled', 'unknown'];
  const DEATH_CAUSES = ['lag', 'edge', 'encircled', 'cutoff', 'body', 'unknown'];
  const PRESET_NAMES = ['safe', 'balanced', 'hunter', 'farmer', 'custom', 'unknown'];
  const SETUP_NUM_KEYS = ['GREED', 'MARGIN', 'LOOK_TIME', 'HEAD_HORIZON', 'ENEMY_BOOST_ASSUME', 'ATTACK_RANGE', 'PLAN_W', 'REMAINS_MULT'];
  const dict = () => Object.create(null);
  const isPlainObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const numOk = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
  const numFinite = (v, maxAbs) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= maxAbs;
  const numOr0 = (v) => (numOk(v, 1e12) ? v : 0);
  function summarizeGames(list) {
    const games = Array.isArray(list) ? list.filter(isPlainObj) : [];
    if (!games.length) return null;
    const lens = games.map((g) => numOr0(g.len)).sort((a, b) => a - b);
    const total = games.length, sum = (fn) => games.reduce((a, g) => a + numOr0(fn(g)), 0);
    const causes = dict(), presets = dict(), aborts = dict(), modeMs = dict(), gainByMode = dict(), killsByMode = dict();
    let boostMs = 0, stalls = 0, maxStall = 0, netOutages = 0, attackStarts = 0, feasts = 0, feastGain = 0, feastBoostMs = 0;
    for (const g of games) {
      const cause = DEATH_CAUSES.includes(g.cause) ? g.cause : 'unknown';
      causes[cause] = (causes[cause] || 0) + 1;
      const sp = g.setup && g.setup.preset;
      const presetKey = PRESET_NAMES.includes(sp) ? sp : (PRESET_NAMES.includes(g.preset) ? g.preset : 'custom');
      presets[presetKey] = (presets[presetKey] || 0) + 1;
      for (const k of ABORT_REASONS) if (isPlainObj(g.attackAborts) && numOk(g.attackAborts[k], 1e9)) aborts[k] = (aborts[k] || 0) + g.attackAborts[k];
      for (const k of MODES) {
        if (isPlainObj(g.modeMs) && numOk(g.modeMs[k], 1e9)) modeMs[k] = (modeMs[k] || 0) + g.modeMs[k];
        if (isPlainObj(g.gainByMode) && numFinite(g.gainByMode[k], 1e9)) gainByMode[k] = (gainByMode[k] || 0) + g.gainByMode[k];
        if (isPlainObj(g.killsByMode) && numOk(g.killsByMode[k], 1e9)) killsByMode[k] = (killsByMode[k] || 0) + g.killsByMode[k];
      }
      boostMs += numOr0(g.boostMs); stalls += numOr0(g.stalls); maxStall = Math.max(maxStall, numOr0(g.maxStall)); netOutages += numOr0(g.netOutages);
      attackStarts += numOr0(g.attackStarts);
      const fs = Array.isArray(g.feasts) ? g.feasts.filter(isPlainObj) : [];
      feasts += fs.length;
      for (const f of fs) { feastGain += numOr0(f.gain); feastBoostMs += numOr0(f.boost); }
    }
    const totalMs = Object.values(modeMs).reduce((a, b) => a + b, 0) || sum((g) => g.secs) * 1000;
    const modePct = dict(), gainPerMin = dict();
    for (const k of Object.keys(modeMs)) {
      modePct[k] = totalMs > 0 ? +(100 * modeMs[k] / totalMs).toFixed(1) : 0;
      if (modeMs[k] > 0) gainPerMin[k] = +((gainByMode[k] || 0) / (modeMs[k] / 60000)).toFixed(1);
    }
    const attackKills = killsByMode.ATTACK || 0;
    return {
      games: total, best: lens[lens.length - 1], avgLen: Math.round(sum((g) => g.len) / total), medianLen: lens[lens.length >> 1],
      avgSecs: Math.round(sum((g) => g.secs) / total), avgKills: +(sum((g) => g.kills) / total).toFixed(1),
      causes, presets, aborts, modeMs, modePct, gainByMode, gainPerMin, killsByMode,
      boostMs: Math.round(boostMs), boostShare: totalMs > 0 ? +(100 * boostMs / totalMs).toFixed(1) : 0,
      attackStarts, attackKills, attackKillsPerStart: attackStarts > 0 ? +(attackKills / attackStarts).toFixed(2) : 0,
      stalls, maxStall: Math.round(maxStall), netOutages,
      feasts, feastGain, feastBoostMs: Math.round(feastBoostMs),
    };
  }
  function sanitizeGames(list) {
    const out = [];
    const src = Array.isArray(list) ? list.slice(-GAME_LIMIT * 2) : [];
    for (const raw of src) {
      if (!isPlainObj(raw) || !numOk(raw.len, 1e6)) continue;
      const optNum = (v, max) => (v === undefined || v === null ? 0 : (numOk(v, max) ? v : NaN));
      const kills = optNum(raw.kills, 1e5), secs = optNum(raw.secs, 1e7), boostMs = optNum(raw.boostMs, 1e9);
      const stalls = optNum(raw.stalls, 1e6), maxStall = optNum(raw.maxStall, 1e9), frozen = optNum(raw.frozenAtDeath, 1e9);
      const netOutages = optNum(raw.netOutages, 1e6), netSilence = optNum(raw.netSilenceAtDeath, 1e9), attackStarts = optNum(raw.attackStarts, 1e6);
      const bestRank = raw.bestRank === undefined || raw.bestRank === null ? null : (numOk(raw.bestRank, 1e6) ? raw.bestRank : NaN);
      if ([kills, secs, boostMs, stalls, maxStall, frozen, netOutages, netSilence, attackStarts].some(Number.isNaN) || Number.isNaN(bestRank)) continue;
      const strField = (v, max, def) => (v === undefined || v === null ? def : (typeof v === 'string' ? v.slice(0, max) : null));
      const ver = strField(raw.ver, 20, 'unknown'), causeRaw = strField(raw.cause, 24, 'unknown');
      const atRaw = raw.at === undefined || raw.at === null ? null : (typeof raw.at === 'string' ? raw.at.slice(0, 32) : undefined);
      if (ver === null || causeRaw === null || atRaw === undefined) continue;
      if (raw.preset !== undefined && raw.preset !== null && typeof raw.preset !== 'string') continue;
      const verSafe = /^[0-9A-Za-z._-]{1,20}$/.test(ver) && !['__proto__', 'constructor', 'prototype'].includes(ver) ? ver : 'unknown';
      const cause = DEATH_CAUSES.includes(causeRaw) ? causeRaw : 'unknown';
      const presetRaw = typeof raw.preset === 'string' ? raw.preset : '';
      const preset = PRESET_NAMES.includes(presetRaw) ? presetRaw : undefined;
      const at = atRaw === null ? new Date().toISOString() : atRaw;
      let setup;
      if (isPlainObj(raw.setup)) {
        const sp = raw.setup.preset;
        if (sp !== undefined && sp !== null && typeof sp !== 'string') continue;
        setup = dict();
        setup.preset = PRESET_NAMES.includes(sp) ? sp : 'custom';
        if (raw.setup.AUTO_RESPAWN !== undefined && raw.setup.AUTO_RESPAWN !== null) {
          if (typeof raw.setup.AUTO_RESPAWN !== 'boolean') continue;
          setup.AUTO_RESPAWN = raw.setup.AUTO_RESPAWN;
        }
        let badSetup = false;
        for (const k of SETUP_NUM_KEYS) {
          const v = raw.setup[k];
          if (v === undefined || v === null) continue;
          if (!numOk(v, 1e6)) { badSetup = true; break; }
          setup[k] = v;
        }
        if (badSetup) continue;
      } else if (raw.setup !== undefined && raw.setup !== null) continue;
      let trace = [];
      if (raw.trace !== undefined && raw.trace !== null) {
        if (!Array.isArray(raw.trace)) continue;
        const tail = raw.trace.slice(-100);
        if (tail.some((x) => typeof x !== 'string')) continue;
        trace = tail.map((x) => x.slice(0, 240));
      }
      let timeline = [];
      if (raw.timeline !== undefined && raw.timeline !== null) {
        if (!Array.isArray(raw.timeline)) continue;
        const tail = raw.timeline.slice(-200);
        if (tail.some((x) => !numOk(x, 1e6))) continue;
        timeline = tail.slice();
      }
      const normMap = (m, keys, max, signed) => {
        const o = dict();
        if (m === undefined || m === null) return o;
        if (!isPlainObj(m)) return null;
        for (const k of Object.keys(m).slice(0, 64)) {
          if (!keys.includes(k)) continue;
          if (!(signed ? numFinite(m[k], max) : numOk(m[k], max))) return null;
          o[k] = m[k];
        }
        return o;
      };
      const modeMs = normMap(raw.modeMs, MODES, 1e9), gainByMode = normMap(raw.gainByMode, MODES, 1e9, true), killsByMode = normMap(raw.killsByMode, MODES, 1e5);
      const attackAborts = normMap(raw.attackAborts, ABORT_REASONS, 1e6);
      if (!modeMs || !gainByMode || !killsByMode || !attackAborts) continue;
      let feastsOut = [];
      if (raw.feasts !== undefined && raw.feasts !== null) {
        if (!Array.isArray(raw.feasts)) continue;
        let badFeast = false;
        for (const f of raw.feasts.slice(-20)) {
          if (!isPlainObj(f)) { badFeast = true; break; }
          const vals = ['v', 'd', 'minD', 'ms', 'boost', 'gain'].map((k) => optNum(f[k], 1e9));
          if (vals.some(Number.isNaN) || (f.endMode !== undefined && f.endMode !== null && typeof f.endMode !== 'string')) { badFeast = true; break; }
          feastsOut.push({ v: vals[0], d: vals[1], minD: vals[2], ms: vals[3], boost: vals[4], gain: vals[5], endMode: typeof f.endMode === 'string' ? f.endMode.slice(0, 16) : '' });
        }
        if (badFeast) continue;
      }
      out.push({ ver: verSafe, len: raw.len, bestRank, kills, secs, cause, at, trace, modeMs, gainByMode, boostMs, timeline,
        stalls, maxStall, frozenAtDeath: frozen, netOutages, netSilenceAtDeath: netSilence, preset, setup,
        attackStarts, attackAborts, killsByMode, feasts: feastsOut });
    }
    return out.slice(-GAME_LIMIT);
  }
  let stats = { games: [], best: 0 };
  try {
    const sv = JSON.parse(localStorage.getItem(LS_KEY) || localStorage.getItem('slitherBotStats'));
    if (sv && Array.isArray(sv.games)) {
      const games = sanitizeGames(sv.games);
      stats = { games, best: Math.max(numOr0(sv.best), games.reduce((m, x) => Math.max(m, x.len), 0)) };
    }
  } catch (e) { /* no storage */ }
  const saveStats = () => { try { stats.games = stats.games.slice(-GAME_LIMIT); localStorage.setItem(LS_KEY, JSON.stringify(stats)); } catch (e) { /* no storage */ } };
  let enabled = true, wasPlaying = false, gameBest = 0, gameRank = 0, gameKills = 0, gameStart = 0, deadSince = 0;
  const modeTime = { FEED: 0, FEAST: 0, EVADE: 0, PANIC: 0, ATTACK: 0, COIL: 0, ESCAPE: 0 };
  let boostMs = 0, ticks = 0, slowTicks = 0;
  // per-game data for tuning: mode time, boost time, length timeline, length gained per mode, attack/feast telemetry
  let gMode = {}, gGain = {}, gBoost = 0, timeline = [], lastLen = 0, lastSample = 0, snap = null;
  let gAttackStarts = 0, gAttackAborts = {}, gKillsByMode = {}, gFeasts = [], gSetup = null, gLastKills = 0, gLastAttackAt = -1e9, gWasAttacking = false, gLastAttackTarget = null, gSeenAbort = null;
  const MODE_CODE = { FEED: 'F', FEAST: 'K', EVADE: 'E', PANIC: 'P', ATTACK: 'A', COIL: 'C', ESCAPE: 'X' };
  let fEp = null;
  const feasts = [];
  const recordFeast = (endMode) => {
    if (!fEp) return;
    const ep = { v: fEp.v, d: fEp.d, minD: fEp.minD, ms: Math.round(fEp.lastT - fEp.t), boost: Math.round(fEp.boost),
      gain: Math.round((fEp.lastLen == null ? fEp.len : fEp.lastLen) - fEp.len), endMode: endMode || 'unknown' };
    feasts.push(ep); if (feasts.length > 40) feasts.shift();
    gFeasts.push(ep); if (gFeasts.length > 20) gFeasts.shift();
    fEp = null;
  };
  let hookedWs = null, lastNetMsg = 0, netOutages = 0, netSilence = 0;
  let lastXY = null, frozenMs = 0, stalls = 0, maxStall = 0;
  const trace = [];   // "mode boost nearestBody nearestHead myWidth turn distFromCentre cover% free% wrap% | headBearing headAimOff headLen headSpeedRatio myAng myLen"

  // Frame pump: Chrome throttles requestAnimationFrame to ~1 fps when the window is covered or minimized.
  // The game moves, steers and sends input only in its rAF loop (oef), so when frames stop we run it ourselves.
  let lastFrame = performance.now(), pumped = 0, rafOn = true;
  const raf = W.requestAnimationFrame ? W.requestAnimationFrame.bind(W) : requestAnimationFrame;
  const frameWatch = () => { lastFrame = performance.now(); if (rafOn) raf(frameWatch); };
  raf(frameWatch);
  const pumpFrame = () => {
    if (typeof W.oef !== 'function' || performance.now() - lastFrame < 70) return;
    W.no_raf = true;
    try { W.oef(); pumped++; } catch (e) { /* ignore */ } finally { W.no_raf = false; }
  };

  // ---------------- loop ----------------
  // Tick scheduling: a covered/minimized window also gets its timers clamped to ~1/s, so besides setInterval the
  // tick also runs from WebSocket messages and a Web Worker timer (neither is throttled); lastTickAt dedupes them.
  let lastTickAt = 0, wsTicks = 0, workerTicks = 0, stopped = false;
  const maybeTick = () => { if (!stopped && performance.now() - lastTickAt >= CFG.TICK_MS - 4) { try { tick(); } catch (e) { console.error('[SlitherMind]', e); } return true; } return false; };
  const tick = () => {
    const tNow = performance.now();
    const dtMs = lastTickAt ? Math.min(250, Math.max(0, tNow - lastTickAt)) : CFG.TICK_MS;
    lastTickAt = tNow;
    pumpFrame();
    if (!enabled) { lastInfo = null; hudOff(); return; }
    if (W.onmousemove !== noop) { savedMouse = W.onmousemove; W.onmousemove = noop; }   // page reloaded its mouse handler: keep steering ours
    let st = readState();
    if (!st) {
      if (wasPlaying) {
        recordFeast('death');
        const cause = deathCause(snap);
        stats.games.push({ ver: VERSION, len: gameBest, bestRank: gameRank || null, kills: gameKills, secs: Math.round((tNow - gameStart) / 1000), cause,
          trace: trace.slice(-100), at: new Date().toISOString(), preset: gSetup && gSetup.preset, setup: gSetup,
          modeMs: gMode, gainByMode: gGain, boostMs: gBoost, timeline, stalls, maxStall, frozenAtDeath: frozenMs, netOutages,
          netSilenceAtDeath: Math.round(netSilence), attackStarts: gAttackStarts, attackAborts: gAttackAborts, killsByMode: gKillsByMode,
          feasts: gFeasts.slice(-20) });
        netOutages = 0; stalls = 0; maxStall = 0; frozenMs = 0; snap = null; lastXY = null; fEp = null;
        saveStats();
        console.log('[SlitherMind] died — length', gameBest, 'kills', gameKills, 'cause', cause);
        wasPlaying = false; deadSince = tNow; lastInfo = null;
      }
      if (!deadSince) deadSince = tNow;     // loaded on a menu/death screen
      if (CFG.AUTO_RESPAWN && !W.playing && tNow - deadSince > 2500) {
        const btn = document.querySelector('#playh .btnt');   // only the real Play / Play Again button
        if (btn && btn.offsetParent !== null) { btn.click(); deadSince = tNow + 3000; }
      }
      hudWaiting();
      return;
    }
    if (!wasPlaying) {
      wasPlaying = true; gameBest = 0; gameRank = 0; gameKills = 0; gameStart = tNow; trace.length = 0;
      gMode = {}; gGain = {}; gBoost = 0; timeline = []; lastLen = st.len; lastSample = 0;
      gAttackStarts = 0; gAttackAborts = {}; gKillsByMode = {}; gFeasts = []; gLastKills = st.kills || 0; gLastAttackAt = -1e9; gWasAttacking = false; gLastAttackTarget = null; gSeenAbort = null;
      if (fEp) recordFeast('new_game');
      gSetup = snapshotSetup();
      lastTheta = null; attackOrder = null; lastAbort = null; skipUntil.clear(); evadeHoldUntil = 0; attackCooldownUntil = 0; coilUntil = 0; nbHist.length = 0; tracks.clear(); lastInfo = null;
      st = readState();   // fresh tracks for the new game: no hunter memory from the last round
    }

    if (W.ws && W.ws !== hookedWs && typeof W.ws.addEventListener === 'function') {
      hookedWs = W.ws;
      hookedWs.addEventListener('message', () => { lastNetMsg = performance.now(); if (maybeTick()) wsTicks++; });
      lastNetMsg = tNow;
    }
    const prevSilence = netSilence;
    netSilence = hookedWs ? tNow - lastNetMsg : 0;
    if (netSilence > 250) { lastStallAt = tNow; if (prevSilence <= 250) netOutages++; }
    const moved = lastXY ? Math.hypot(st.x - lastXY[0], st.y - lastXY[1]) : 99;
    lastXY = [st.x, st.y];
    if (moved < ((st.v * dtMs) / 1000) * 0.35) frozenMs += dtMs;
    else { if (frozenMs >= 150) { stalls++; maxStall = Math.max(maxStall, frozenMs); } frozenMs = 0; }
    if (frozenMs >= 400 || (frozenMs >= 150 && netSilence > 150)) lastStallAt = tNow;

    const t0 = performance.now();
    const d = decide(st);
    if (d.mode === 'ATTACK') {
      if (!gWasAttacking || gLastAttackTarget !== d.targetId) gAttackStarts++;
      gWasAttacking = true; gLastAttackTarget = d.targetId; gLastAttackAt = tNow;
    } else { gWasAttacking = false; gLastAttackTarget = null; }
    if (lastAbort && lastAbort !== gSeenAbort) {
      const reason = lastAbort.reason || 'unknown';
      gAttackAborts[reason] = (gAttackAborts[reason] || 0) + 1;
      gSeenAbort = lastAbort;
    }
    const dk = (st.kills || 0) - gLastKills;
    if (dk > 0) {
      const km = tNow - gLastAttackAt <= 1500 ? 'ATTACK' : d.mode;
      gKillsByMode[km] = (gKillsByMode[km] || 0) + dk;
      gLastKills = st.kills || 0;
    }
    lastTheta = d.theta; lastMode = d.mode;
    lastInfo = { mode: d.mode, strat: d.strat || null, boost: d.boost, hunters: d.hunters || 0, freeFrac: d.freeFrac, cover: d.cover, enclosed: d.enclosed,
      intent: d.intent || d.mode, targetId: d.targetId == null ? null : d.targetId, abort: d.abort || null };
    const cost = performance.now() - t0;
    costEma = costEma * 0.9 + cost * 0.1;
    ticks++;
    if (cost > CFG.TICK_MS) slowTicks++;
    W.xm = Math.cos(d.theta) * 150;
    W.ym = Math.sin(d.theta) * 150;
    if (W.setAcceleration) W.setAcceleration(d.boost ? 1 : 0);
    if (d.boost) boostMs += dtMs;

    // death recorder: nearest enemy body point / head, and what we decided
    let nb = Infinity, nh = Infinity, ne = null;
    for (const e of st.enemies) {
      if (e.d < nh) { nh = e.d; ne = e; }
      for (const p of e.pts) nb = Math.min(nb, Math.hypot(p[0], p[1]));
    }
    const rC = Math.hypot(st.x - st.grd, st.y - st.grd);
    snap = { nb, nh, cover: d.cover, enclosed: d.enclosed, edge: st.grd * 0.98 - rC - st.w / 2, lag: frozenMs >= 150 || netSilence > 250 };
    // nearest head: bearing relative to our heading, its heading relative to pointing straight at us, its length, speed ratio
    const hb = ne ? +angDiff(Math.atan2(ne.y, ne.x), st.ang).toFixed(2) : 0;
    const ha = ne ? +angDiff(ne.ang, Math.atan2(-ne.y, -ne.x)).toFixed(2) : 0;
    const hl = ne ? ne.len : 0, hv = ne ? Math.round((ne.v / st.v) * 10) / 10 : 0;
    trace.push([MODE_CODE[d.mode], d.boost ? 1 : 0, Math.round(nb), Math.round(nh), Math.round(st.w),
      +angDiff(d.theta, st.ang).toFixed(2), Math.round(rC),
      Math.round(d.cover * 100), Math.round(d.freeFrac * 100), Math.round(d.wrap * 100),
      '|', hb, ha, hl, hv, st.ang.toFixed(2), Math.round(st.len), frozenMs ? 'FROZEN' + frozenMs : '',
      netSilence > 150 ? 'NET' + Math.round(netSilence) : ''].join(' '));
    if (trace.length > 120) trace.shift();
    // feast episodes: value/distance at start, closest approach, boost spent, length gained
    if (d.mode === 'FEAST' && !fEp) fEp = { v: d.fv, d: d.fd, len: st.len, t: tNow, boost: 0, minD: d.fd, lastT: tNow, lastLen: st.len };
    if (fEp && d.mode === 'FEAST') { fEp.minD = Math.min(fEp.minD, d.fd); if (d.boost) fEp.boost += dtMs; fEp.lastT = tNow; fEp.lastLen = st.len; }
    if (fEp && d.mode !== 'FEAST' && tNow - fEp.lastT > 1500) recordFeast(d.mode);
    modeTime[d.mode] = (modeTime[d.mode] || 0) + dtMs;
    gMode[d.mode] = (gMode[d.mode] || 0) + dtMs;
    if (d.boost) gBoost += dtMs;
    if (st.len !== lastLen) { gGain[d.mode] = (gGain[d.mode] || 0) + (st.len - lastLen); lastLen = st.len; }
    if (tNow - lastSample > 10000) { lastSample = tNow; timeline.push(st.len); }
    gameBest = Math.max(gameBest, st.score); gameKills = st.kills;
    if (st.rank > 0 && (!gameRank || st.rank < gameRank)) gameRank = st.rank;
    stats.best = Math.max(stats.best, gameBest);
    hudPlaying(st, d);
  };

  // ---------------- control panel: presets + live HUD + fine tuning ----------------
  // Sliders change CFG live; presets apply whole playstyles. Saved in localStorage (slitherMindCfg).
  // A click on the title bar folds the panel. Mouse and keys inside the panel never reach the game.
  const SLIDERS = [
    { k: 'GREED', label: 'Aggression', min: 0, max: 1, step: 0.05, tip: '0 = cautious, 1 = attacks almost everything (range, target size, boost, commitment)' },
    { k: 'MARGIN', label: 'Safety margin', min: 0, max: 40, step: 1, tip: 'extra distance kept from bodies' },
    { k: 'LOOK_TIME', label: 'Look ahead (s)', min: 0.8, max: 2.5, step: 0.1, tip: 'seconds of path checked for bodies' },
    { k: 'HEAD_HORIZON', label: 'Head predict (s)', min: 0.6, max: 2, step: 0.1, tip: 'seconds enemy heads are predicted' },
    { k: 'ENEMY_BOOST_ASSUME', label: 'Enemy boost fear', min: 1, max: 2.2, step: 0.05, tip: 'how much faster a close enemy may suddenly get' },
    { k: 'ATTACK_RANGE', label: 'Attack range', min: 0, max: 1000, step: 25, tip: '0 = never attack' },
    { k: 'PLAN_W', label: 'Food route pull', min: 0, max: 20, step: 1, tip: 'pull toward the planned food spot' },
    { k: 'REMAINS_MULT', label: 'Remains priority', min: 1, max: 4, step: 0.1, tip: 'dead-snake food weight in the route plan' },
  ];
  const PRESETS = {
    safe:     { GREED: 0.15, MARGIN: 22, LOOK_TIME: 1.8, HEAD_HORIZON: 1.6, ENEMY_BOOST_ASSUME: 1.4, ATTACK_RANGE: 350, PLAN_W: 6, REMAINS_MULT: 1.6 },
    balanced: { GREED: 0.4, MARGIN: 14, LOOK_TIME: 1.4, HEAD_HORIZON: 1.3, ENEMY_BOOST_ASSUME: 1.25, ATTACK_RANGE: 650, PLAN_W: 8, REMAINS_MULT: 1.8 },
    hunter:   { GREED: 0.72, MARGIN: 10, LOOK_TIME: 1.4, HEAD_HORIZON: 1.5, ENEMY_BOOST_ASSUME: 1.3, ATTACK_RANGE: 900, PLAN_W: 6, REMAINS_MULT: 1.8 },
    farmer:   { GREED: 0.35, MARGIN: 16, LOOK_TIME: 1.6, HEAD_HORIZON: 1.4, ENEMY_BOOST_ASSUME: 1.35, ATTACK_RANGE: 0, PLAN_W: 14, REMAINS_MULT: 2.6 },
  };
  const CFG_KEY = 'slitherMindCfg', LEGACY_CFG_KEY = 'slitherBotCfg';
  const DEFAULTS = { AUTO_RESPAWN: CFG.AUTO_RESPAWN };
  for (const s of SLIDERS) DEFAULTS[s.k] = CFG[s.k];
  const SLIDER_BY_KEY = {};
  for (const s of SLIDERS) SLIDER_BY_KEY[s.k] = s;
  const detectPreset = () => {
    for (const key in PRESETS) {
      const p = PRESETS[key];
      let same = true;
      for (const k in p) if (Math.abs(CFG[k] - p[k]) > 1e-6) { same = false; break; }
      if (same) return key;
    }
    return 'custom';
  };
  let activePreset = 'balanced';
  try {
    const sv = JSON.parse(localStorage.getItem(CFG_KEY) || localStorage.getItem(LEGACY_CFG_KEY) || 'null');
    if (sv && typeof sv === 'object') {
      for (const k in DEFAULTS) {
        const v = sv[k], def = DEFAULTS[k];
        if (typeof v !== typeof def) continue;
        if (typeof v === 'number') {
          if (!Number.isFinite(v)) continue;
          const lim = SLIDER_BY_KEY[k];
          CFG[k] = lim ? Math.min(lim.max, Math.max(lim.min, v)) : v;
        } else CFG[k] = v;
      }
      activePreset = detectPreset();   // presets are value sets; clamped or edited values show Custom
    }
  } catch (e) { /* no storage */ }
  const saveCfg = () => { try { const o = { preset: activePreset }; for (const k in DEFAULTS) o[k] = CFG[k]; localStorage.setItem(CFG_KEY, JSON.stringify(o)); } catch (e) { /* no storage */ } };
  const snapshotSetup = () => {
    const o = { preset: activePreset, AUTO_RESPAWN: CFG.AUTO_RESPAWN };
    for (const s of SLIDERS) o[s.k] = CFG[s.k];
    return o;
  };

  const MODE_COLOR = { FEED: '#1fae6b', FEAST: '#12a8d4', ATTACK: '#e5484d', EVADE: '#e6a23c', ESCAPE: '#ff6b35', COIL: '#8a63ff', PANIC: '#e93d82' };
  const style = document.createElement('style');
  style.textContent = `
#smind{position:fixed;top:12px;left:12px;z-index:99999;width:296px;font:12px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#dfe7ff;
 background:linear-gradient(160deg,rgba(17,21,38,.95),rgba(9,12,24,.95));border:1px solid rgba(124,140,255,.28);border-radius:14px;
 box-shadow:0 14px 40px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);user-select:none;overflow:hidden}
#smind *{box-sizing:border-box}
#smind .hd{display:flex;align-items:center;gap:8px;padding:9px 11px;cursor:pointer;background:linear-gradient(90deg,rgba(96,80,255,.2),rgba(0,220,190,.08));border-bottom:1px solid rgba(255,255,255,.06)}
#smind .dot{width:8px;height:8px;border-radius:50%;flex:none;background:#3fe0c5;box-shadow:0 0 8px #3fe0c5}
#smind .brand{display:flex;flex-direction:column;line-height:1.1}
#smind .brand b{font-size:12px;letter-spacing:1.6px;color:#fff;font-weight:800}
#smind .brand small{font-size:8px;letter-spacing:1.5px;color:#8894c4;margin-top:2px}
#smind .mode{margin-left:auto;font-size:10px;font-weight:700;letter-spacing:.4px;padding:2px 8px;border-radius:999px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:112px}
#smind .mode.boost{box-shadow:0 0 0 2px #ffd24a inset}
#smind .ver{font-size:9px;color:#7884b0}
#smind .bd{padding:9px 11px 10px}
#smind .hero{display:flex;gap:6px;margin-top:2px}
#smind .stat{flex:1;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06);border-radius:9px;padding:5px 8px}
#smind .big{display:block;font-size:17px;font-weight:800;color:#fff;line-height:1.2}
#smind .stat small{font-size:8px;letter-spacing:1px;color:#7f8bb8}
#smind .meta{display:flex;justify-content:space-between;gap:6px;margin-top:6px;font-size:10.5px;color:#95a0c8}
#smind b{color:#eef2ff;font-weight:600}
#smind .barline{display:flex;justify-content:space-between;font-size:10px;color:#8f9bc4;margin-top:5px}
#smind .bar{height:4px;background:rgba(255,255,255,.07);border-radius:99px;overflow:hidden;margin:2px 0 1px}
#smind .bar i{display:block;height:100%;width:0;border-radius:99px;transition:width .15s}
#smind .bar.free i{background:linear-gradient(90deg,#2fd6a3,#7dffb2)}
#smind .bar.cover i{background:linear-gradient(90deg,#ff9f43,#ff5b5b)}
#smind .note{min-height:14px;margin-top:6px;font-size:10px;color:#8c97bf}
#smind .presets{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:8px}
#smind .presets button{background:rgba(255,255,255,.05);color:#b9c3e8;border:1px solid rgba(255,255,255,.09);border-radius:7px;padding:4px 0;font:inherit;font-size:10px;font-weight:600;cursor:pointer}
#smind .presets button:hover{background:rgba(255,255,255,.1)}
#smind .presets button.on{background:linear-gradient(135deg,#5b4bff,#2fbde0);color:#fff;border-color:transparent;box-shadow:0 2px 10px rgba(80,100,255,.35)}
#smind .sec{margin-top:8px;padding-top:7px;border-top:1px solid rgba(255,255,255,.07)}
#smind summary{cursor:pointer;color:#9aa6cf;font-size:10.5px;letter-spacing:.4px}
#smind label.sl{display:block;margin-top:7px;color:#aab4d8;font-size:10.5px}
#smind label.sl span{float:right;color:#fff}
#smind input[type=range]{width:100%;margin:2px 0 0;accent-color:#6d7bff;cursor:pointer;height:14px}
#smind .sw{display:flex;gap:16px}
#smind .switch{display:flex;align-items:center;gap:6px;cursor:pointer;color:#b8c2e6;font-size:10.5px}
#smind .switch input{margin:0;accent-color:#5b6cff;cursor:pointer}
#smind .btns{display:flex;gap:5px}
#smind .btns button{flex:1;background:rgba(255,255,255,.05);color:#c8d1f2;border:1px solid rgba(255,255,255,.1);border-radius:7px;padding:4px 0;font:inherit;font-size:10.5px;cursor:pointer}
#smind .btns button:hover{background:rgba(255,255,255,.11)}
#smind.min .bd{display:none}`;
  document.head.appendChild(style);
  const panel = document.createElement('div');
  panel.id = 'smind';
  panel.innerHTML = `
<div class="hd" title="click to fold"><span class="dot"></span><span class="brand"><b>SLITHERMIND</b><small>AI ENGINE</small></span><span class="mode">-</span><span class="ver">v${VERSION}</span></div>
<div class="bd">
 <div class="hero">
  <div class="stat"><span class="big" data-f="len">-</span><small>LENGTH</small></div>
  <div class="stat"><span class="big" data-f="rank">-</span><small>RANK</small></div>
  <div class="stat"><span class="big" data-f="kills">0</span><small>KILLS</small></div>
 </div>
 <div class="meta"><span>best <b data-f="best">0</b></span><span>avg <b data-f="avg">-</b></span><span><b data-f="ms">0</b> ms/tick</span></div>
 <div class="barline"><span>free way</span><b data-f="freeT">-</b></div><div class="bar free"><i data-f="free"></i></div>
 <div class="barline"><span>enclosed</span><b data-f="coverT">-</b></div><div class="bar cover"><i data-f="cover"></i></div>
 <div class="meta"><span>enemies <b data-f="en">0</b></span><span>hunters <b data-f="hunt">0</b></span><span>food <b data-f="food">0</b></span></div>
 <div class="note" data-f="note"></div>
 <div class="presets">
  <button data-p="safe" title="Careful: big margins, short attacks">Safe</button>
  <button data-p="balanced" title="Default mix of growth and safety">Balanced</button>
  <button data-p="hunter" title="Committed attacks, wide range, more risk">Hunter</button>
  <button data-p="farmer" title="Food route and remains, no attacks">Farmer</button>
 </div>
 <details class="sec"><summary>Fine tuning</summary><div data-f="sliders"></div></details>
 <div class="sec sw">
  <label class="switch" title="bot on/off"><input type="checkbox" data-t="bot">Bot</label>
  <label class="switch" title="click Play after death"><input type="checkbox" data-t="resp">Auto respawn</label>
 </div>
 <div class="sec btns"><button data-b="def">Defaults</button><button data-b="rep">Report</button><button data-b="exp" title="Download saved runs as JSON">Export</button><button data-b="clr">Clear stats</button></div>
</div>`;
  document.body.appendChild(panel);
  for (const ev of ['mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'wheel', 'contextmenu', 'keydown', 'keyup',
    'pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend']) panel.addEventListener(ev, (e) => e.stopPropagation());
  const F = {}, TG = {};
  for (const n of ['len', 'rank', 'kills', 'best', 'avg', 'freeT', 'free', 'coverT', 'cover', 'en', 'hunt', 'food', 'ms', 'note', 'sliders']) F[n] = panel.querySelector(`[data-f=${n}]`);
  for (const n of ['bot', 'resp']) TG[n] = panel.querySelector(`[data-t=${n}]`);
  const modeEl = panel.querySelector('.mode'), dotEl = panel.querySelector('.dot');
  const sliderShow = {};
  for (const s of SLIDERS) {
    const lab = document.createElement('label');
    lab.className = 'sl'; lab.title = s.tip;
    lab.innerHTML = `${s.label}<span></span><input type="range" min="${s.min}" max="${s.max}" step="${s.step}">`;
    const inp = lab.querySelector('input'), val = lab.querySelector('span');
    const show = () => { inp.value = CFG[s.k]; val.textContent = (+CFG[s.k]).toFixed(s.step < 1 ? 2 : 0); };
    inp.addEventListener('input', () => { CFG[s.k] = +inp.value; show(); activePreset = detectPreset(); syncPresets(); saveCfg(); });
    inp.addEventListener('change', () => inp.blur());   // give the keys back to the game
    sliderShow[s.k] = show;
    show();
    F.sliders.appendChild(lab);
  }
  function syncPresets() {
    for (const key of Object.keys(PRESETS)) {
      const b = panel.querySelector(`[data-p=${key}]`);
      if (b) b.classList.toggle('on', activePreset === key);
    }
  }
  function refreshTuning() {
    for (const k in sliderShow) sliderShow[k]();
    saveCfg(); syncToggles(); syncPresets();
  }
  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return false;
    for (const k in p) CFG[k] = p[k];
    activePreset = key;
    refreshTuning();
    return true;
  }
  const setEnabled = (on) => {
    enabled = on; setMouse(!on);
    if (!on) { lastInfo = null; if (W.setAcceleration) W.setAcceleration(0); }
    syncToggles();
  };
  function syncToggles() {
    TG.bot.checked = enabled; TG.resp.checked = CFG.AUTO_RESPAWN;
    dotEl.style.background = enabled ? '#3fe0c5' : '#ff5964';
    dotEl.style.boxShadow = enabled ? '0 0 8px #3fe0c5' : '0 0 8px #ff5964';
  }
  TG.bot.addEventListener('change', () => setEnabled(TG.bot.checked));
  TG.resp.addEventListener('change', () => { CFG.AUTO_RESPAWN = TG.resp.checked; saveCfg(); });
  for (const el of Object.values(TG)) el.addEventListener('change', () => el.blur());
  for (const key of Object.keys(PRESETS)) {
    const btn = panel.querySelector(`[data-p=${key}]`);
    if (btn) btn.addEventListener('click', (e) => { applyPreset(key); e.target.blur(); });
  }
  panel.querySelector('.hd').addEventListener('click', () => panel.classList.toggle('min'));
  panel.querySelector('[data-b=def]').addEventListener('click', (e) => {
    for (const k in DEFAULTS) CFG[k] = DEFAULTS[k];
    activePreset = detectPreset();
    refreshTuning(); e.target.blur();
  });
  panel.querySelector('[data-b=rep]').addEventListener('click', (e) => {
    const api = W.slitherMind || W.slitherBot;
    const r = api.report();
    F.note.textContent = r ? `report: ${r.all.games} runs, avg ${r.all.avgLen}, best ${r.all.best} (table in console)` : 'no games saved yet';
    noteHoldUntil = performance.now() + 6000; e.target.blur();
  });
  panel.querySelector('[data-b=exp]').addEventListener('click', (e) => {
    const api = W.slitherMind || W.slitherBot;
    let msg = 'no runs to export';
    if (stats.games.length) {
      try {
        const blob = new Blob([api.exportStats()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'slithermind-stats-' + new Date().toISOString().slice(0, 10) + '.json'; a.style.display = 'none';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        msg = `exported ${stats.games.length} runs as JSON`;
      } catch (err) {
        msg = 'export failed — JSON printed to console';
        try { console.log(api.exportStats()); } catch (e2) { /* ignore */ }
      }
    }
    F.note.textContent = msg; noteHoldUntil = performance.now() + 4000; e.target.blur();
  });
  let clearArmed = 0, clearResetTimer = 0;
  panel.querySelector('[data-b=clr]').addEventListener('click', (e) => {   // two clicks within 3 s, no blocking dialog
    const b = e.target;
    const api = W.slitherMind || W.slitherBot;
    if (clearArmed && performance.now() - clearArmed < 3000) { api.clearStats(); b.textContent = 'Cleared'; clearArmed = 0; avgCache = -1; }
    else { clearArmed = performance.now(); b.textContent = 'Sure?'; }
    clearTimeout(clearResetTimer);
    clearResetTimer = setTimeout(() => { b.textContent = 'Clear stats'; }, 3000);
    b.blur();
  });
  syncToggles();
  syncPresets();

  let lastHud = 0, noteHoldUntil = 0, avgCache = -1, avgText = '-', lastModeText = '';
  const hudDue = () => { const n = performance.now(); if (n - lastHud < 100) return false; lastHud = n; return true; };   // 10 updates/s
  const setText = (el, v) => { v = String(v); if (el.textContent !== v) el.textContent = v; };
  function setMode(text, color, boost) {
    if (text !== lastModeText) { modeEl.textContent = text; modeEl.style.background = color; lastModeText = text; }
    modeEl.classList.toggle('boost', !!boost);
  }
  function hudGames() {
    const g = stats.games;
    if (avgCache !== g.length) { avgCache = g.length; avgText = g.length ? String(Math.round(g.reduce((a, b) => a + b.len, 0) / g.length)) : '-'; }
    setText(F.best, stats.best); setText(F.avg, avgText);
    if (performance.now() > noteHoldUntil) {
      const last = g[g.length - 1];
      setText(F.note, last ? `last: ${last.len} len · ${last.secs}s · ${last.cause || '?'}  (${g.length} runs)` : 'ready · no runs saved yet');
    }
  }
  function hudOff() {
    if (!hudDue()) return;
    setMode('STANDBY', '#4a5478', false); syncToggles(); hudGames();
  }
  function hudWaiting() {
    if (!hudDue()) return;
    setMode('WAITING', '#3c4a72', false); hudGames();
  }
  function hudPlaying(st, d) {
    if (!hudDue()) return;
    setMode(d.strat ? 'ATTACK ' + d.strat : d.mode, MODE_COLOR[d.mode] || '#4a5478', d.boost);
    setText(F.len, st.score);
    setText(F.rank, st.rank ? `#${st.rank}/${st.count}` : '-');
    setText(F.kills, st.kills);
    const fr = Math.round(d.freeFrac * 100), cv = Math.round(d.cover * 100);
    setText(F.freeT, fr + '%'); F.free.style.width = fr + '%';
    setText(F.coverT, cv + '%'); F.cover.style.width = cv + '%';
    setText(F.en, st.enemies.length); setText(F.hunt, d.hunters || 0);
    setText(F.food, st.foods.length); setText(F.ms, costEma.toFixed(1));
    hudGames();
    if (performance.now() > noteHoldUntil) {
      const tgt = d.targetId != null ? ' #' + d.targetId : '';
      setText(F.note, d.mode === 'ATTACK' ? `intent ${d.intent}${d.strat ? ' ' + d.strat : ''} · target${tgt}${d.abort ? ' · abort ' + d.abort : ''}`
        : d.abort ? `intent ${d.intent} · abort ${d.abort}${tgt}` : `intent ${d.intent}`);
    }
  }

  const timer = setInterval(maybeTick, CFG.TICK_MS);
  let worker = null;
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${CFG.TICK_MS});`], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => { if (maybeTick()) workerTicks++; };
  } catch (e) { worker = null; }


  const api = W.slitherMind = W.slitherBot = {
    version: VERSION, cfg: CFG, stats, modeTime, feasts, presets: PRESETS,
    get enabled() { return enabled; },
    get preset() { return activePreset; },
    get state() { return lastInfo; },   // last decision: mode, strat, intent, targetId, abort, boost, hunters, freeFrac, cover, enclosed
    setEnabled(on) { setEnabled(!!on); },
    applyPreset(key) { return applyPreset(key); },
    get game() { return { modeMs: gMode, gainByMode: gGain, boostMs: gBoost, timeline }; },   // current game's tuning data
    report() {
      const g = stats.games.filter(isPlainObj);
      if (!g.length) { console.log('[SlitherMind] no games saved yet'); return null; }
      const out = { all: summarizeGames(g), byPreset: dict() };
      const byVersion = dict(), byPresetGames = dict();
      for (const x of g) {
        const vk = x.ver || 'old';
        (byVersion[vk] || (byVersion[vk] = [])).push(x);
        const sp = x.setup && x.setup.preset;
        const p = PRESET_NAMES.includes(sp) ? sp : (PRESET_NAMES.includes(x.preset) ? x.preset : 'custom');
        (byPresetGames[p] || (byPresetGames[p] = [])).push(x);
      }
      for (const v of Object.keys(byVersion)) out['v' + v] = summarizeGames(byVersion[v]);
      for (const p of Object.keys(byPresetGames)) out.byPreset[p] = summarizeGames(byPresetGames[p]);
      const cols = (s) => ({ games: s.games, best: s.best, avgLen: s.avgLen, medianLen: s.medianLen, avgSecs: s.avgSecs, avgKills: s.avgKills,
        attackStarts: s.attackStarts, attackKills: s.attackKills, killsPerStart: s.attackKillsPerStart, boostShare: s.boostShare, feasts: s.feasts, stalls: s.stalls });
      const rows = dict();
      for (const k of Object.keys(out)) if (k !== 'byPreset') rows[k] = cols(out[k]);
      for (const p of Object.keys(out.byPreset)) rows['preset:' + p] = cols(out.byPreset[p]);
      console.table(rows);
      const a = out.all;
      console.log('[SlitherMind] deaths:', a.causes, '| aborts:', a.aborts);
      console.log('[SlitherMind] time share %:', a.modePct, '| length gain/min by mode:', a.gainPerMin, '| kills by mode:', a.killsByMode);
      console.log('[SlitherMind] export/import: slitherMind.exportStats() / slitherMind.importStats(json)');
      return out;
    },
    exportStats() {
      return JSON.stringify({ format: 'slithermind-stats', formatVersion: 1, exportedAt: new Date().toISOString(), version: VERSION, stats: { best: stats.best, games: stats.games } }, null, 2);
    },
    importStats(raw) {
      let parsed;
      try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { throw new Error('invalid JSON'); }
      const incoming = parsed && parsed.stats ? parsed.stats.games : parsed && parsed.games;
      if (!Array.isArray(incoming)) throw new Error('no games array');
      const clean = sanitizeGames(incoming);
      if (incoming.length && !clean.length) throw new Error('no valid games');
      stats.games = clean.slice(-GAME_LIMIT);
      stats.best = stats.games.reduce((m, x) => Math.max(m, numOr0(x.len)), 0);
      avgCache = -1;
      saveStats();
      return { games: stats.games.length, best: stats.best };
    },
    clearStats() { stats.games.length = 0; stats.best = 0; saveStats(); },
    get boostMs() { return boostMs; },
    get perf() { return { ticks, slowTicks, costEma: +costEma.toFixed(1), pumped, wsTicks, workerTicks, worker: !!worker }; },
    stop() {
      clearInterval(timer); rafOn = false; if (worker) worker.terminate(); stopped = true;
      setMouse(true); if (W.setAcceleration) W.setAcceleration(0);
      panel.remove(); style.remove(); delete W.slitherMind; delete W.slitherBot;
    },
  };
  console.log('[SlitherMind v' + VERSION + '] running — panel top left; slitherMind.report(), slitherMind.applyPreset("hunter"), slitherMind.stop() quits');
})();
