#!/usr/bin/env node
/**
 * Low-confidence Ultravox data message report. Ultravox documents the protocol,
 * but no stable raw schema source was found during PR37 research.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CACHE_DIR,
  fetchTextCached,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_URL = 'https://docs.ultravox.ai/apps/datamessages';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-ultravox-data-messages.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-ultravox-data-messages.json');

const KNOWN_MESSAGES = [
  'ForcedAgentMessage',
  'HangUp',
  'SetOutputMedium',
  'Ping',
  'ClientToolResult',
  'DataConnectionToolResult',
  'UserTextMessage',
  'SpawnThread',
  'CallStarted',
  'Transcript',
  'PlaybackClearBuffer',
  'Pong',
  'State',
  'ThreadSpawned',
  'ThreadRejected',
  'ThreadTerminated',
];

async function main() {
  const text = await fetchTextCached(SOURCE_URL, 'ultravox-data-messages-docs');
  const unmapped = KNOWN_MESSAGES.map((message) => ({
    message,
    reason: 'manual review required; no stable raw schema source found',
  }));
  writeProposedYaml(PROPOSED_PATH, []);
  writeReport(
    REPORT_PATH,
    summarizeRun('ultravox-data-messages', SOURCE_URL, [], unmapped, {
      mode: 'report-only',
      sourceContainsKnownMessages: KNOWN_MESSAGES.filter((message) => text.includes(message)),
    }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (report-only; 0 mapped entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
