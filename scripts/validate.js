#!/usr/bin/env bun
// Dependency-free validation for the SlitherMind repository.
// Run with: bun scripts/validate.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPO_SLUG = 'CRZX1337/slithermind';
const BRANCH = 'main';
const USERSCRIPT = 'slither-ai-bot.user.js';
const METAFILE = 'slither-ai-bot.meta.js';
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_SLUG}/${BRANCH}/`;
const SCRIPT_URL = RAW_BASE + USERSCRIPT;
const META_URL = RAW_BASE + METAFILE;
const REPO_URL = `https://github.com/${REPO_SLUG}`;
const LANDING_URL = 'https://crzx1337.github.io/slithermind/';
const OG_URL = LANDING_URL + 'assets/og.png';
const errors = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function read(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    errors.push(`missing file: ${rel}`);
    return '';
  }
  return fs.readFileSync(full, 'utf8');
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseMeta(text) {
  const block = /\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/.exec(text);
  const meta = {};
  if (!block) return { block: null, meta };
  for (const line of block[1].split(/\r?\n/)) {
    const m = /^\/\/\s+@([\w-]+)\s+(.+?)\s*$/.exec(line);
    if (m) (meta[m[1]] ||= []).push(m[2]);
  }
  return { block, meta };
}

const script = read(USERSCRIPT);
const metaText = read(METAFILE);
const readme = read('README.md');
const notice = read('NOTICE.md');
const changelog = read('CHANGELOG.md');
const license = read('LICENSE');
const landing = read('docs/index.html');
const banner = read('docs/assets/banner.svg');
const workflow = read('.github/workflows/validate.yml');

// --- userscript metadata ---
const { block, meta } = parseMeta(script);
check(!!block, 'userscript metadata block not found');
const one = (key) => (meta[key] && meta[key][0]) || '';
for (const key of ['name', 'namespace', 'version', 'description', 'author', 'license', 'homepageURL', 'supportURL', 'updateURL', 'downloadURL', 'match', 'run-at', 'grant']) {
  check(one(key).length > 0, `metadata @${key} is missing`);
}
const version = one('version');
check(/^\d+\.\d+\.\d+$/.test(version), `@version is not semver: ${version || '(empty)'}`);
const runtimeVersion = /const VERSION = '([^']+)'/.exec(script);
check(!!runtimeVersion, 'runtime VERSION constant not found');
check(runtimeVersion && runtimeVersion[1] === version, `runtime VERSION (${runtimeVersion && runtimeVersion[1]}) differs from @version (${version})`);
check(one('updateURL') === META_URL, `@updateURL must be ${META_URL}`);
check(one('downloadURL') === SCRIPT_URL, `@downloadURL must be ${SCRIPT_URL}`);
check(one('namespace') === REPO_URL, `@namespace must be ${REPO_URL}`);
check(one('homepageURL') === REPO_URL, `@homepageURL must be ${REPO_URL}`);
check(one('supportURL') === `${REPO_URL}/issues`, `@supportURL must be ${REPO_URL}/issues`);
check((meta.match || []).includes('*://slither.io/*'), 'missing @match *://slither.io/*');
check((meta.match || []).includes('*://slither.com/io*'), 'missing @match *://slither.com/io*');
check(one('grant') === 'none', '@grant none is required');
check(one('license') === 'MIT', '@license must be MIT');

// --- metadata-only updater file ---
const metaFile = parseMeta(metaText);
check(!!metaFile.block, `${METAFILE} metadata block not found`);
if (block && metaFile.block) {
  check(metaFile.block[0] === block[0].trim(), `${METAFILE} must match the userscript metadata block exactly`);
  check(metaFile.block[0] === metaText.trim(), `${METAFILE} must contain only the metadata block`);
}

// --- JavaScript syntax ---
try {
  new Function(script);
} catch (err) {
  errors.push(`userscript syntax error: ${err.message}`);
}

