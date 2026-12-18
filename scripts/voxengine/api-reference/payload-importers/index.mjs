#!/usr/bin/env node
/**
 * Orchestrate payload importers: --provider=<id> [--apply] [--dry-run] [--check] [--source=remote|package|snapshot]
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PROVIDERS = {
  'grok-xai': 'grok-xai.mjs',
  'openai-realtime': 'openai-realtime.mjs',
  'gemini-live': 'gemini-live.mjs',
  'deepgram-voice-agent': 'deepgram-voice-agent.mjs',
  'elevenlabs-agents': 'elevenlabs-agents.mjs',
  'inworld-tts': 'inworld-tts.mjs',
  'cartesia-tts': 'cartesia-tts.mjs',
  'ultravox-data-messages': 'ultravox-data-messages.mjs',
  'yandex-realtime': 'yandex-realtime.mjs',
};

function parseArgs(argv) {
  let provider;
  const passthrough = [];
  for (const a of argv) {
    if (a.startsWith('--provider=')) provider = a.slice('--provider='.length);
    else passthrough.push(a);
  }
  return { provider, passthrough };
}

function runChild(scriptName, extraArgs) {
  const scriptPath = path.join(__dirname, scriptName);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...extraArgs], {
      stdio: 'inherit',
      cwd: path.resolve(__dirname, '../../..'),
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${scriptName} exited with ${code}`));
    });
  });
}

async function main() {
  const { provider, passthrough } = parseArgs(process.argv.slice(2));
  if (!provider || !PROVIDERS[provider]) {
    console.error(`Usage: node payload-importers/index.mjs --provider=${Object.keys(PROVIDERS).join('|')} [--apply] [--dry-run] [--check] [--source=remote|package|snapshot] [--out=<path>]`);
    process.exit(2);
  }
  const script = PROVIDERS[provider];
  await runChild(script, passthrough);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
