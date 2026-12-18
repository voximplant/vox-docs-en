#!/usr/bin/env node
/**
 * Import xAI Voice Realtime server message shapes into providerPayloads metadata.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseVoxEngineTypings } from '../lib/voxengine-ast.mjs';
import {
  CACHE_DIR,
  applyProviderFile,
  collectEnumPublicKeys,
  defaultSourceChecks,
  docsAnchorXai,
  ensureCacheDir,
  fetchJsonCached,
  grokVoiceAgentEnumKey,
  parseImporterArgs,
  schemaPropsToFields,
  summarizeRun,
  todayStamp,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const SCHEMA_URL = 'https://docs.x.ai/voice-realtime.ws.json';

const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-grok-xai.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-grok-xai.json');

async function fetchSchema() {
  return fetchJsonCached(SCHEMA_URL, 'grok-xai-schema');
}

function parseSchema(raw) {
  if (!raw || !Array.isArray(raw.serverMessages)) {
    throw new Error('xAI schema: missing serverMessages[]');
  }
  return raw.serverMessages
    .map((msg) => ({
      partnerType: msg.type,
      description: msg.description || '',
      schema: msg.schema || {},
      example: msg.example && typeof msg.example === 'object' ? msg.example : { type: msg.type },
    }))
    .filter((m) => m.partnerType);
}

function mapToVoxEngine(partnerEvents, enumValues) {
  const mapped = [];
  const unmapped = [];

  for (const ev of partnerEvents) {
    const key = grokVoiceAgentEnumKey(ev.partnerType);
    if (!key || !enumValues.has(key)) {
      unmapped.push({ partnerType: ev.partnerType, reason: 'no matching XAI.VoiceAgentAPI enum value', tried: key });
      continue;
    }
    const fields = schemaPropsToFields(ev.schema, 14);
    const fieldNames = fields.map((f) => f.name);
    mapped.push({
      voxKey: key,
      partnerEvent: ev.partnerType,
      docsUrl: docsAnchorXai(ev.partnerType),
      sourceCheckUrl: SCHEMA_URL,
      description: ev.description || `Server event \`${ev.partnerType}\` from xAI Voice Realtime.`,
      sourceChecks: defaultSourceChecks(ev.partnerType, fieldNames),
      fields,
      example: ev.example,
    });
  }

  return { mapped, unmapped };
}

async function main() {
  const { apply } = parseImporterArgs(process.argv.slice(2));
  const stamp = todayStamp();

  const rawSchema = await fetchSchema();
  const partnerEvents = parseSchema(rawSchema);
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumValues = collectEnumPublicKeys(ir);
  const { mapped, unmapped } = mapToVoxEngine(partnerEvents, enumValues);

  if (mapped.length === 0) {
    console.error('grok-xai: no server events mapped to XAI.VoiceAgentAPI.* enum values. Unmapped sample:', unmapped.slice(0, 5));
    process.exit(1);
  }

  writeProposedYaml(PROPOSED_PATH, mapped);
  writeReport(REPORT_PATH, summarizeRun('grok-xai', SCHEMA_URL, mapped, unmapped, { stamp }));
  console.log(`Wrote ${PROPOSED_PATH} (${mapped.length} entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);

  console.log(`Mapped: ${mapped.length}, unmapped: ${unmapped.length}`);
  if (unmapped.length) {
    console.log('Unmapped partner types (first 15):');
    for (const u of unmapped.slice(0, 15)) {
      console.log(`  - ${u.partnerType} (${u.reason}, tried ${u.tried})`);
    }
  }

  if (apply) {
    const appliedPath = applyProviderFile('grok-xai', mapped, [], { sourceUrl: SCHEMA_URL, stamp });
    console.log(`apply: merged ${mapped.length} providerPayloads entries into ${appliedPath}`);
    console.log('Suggested: npm run api-ref:voxengine:test-payloads');
  } else {
    console.log('Suggested merge: npm run api-ref:voxengine:import-payloads -- --provider=grok-xai --apply');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
