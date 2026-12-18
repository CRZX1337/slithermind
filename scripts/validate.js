#!/usr/bin/env bun
// Dependency-free validation for the SlitherMind repository.
// Run with: bun scripts/validate.js
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const USERSCRIPT = 'slither-ai-bot.user.js';
const RAW_URL = 'https://raw.githubusercontent.com/CRZX1337/slithermind/main/slither-ai-bot.user.js';
const LANDING_URL = 'https://crzx1337.github.io/slithermind/';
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

const script = read(USERSCRIPT);
const readme = read('README.md');
const license = read('LICENSE');
const landing = read('docs/index.html');

// --- userscript metadata ---
const block = /\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/.exec(script);
check(!!block, 'userscript metadata block not found');
const meta = {};
if (block) {
  for (const line of block[1].split(/\r?\n/)) {
    const m = /^\/\/\s+@([\w-]+)\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    (meta[m[1]] ||= []).push(m[2]);
  }
}
const one = (key) => (meta[key] && meta[key][0]) || '';
for (const key of ['name', 'namespace', 'version', 'description', 'author', 'license', 'updateURL', 'downloadURL', 'match']) {
  check(one(key).length > 0, `metadata @${key} is missing`);
}
const version = one('version');
check(/^\d+\.\d+\.\d+$/.test(version), `@version is not semver: ${version || '(empty)'}`);
const runtimeVersion = /const VERSION = '([^']+)'/.exec(script);
check(!!runtimeVersion, 'runtime VERSION constant not found');
check(runtimeVersion && runtimeVersion[1] === version, `runtime VERSION (${runtimeVersion && runtimeVersion[1]}) differs from @version (${version})`);
check(one('updateURL') === RAW_URL, `@updateURL must be ${RAW_URL}`);
check(one('downloadURL') === RAW_URL, `@downloadURL must be ${RAW_URL}`);
check((meta.match || []).includes('*://slither.io/*'), 'missing @match *://slither.io/*');
check((meta.match || []).includes('*://slither.com/io*'), 'missing @match *://slither.com/io*');
check(one('grant') === 'none', '@grant none is required');
check(one('license') === 'MIT', '@license must be MIT');
check(one('namespace') === 'https://github.com/CRZX1337/slithermind', '@namespace must point to the public repository');

// --- JavaScript syntax ---
try {
  new Function(script);
} catch (err) {
  errors.push(`userscript syntax error: ${err.message}`);
}

// --- documentation and links ---
check(readme.includes(RAW_URL), 'README.md does not contain the raw install URL');
check(readme.includes(LANDING_URL), 'README.md does not contain the landing page URL');
check(/\[!\[Install[^\]]*\]\([^)]*\)\]\(https:\/\/raw\.githubusercontent\.com\/CRZX1337\/slithermind\/main\/slither-ai-bot\.user\.js\)/.test(readme), 'README.md install button is missing or malformed');
check(landing.includes(RAW_URL), 'docs/index.html does not contain the raw install URL');
check(landing.includes('https://www.tampermonkey.net/'), 'docs/index.html does not link to Tampermonkey');
check(/MIT License/.test(license) && /CRZX1337/.test(license), 'LICENSE is not the expected MIT license');
check(read('NOTICE.md').length > 0, 'NOTICE.md is missing');
check(read('CHANGELOG.md').includes(`[${version}]`), 'CHANGELOG.md has no entry for the current version');

if (errors.length) {
  console.error('Validation failed:');
  for (const err of errors) console.error(' - ' + err);
  process.exit(1);
}

console.log(`Validation passed: SlitherMind v${version}`);
console.log(`- metadata: ${Object.keys(meta).length} fields, update/download URLs OK`);
console.log('- syntax: userscript parses');
console.log('- links: README and landing page install buttons OK');
