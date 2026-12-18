#!/usr/bin/env node
/**
 * Low-confidence Yandex Realtime report. Public Yandex AI Studio event pages
 * often require robot verification, so PR37 keeps Yandex enrichment manual.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CACHE_DIR, summarizeRun, writeProposedYaml, writeReport } from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_URL = 'https://yandex.cloud/en/docs/ai-studio/serverEvents/';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-yandex-realtime.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-yandex-realtime.json');

const MANUAL_EVENTS = [
  'Unknown',
  'HTTPResponse',
  'WebSocketError',
  'ConnectorInformation',
  'Error',
];

async function main() {
  const unmapped = MANUAL_EVENTS.map((eventName) => ({
    eventName,
    reason: 'manual snapshot required; public docs access is not stable enough for automated ingestion',
  }));
  writeProposedYaml(PROPOSED_PATH, []);
  writeReport(
    REPORT_PATH,
    summarizeRun('yandex-realtime', SOURCE_URL, [], unmapped, {
      mode: 'manual-snapshot-only',
    }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (manual snapshot only; 0 mapped entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
