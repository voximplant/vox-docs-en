#!/usr/bin/env node
/**
 * Build a proposed method payload entry for Inworld TTS WebSocket messages.
 * The official docs page embeds AsyncAPI; this importer keeps it as source
 * evidence and applies only the stable VoxEngine method payload.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

import {
  CACHE_DIR,
  applyProviderFile,
  fetchTextCached,
  parseImporterArgs,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_URL = 'https://docs.inworld.ai/api-reference/ttsAPI/texttospeech/synthesize-speech-websocket';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-inworld-tts.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-inworld-tts.json');

function extractEmbeddedAsyncApi(markdown) {
  const match = /```yaml[^\n]*\n([\s\S]*?)\n```/.exec(markdown);
  return match?.[1] || '';
}

function countMessages(asyncApiText) {
  try {
    const doc = YAML.parse(asyncApiText);
    return Object.keys(doc?.components?.messages || {}).length;
  } catch {
    return 0;
  }
}

function methodEntries() {
  return [
    {
      methodFqn: 'Inworld.RealtimeTTSPlayer.send',
      paramName: 'parameters',
      docsUrl: SOURCE_URL,
      description:
        'Inworld TTS WebSocket message. Common shapes create a context, send text, flush a context, or close a context. Server responses include context creation, audio chunks, flush completion, and context close results.',
      sourceChecks: ['send_text', 'flush_context', 'close_context', 'contextId'],
      example: {
        send_text: {
          text: 'Hello, what a wonderful day to be a text-to-speech model!',
          flush_context: {},
        },
        contextId: 'ctx-1',
      },
    },
  ];
}

async function main() {
  const { apply } = parseImporterArgs(process.argv.slice(2));
  const markdown = await fetchTextCached(SOURCE_URL, 'inworld-tts-docs');
  const asyncApiText = extractEmbeddedAsyncApi(markdown);
  const methods = methodEntries();
  const mapped = [];
  const unmapped = asyncApiText
    ? []
    : [{ source: SOURCE_URL, reason: 'embedded AsyncAPI YAML block was not found' }];

  writeProposedYaml(PROPOSED_PATH, mapped, methods);
  writeReport(
    REPORT_PATH,
    summarizeRun('inworld-tts', SOURCE_URL, mapped, unmapped, {
      methodPayloads: methods.length,
      embeddedAsyncApiMessages: countMessages(asyncApiText),
    }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (${methods.length} method payload entry).`);
  console.log(`Wrote ${REPORT_PATH}.`);

  if (apply) {
    const appliedPath = applyProviderFile('inworld', mapped, methods, { sourceUrl: SOURCE_URL });
    console.log(`apply: merged ${methods.length} methodPayloads entries into ${appliedPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
