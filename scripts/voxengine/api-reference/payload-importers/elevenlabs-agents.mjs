#!/usr/bin/env node
/**
 * Import ElevenLabs Agents WebSocket server message shapes from pinned AsyncAPI.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

import { parseVoxEngineTypings } from '../lib/voxengine-ast.mjs';
import {
  CACHE_DIR,
  applyProviderFile,
  collectEnumPublicKeys,
  defaultSourceChecks,
  elevenLabsAgentEnumKey,
  fetchTextCached,
  parseImporterArgs,
  schemaPropsToFields,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const SOURCE_URL = 'https://raw.githubusercontent.com/elevenlabs/packages/f61e7282/packages/types/schemas/agent.asyncapi.yaml';
const DOCS_URL = 'https://elevenlabs.io/docs/eleven-agents/api-reference/eleven-agents/websocket';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-elevenlabs-agents.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-elevenlabs-agents.json');

function resolveRef(doc, ref) {
  if (!ref?.startsWith('#/')) return null;
  return ref
    .slice(2)
    .split('/')
    .reduce((node, segment) => node?.[segment.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
}

function publishRefs(doc) {
  const channel = Object.values(doc.channels || {})[0];
  return channel?.publish?.message?.oneOf || [];
}

function eventTypeFromSchema(schema) {
  return schema?.properties?.type?.const || schema?.properties?.type?.enum?.[0] || '';
}

function extract(doc, enumKeys) {
  const mapped = [];
  const unmapped = [];
  for (const item of publishRefs(doc)) {
    const message = resolveRef(doc, item.$ref);
    const schema = resolveRef(doc, message?.payload?.$ref);
    const partnerEvent = eventTypeFromSchema(schema);
    if (!message || !schema || !partnerEvent) {
      unmapped.push({ ref: item.$ref, reason: 'missing message payload schema or literal type' });
      continue;
    }
    const voxKey = elevenLabsAgentEnumKey(partnerEvent);
    if (!enumKeys.has(voxKey)) {
      unmapped.push({ partnerEvent, reason: 'no matching ElevenLabs.Agents enum value', tried: voxKey });
      continue;
    }
    const fields = schemaPropsToFields(schema, 18);
    const fieldNames = fields.map((field) => field.name);
    mapped.push({
      voxKey,
      partnerEvent,
      docsUrl: DOCS_URL,
      sourceCheckUrl: SOURCE_URL,
      description: message.summary || message.description || `ElevenLabs Agents server message \`${partnerEvent}\`.`,
      sourceChecks: defaultSourceChecks(partnerEvent, fieldNames),
      fields,
      example: { type: partnerEvent },
    });
  }
  return { mapped, unmapped };
}

async function main() {
  const { apply } = parseImporterArgs(process.argv.slice(2));
  const text = await fetchTextCached(SOURCE_URL, 'elevenlabs-agents-asyncapi');
  const doc = YAML.parse(text);
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumKeys = collectEnumPublicKeys(ir);
  const { mapped, unmapped } = extract(doc, enumKeys);

  writeProposedYaml(PROPOSED_PATH, mapped);
  writeReport(REPORT_PATH, summarizeRun('elevenlabs-agents', SOURCE_URL, mapped, unmapped));
  console.log(`Wrote ${PROPOSED_PATH} (${mapped.length} entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
  console.log(`Mapped: ${mapped.length}, unmapped: ${unmapped.length}`);

  if (apply && mapped.length > 0) {
    const appliedPath = applyProviderFile('elevenlabs', mapped, [], { sourceUrl: SOURCE_URL });
    console.log(`apply: merged ${mapped.length} providerPayloads entries into ${appliedPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