// --- documentation: install links and updater metadata ---
check(readme.includes(SCRIPT_URL), 'README.md does not contain the raw install URL');
check(readme.includes(META_URL), 'README.md does not contain the updater meta URL');
check(readme.includes(LANDING_URL), 'README.md does not contain the landing page URL');
check(new RegExp(`\\[!\\[Install[^\\]]*\\]\\([^)]*\\)\\]\\(${escapeRe(SCRIPT_URL)}\\)`).test(readme), 'README.md install button is missing or malformed');
check(readme.includes(`// @version      ${version}`), 'README.md updater snippet has the wrong @version');
check(readme.includes(`// @updateURL    ${META_URL}`), 'README.md updater snippet has the wrong @updateURL');
check(readme.includes(`// @downloadURL  ${SCRIPT_URL}`), 'README.md updater snippet has the wrong @downloadURL');

check(landing.includes(SCRIPT_URL), 'docs/index.html does not contain the raw install URL');
check((landing.match(new RegExp(`href="${escapeRe(SCRIPT_URL)}"`, 'g')) || []).length >= 3, 'docs/index.html needs install links in nav, hero, and install section');
check(landing.includes('https://www.tampermonkey.net/'), 'docs/index.html does not link to Tampermonkey');
check(landing.includes(`Tampermonkey userscript · v${version}`), 'docs/index.html eyebrow has the wrong version');
check(landing.includes(`<span class="hud-ver">v${version}</span>`), 'docs/index.html HUD preview has the wrong version');
check(landing.includes(`// @version</span>      ${version}`), 'docs/index.html updater snippet has the wrong @version');
check(landing.includes(`// @updateURL</span>    ${META_URL}`), 'docs/index.html updater snippet has the wrong @updateURL');
check(landing.includes(`// @downloadURL</span>  ${SCRIPT_URL}`), 'docs/index.html updater snippet has the wrong @downloadURL');
check(landing.includes('Utilities → Install from URL'), 'docs/index.html is missing the plain-text install fallback');
check(banner.includes(`>v${version}<`), 'docs/assets/banner.svg has the wrong version');

// --- documentation: presets and sliders must match the userscript ---
const presetBlock = /const PRESETS = \{([\s\S]*?)\n\s*\};/.exec(script);
check(!!presetBlock, 'PRESETS definition not found in userscript');
const presets = {};
if (presetBlock) {
  for (const m of presetBlock[1].matchAll(/(\w+):\s*\{([^}]+)\}/g)) {
    const row = {};
    for (const kv of m[2].matchAll(/(\w+):\s*([\d.]+)/g)) row[kv[1]] = Number(kv[2]);
    presets[m[1]] = row;
  }
}
const presetLabels = { safe: 'Safe', balanced: 'Balanced', hunter: 'Hunter', farmer: 'Farmer' };
for (const key of Object.keys(presetLabels)) {
  const row = presets[key];
  check(!!row, `preset ${key} not found in PRESETS`);
  if (!row) continue;
  const label = presetLabels[key];
  const greed = row.GREED.toFixed(2);
  const margin = String(row.MARGIN);
  const range = String(row.ATTACK_RANGE);
  check(readme.includes(`| **${label}** | ${greed} | ${margin} | ${range} |`), `README.md preset row for ${label} is missing or stale`);
  const landingRow = `<dt>Aggression</dt><dd>${greed}</dd><dt>Margin</dt><dd>${margin}</dd><dt>Attack range</dt><dd>${range}</dd>`;
  check(landing.includes(landingRow), `docs/index.html preset values for ${label} are missing or stale`);
}

const sliderBlock = /const SLIDERS = \[([\s\S]*?)\n\s*\];/.exec(script);
check(!!sliderBlock, 'SLIDERS definition not found in userscript');
const sliderLabels = sliderBlock ? [...sliderBlock[1].matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]) : [];
check(sliderLabels.length === 8, `expected 8 sliders, found ${sliderLabels.length}`);
for (const label of sliderLabels) {
  check(readme.includes(label), `README.md is missing the panel slider label "${label}"`);
}

