#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

// Fetch the public, already-built DocC render JSON; Xcode is not needed here.
const cache = path.resolve(process.argv.slice(2).find(argument => !argument.startsWith('--')) || '../SDK/.sources/docc');
const reuseCache = process.argv.includes('--reuse-cache');
const modules = [
  { name: 'VoximplantCore', folder: 'core', origin: 'https://voximplant.com', cohort: 'published' },
  { name: 'VoximplantCalls', folder: 'calls', origin: 'https://voximplant.com', cohort: 'published' },
  { name: 'VoximplantVideoEffects', folder: 'videoeffects', origin: 'https://voximplant.com', cohort: 'published' },
];
fs.mkdirSync(cache, { recursive: true });
const queue = [];
const seen = new Set();
const pages = [];
const failures = [];
function enqueue(module, route) {
  const requestURL = `${module.origin}/docs/references/ios_v3/${module.folder}/data${route.toLowerCase()}.json`;
  if (!seen.has(requestURL)) { seen.add(requestURL); queue.push({ module, requestURL }); }
}
for (const module of modules) enqueue(module, `/documentation/${module.name}`);
function download(url, destination) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.platform === 'win32' ? 'curl.exe' : 'curl', [...(process.platform === 'win32' ? ['--ssl-no-revoke'] : []), '-fLsS', '--connect-timeout', '15', '--max-time', '45', '--retry', '2', url, '-o', destination], { windowsHide: true });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(error.trim() || `curl exit ${code}`)));
  });
}
let active = 0;
let done;
const completed = new Promise(resolve => { done = resolve; });
function schedule() {
  while (active < 8 && queue.length) {
    const item = queue.shift(); active++;
    processItem(item).finally(() => { active--; schedule(); if (!active && !queue.length) done(); });
  }
}
async function processItem({ module, requestURL }) {
  const file = `${crypto.createHash('sha256').update(requestURL).digest('hex')}.json`;
  const destination = path.join(cache, file);
  try {
    let validCache = false;
    if (reuseCache && fs.existsSync(destination)) {
      try { validCache = Boolean(JSON.parse(fs.readFileSync(destination, 'utf8')).identifier?.url); } catch { /* Refetch poisoned cache entries. */ }
    }
    if (!validCache) {
      const temporary = `${destination}.${process.pid}.partial`;
      try {
        await download(requestURL, temporary);
        if (!JSON.parse(fs.readFileSync(temporary, 'utf8')).identifier?.url) throw new Error('Response is not DocC render JSON');
        fs.renameSync(temporary, destination);
      } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
    }
    const bytes = fs.readFileSync(destination);
    const json = JSON.parse(bytes.toString('utf8'));
    if (!json.identifier?.url) throw new Error('Response is not DocC render JSON');
    pages.push({ module: module.name, cohort: module.cohort, requestURL, file, identifier: json.identifier.url, downloadedAt: fs.statSync(destination).mtime.toISOString(), sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
    for (const reference of Object.values(json.references || {})) {
      if (!reference.identifier?.startsWith('doc://com.voximplant.') || !reference.url?.startsWith('/documentation/')) continue;
      const targetModule = modules.find(candidate => reference.url.toLowerCase().startsWith(`/documentation/${candidate.name.toLowerCase()}`));
      if (targetModule) enqueue(targetModule, reference.url.split('#')[0]);
    }
    if (pages.length % 50 === 0) console.log(`Fetched ${pages.length} DocC pages (${queue.length} queued)`);
  } catch (error) { failures.push({ requestURL, error: error.message }); }
}
schedule();
await completed;
pages.sort((a, b) => a.identifier.localeCompare(b.identifier));
const manifest = { schemaVersion: 1, completedAt: new Date().toISOString(), cacheMode: reuseCache ? 'explicit-reuse' : 'refresh', modules, pages, failures };
fs.writeFileSync(path.join(cache, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ cache, pages: pages.length, failures }));
if (failures.length) process.exitCode = 1;
