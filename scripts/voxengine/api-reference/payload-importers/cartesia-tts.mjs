#!/usr/bin/env node
/**
 * Generate a report/proposed metadata for Cartesia TTS WebSocket messages.
 * Cartesia's TTS docs embed AsyncAPI; the current VoxEngine Cartesia surface is
 * agent-oriented, so this importer runs in report mode unless a matching method
 * payload is added to typings/config later.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

import {
  CACHE_DIR,
  fetchTextCached,
  parseImporterArgs,
  schemaPropsToFields,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_URL = 'https://docs.cartesia.ai/api-reference/tts/websocket';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-cartesia-tts.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-cartesia-tts.json');

function extractEmbeddedAsyncApi(markdown) {
  const match = /```yaml[^\n]*\n([\s\S]*?)\n```/.exec(markdown);
  return match?.[1] || '';
}

function messageSummaries(asyncApiText) {
  if (!asyncApiText) return [];
  const doc = YAML.parse(asyncApiText);
  const operations = doc?.operations || [];
  const messages = [];
  for (const op of operations) {
    for (const message of op.messages || []) {
      const payload = Array.isArray(message.payload) ? message.payload[0] : message.payload;
      messages.push({
        id: message.id,
        title: message.title,
        action: op.type || op.action,
        fields: schemaPropsToFields(payload, 10).map((field) => field.name),
      });
    }
  }
  return messages;
}

async function main() {
  parseImporterArgs(process.argv.slice(2));
  const markdown = await fetchTextCached(SOURCE_URL, 'cartesia-tts-docs');
  const asyncApiText = extractEmbeddedAsyncApi(markdown);
  const summaries = messageSummaries(asyncApiText);
  const unmapped = summaries.map((message) => ({
    message: message.id || message.title,
    reason: 'Cartesia TTS WebSocket schema has no current VoxEngine method/event mapping in PR37',
  }));

  writeProposedYaml(PROPOSED_PATH, []);
  writeReport(
    REPORT_PATH,
    summarizeRun('cartesia-tts', SOURCE_URL, [], unmapped, {
      embeddedAsyncApiMessages: summaries.length,
      messages: summaries,
      mode: 'report-only',
    }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (report-only; 0 mapped entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