// --- docs/index.html structure and local links ---
check(/<meta name="viewport"/.test(landing), 'docs/index.html is missing the viewport meta tag');
check((landing.match(/<h1[\s>]/g) || []).length === 1, 'docs/index.html must contain exactly one <h1>');
const ids = new Map();
for (const m of landing.matchAll(/\bid="([^"]+)"/g)) ids.set(m[1], (ids.get(m[1]) || 0) + 1);
for (const [id, count] of ids) check(count === 1, `docs/index.html has a duplicate id: ${id}`);
for (const m of landing.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
  const ref = m[1];
  if (ref.startsWith('#')) {
    if (ref.length > 1 && !ids.has(ref.slice(1))) errors.push(`docs/index.html has a broken in-page link: ${ref}`);
    continue;
  }
  if (/^(https?:|data:|mailto:)/.test(ref)) continue;
  const clean = ref.split('#')[0].split('?')[0];
  if (clean && !fs.existsSync(path.join(ROOT, 'docs', clean))) errors.push(`docs/index.html references a missing local file: ${ref}`);
}

// --- social preview metadata and PNG ---
check(landing.includes(`<meta property="og:image" content="${OG_URL}">`), 'docs/index.html og:image must be the absolute PNG social preview URL');
check(/<meta property="og:image:width" content="1200">/.test(landing), 'docs/index.html og:image:width must be 1200');
check(/<meta property="og:image:height" content="630">/.test(landing), 'docs/index.html og:image:height must be 630');
check(/<meta name="twitter:card" content="summary_large_image">/.test(landing), 'docs/index.html needs twitter:card summary_large_image');
const ogPath = path.join(ROOT, 'docs/assets/og.png');
check(fs.existsSync(ogPath), 'missing file: docs/assets/og.png');
if (fs.existsSync(ogPath)) {
  const png = fs.readFileSync(ogPath);
  const signature = png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  check(signature, 'docs/assets/og.png is not a PNG file');
  if (signature && png.length >= 24) {
    check(png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, 'docs/assets/og.png must be 1200x630');
  }
}

// --- license, notices, changelog ---
check(/MIT License/.test(license) && /Copyright \(c\) 2026 CRZX1337/.test(license), 'LICENSE is not the expected MIT license');
check(notice.includes('https://github.com/abd3lraouf/slither-bot'), 'NOTICE.md is missing the direct upstream repository URL');
check(notice.includes('slither-bot v3.3') && notice.includes('406296785a10398d8783eb74e2c2d598a729d72b'), 'NOTICE.md is missing the exact upstream version or commit');
check(/no `LICENSE` file/i.test(notice), 'NOTICE.md must record the upstream license status');
check(changelog.includes(`[${version}]`), 'CHANGELOG.md has no entry for the current version');

// --- analytics docs and offline simulation suite ---
check(fs.existsSync(path.join(ROOT, 'scripts/sim-test.js')), 'missing file: scripts/sim-test.js');
check(readme.includes('slitherMind.exportStats()'), 'README.md does not document exportStats()');
check(readme.includes('slitherMind.importStats(json)'), 'README.md does not document importStats(json)');
check(readme.includes('bun scripts/sim-test.js'), 'README.md does not document the simulation test command');
check(workflow.includes('bun scripts/sim-test.js'), 'validate.yml does not run scripts/sim-test.js');
check(landing.includes('JSON export'), 'docs/index.html does not mention JSON export');

if (errors.length) {
  console.error('Validation failed:');
  for (const err of errors) console.error(' - ' + err);
  process.exit(1);
}

console.log(`Validation passed: SlitherMind v${version}`);
console.log(`- metadata: ${Object.keys(meta).length} fields, ${METAFILE} synced, update/download URLs OK`);
console.log('- syntax: userscript parses');
console.log('- docs: versions, presets, slider labels, install/updater links, local links and og.png OK');
