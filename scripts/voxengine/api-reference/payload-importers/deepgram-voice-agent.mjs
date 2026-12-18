#!/usr/bin/env node
/**
 * Import Deepgram Voice Agent WebSocket server message shapes from AsyncAPI.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

import { parseVoxEngineTypings } from '../lib/voxengine-ast.mjs';
import {
  CACHE_DIR,
  applyProviderFile,
  collectEnumPublicKeys,
  deepgramVoiceAgentEnumKey,
  defaultSourceChecks,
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
const SOURCE_URL = 'https://raw.githubusercontent.com/deepgram/deepgram-api-specs/main/asyncapi.yml';
const DOCS_URL = 'https://developers.deepgram.com/reference/voice-agent/voice-agent';
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-deepgram-voice-agent.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-deepgram-voice-agent.json');

function resolveRef(doc, ref) {
  if (!ref?.startsWith('#/')) return null;
  if (ref.startsWith('#/components/messages/')) {
    return doc.components?.messages?.[ref.slice('#/components/messages/'.length)] || null;
  }
  return ref
    .slice(2)
    .split('/')
    .reduce((node, segment) => node?.[segment.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
}

function publishRefs(doc) {
  return doc.channels?.['/v1/agent/converse']?.publish?.message?.oneOf || [];
}

function docsUrlFor(messageName) {
  return `${DOCS_URL}#receive.${messageName}`;
}

function extract(doc, enumKeys) {
  const mapped = [];
  const unmapped = [];
  for (const item of publishRefs(doc)) {
    const message = resolveRef(doc, item.$ref);
    const messageName = message?.name || message?.title;
    const schema = resolveRef(doc, message?.payload?.$ref);
    if (!messageName || !schema) {
      unmapped.push({ ref: item.$ref, reason: 'missing message name or payload schema' });
      continue;
    }
    const voxKey = deepgramVoiceAgentEnumKey(messageName);
    if (!enumKeys.has(voxKey)) {
      unmapped.push({ messageName, reason: 'no matching Deepgram.VoiceAgent enum value', tried: voxKey });
      continue;
    }
    const fields = schemaPropsToFields(schema, 18);
    const fieldNames = fields.map((field) => field.name);
    mapped.push({
      voxKey,
      partnerEvent: messageName.replace(/^AgentV1/, ''),
      docsUrl: docsUrlFor(messageName),
      sourceCheckUrl: SOURCE_URL,
      description: message.description || message.summary || `Deepgram Voice Agent server message ${messageName}.`,
      sourceChecks: defaultSourceChecks(messageName, fieldNames),
      fields,
      example: { type: messageName.replace(/^AgentV1/, '') },
    });
  }
  return { mapped, unmapped };
}

async function main() {
  const { apply } = parseImporterArgs(process.argv.slice(2));
  const text = await fetchTextCached(SOURCE_URL, 'deepgram-voice-agent-asyncapi');
  const doc = YAML.parse(text);
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumKeys = collectEnumPublicKeys(ir);
  const { mapped, unmapped } = extract(doc, enumKeys);

  writeProposedYaml(PROPOSED_PATH, mapped);
  writeReport(REPORT_PATH, summarizeRun('deepgram-voice-agent', SOURCE_URL, mapped, unmapped));
  console.log(`Wrote ${PROPOSED_PATH} (${mapped.length} entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
  console.log(`Mapped: ${mapped.length}, unmapped: ${unmapped.length}`);

  if (apply && mapped.length > 0) {
    const appliedPath = applyProviderFile('deepgram', mapped, [], { sourceUrl: SOURCE_URL });
    console.log(`apply: merged ${mapped.length} providerPayloads entries into ${appliedPath}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
