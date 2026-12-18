#!/usr/bin/env node
/**
 * Import OpenAI Realtime server event payloads from the public TypeScript SDK
 * declarations. OpenAI's public OpenAPI spec is not the best source for
 * Realtime WebSocket events; the SDK has the discriminated unions we need.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Project, SyntaxKind } from 'ts-morph';
import YAML from 'yaml';

import { parseVoxEngineTypings } from '../lib/voxengine-ast.mjs';
import {
  CACHE_DIR,
  PROVIDER_PAYLOADS_DIR,
  applyProviderFile,
  collectEnumPublicKeys,
  defaultSourceChecks,
  ensureCacheDir,
  fetchTextCached,
  hasExactEnumPublicKey,
  openAiRealtimeEnumKey,
  parseImporterArgs,
  schemaTypeToString,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-openai-realtime.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-openai-realtime.json');
const APPLIED_PATH = path.join(PROVIDER_PAYLOADS_DIR, 'openai.yml');

// Intentionally unpinned: jsdelivr resolves the bare package (no @version)
// to whatever is currently published as `latest` on npm, so this importer
// always reads against the newest OpenAI Realtime SDK. `--check` (see below)
// is what guards against upstream breaking changes slipping through
// unnoticed - see resolveSdkVersion() for the human-readable version string.
const SDK_DTS_URL = 'https://cdn.jsdelivr.net/npm/openai/resources/realtime/realtime.d.ts';
const NPM_LATEST_URL = 'https://registry.npmjs.org/openai/latest';
const DOCS_URL = 'https://developers.openai.com/api/reference/resources/realtime/server-events';

/**
 * Best-effort resolution of the actual `openai` version jsdelivr served for
 * this run, purely for human-readable messages (report, --check failures).
 * Never throws: version drift detection must still work if npm is down.
 */
async function resolveSdkVersion() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(NPM_LATEST_URL, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return 'unknown';
    const json = await res.json();
    return json.version || 'unknown';
  } catch {
    return 'unknown';
  }
}

function loadAppliedPayloads() {
  if (!fs.existsSync(APPLIED_PATH)) return {};
  const doc = YAML.parse(fs.readFileSync(APPLIED_PATH, 'utf-8')) || {};
  return doc.providerPayloads || {};
}

/**
 * Compare the freshly-mapped events (from the SDK fetched just now) against
 * what's currently published in provider-payloads/openai.yml. Only flag
 * changes that would make already-published docs wrong or misleading:
 *   - a documented event no longer resolves against the current SDK+typings
 *     (renamed or removed upstream)
 *   - a documented field disappeared from an event we still publish
 *   - a documented field's type changed shape
 * Brand-new events/fields that simply don't exist yet in openai.yml are
 * *not* critical - that's expected drift, surfaced separately as a
 * non-blocking "new events available" note.
 */
function diffCriticalChanges(applied, mapped) {
  const freshByKey = new Map(mapped.map((entry) => [entry.voxKey, entry]));
  const critical = [];

  for (const [voxKey, appliedEntry] of Object.entries(applied)) {
    const fresh = freshByKey.get(voxKey);
    if (!fresh) {
      critical.push(`${voxKey}: no longer resolves against the current OpenAI Realtime SDK (event renamed or removed upstream)`);
      continue;
    }

    const freshFields = new Map(fresh.fields.map((field) => [field.name, field.type]));
    for (const field of appliedEntry.fields || []) {
      if (!freshFields.has(field.name)) {
        critical.push(`${voxKey}: field \`${field.name}\` no longer exists upstream`);
        continue;
      }
      const freshType = freshFields.get(field.name);
      if (field.type && freshType && field.type !== freshType) {
        critical.push(`${voxKey}: field \`${field.name}\` type changed (was \`${field.type}\`, now \`${freshType}\`)`);
      }
    }
  }

  return critical;
}

function createSourceFile(dtsText) {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: {
      strict: false,
      skipLibCheck: true,
    },
  });
  return project.createSourceFile('openai-realtime.d.ts', dtsText);
}

function flattenUnionRefs(typeNode) {
  if (!typeNode) return [];
  if (typeNode.getKind() === SyntaxKind.UnionType) {
    return typeNode.getTypeNodes().flatMap(flattenUnionRefs);
  }
  return [typeNode.getText().replace(/\s+/g, '')].filter(Boolean);
}

function findInterface(sourceFile, ref) {
  if (!ref.includes('.')) return sourceFile.getInterface(ref) || null;
  const [namespaceName, interfaceName] = ref.split('.');
  const namespaceDecl = sourceFile.getModules().find((mod) => mod.getName() === namespaceName);
  return namespaceDecl?.getInterface(interfaceName) || null;
}

function jsDocText(node) {
  return (node.getJsDocs?.() || [])
    .map((doc) => doc.getDescription().trim())
    .filter(Boolean)
    .join('\n\n');
}

function literalTypeValue(property) {
  const text = property.getTypeNode()?.getText() || '';
  return /^['"](.+)['"]$/.exec(text)?.[1] || '';
}

function typeNodeToSchema(typeText) {
  const text = String(typeText || '').trim();
  const literal = /^['"](.+)['"]$/.exec(text);
  if (literal) return { const: literal[1] };
  if (/^Array<(.+)>$/.test(text)) return { type: 'array', items: { type: RegExp.$1 } };
  if (text.endsWith('[]')) return { type: 'array', items: { type: text.slice(0, -2) } };
  if (text.includes('|')) return { anyOf: text.split('|').map((part) => typeNodeToSchema(part.trim())) };
  if (['string', 'number', 'boolean', 'object', 'null'].includes(text)) return { type: text };
  return { type: text.replace(/^RealtimeAPI\./, '') || 'object' };
}

function fieldsFromInterface(iface) {
  return iface.getProperties().map((prop) => {
    const name = prop.getName();
    return {
      name,
      type: schemaTypeToString(typeNodeToSchema(prop.getTypeNode()?.getText() || 'unknown')),
      optional: prop.hasQuestionToken(),
      description: jsDocText(prop) || (name === 'type' ? 'Event type identifier.' : 'OpenAI Realtime event field.'),
    };
  });
}

function docsUrlFor(partnerType) {
  return `${DOCS_URL}#${partnerType.replace(/[._]/g, '-')}`;
}

function exampleValue(type) {
  const text = String(type);
  if (text.includes('number')) return 0;
  if (text.includes('boolean')) return false;
  if (text.endsWith('[]')) return [];
  if (text.includes('object') || /^[A-Z]/.test(text)) return {};
  return 'string';
}

function exampleFor(partnerType, fields) {
  const example = { type: partnerType };
  for (const field of fields) {
    if (field.name === 'type' || field.optional) continue;
    example[field.name] = exampleValue(field.type);
  }
  return example;
}

function extractRealtimeServerEvents(dtsText, enumKeys) {
  const sourceFile = createSourceFile(dtsText);
  const alias = sourceFile.getTypeAliasOrThrow('RealtimeServerEvent');
  const refs = flattenUnionRefs(alias.getTypeNodeOrThrow());
  const mapped = [];
  const unmapped = [];

  for (const ref of refs) {
    const iface = findInterface(sourceFile, ref);
    if (!iface) {
      unmapped.push({ ref, reason: 'interface not found in OpenAI realtime.d.ts' });
      continue;
    }
    const typeProperty = iface.getProperties().find((prop) => prop.getName() === 'type');
    const partnerEvent = typeProperty ? literalTypeValue(typeProperty) : '';
    if (!partnerEvent) {
      unmapped.push({ ref, reason: 'missing literal type property' });
      continue;
    }
    const voxKey = openAiRealtimeEnumKey(partnerEvent);
    if (!hasExactEnumPublicKey(enumKeys, voxKey)) {
      unmapped.push({ ref, partnerEvent, reason: 'no matching OpenAI.RealtimeAPI enum value', tried: voxKey });
      continue;
    }
    const fields = fieldsFromInterface(iface);
    const fieldNames = fields.map((field) => field.name);
    mapped.push({
      voxKey,
      partnerEvent,
      docsUrl: docsUrlFor(partnerEvent),
      sourceCheckUrl: SDK_DTS_URL,
      description: jsDocText(iface) || `OpenAI Realtime server event \`${partnerEvent}\`.`,
      sourceChecks: defaultSourceChecks(partnerEvent, fieldNames),
      fields,
      example: exampleFor(partnerEvent, fields),
    });
  }

  return { mapped, unmapped, refs };
}

async function main() {
  const { apply, check } = parseImporterArgs(process.argv.slice(2));
  ensureCacheDir();
  const dtsText = await fetchTextCached(SDK_DTS_URL, 'openai-realtime-dts');
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumKeys = collectEnumPublicKeys(ir);
  const { mapped, unmapped, refs } = extractRealtimeServerEvents(dtsText, enumKeys);
  const sdkVersion = await resolveSdkVersion();

  if (mapped.length === 0) {
    console.error('openai-realtime: no RealtimeServerEvent entries mapped to OpenAI.RealtimeAPI.* enum values.');
    console.error('Unmapped sample:', unmapped.slice(0, 10));
    process.exit(1);
  }

  if (check) {
    const applied = loadAppliedPayloads();
    const critical = diffCriticalChanges(applied, mapped);
    const newEvents = mapped.filter((entry) => !applied[entry.voxKey]);

    if (newEvents.length > 0) {
      console.log(
        `openai-realtime: openai@${sdkVersion} exposes ${newEvents.length} server event(s) not yet documented: ${
          newEvents.map((entry) => entry.voxKey).join(', ')
        }`,
      );
      console.log('Not a failure - run when convenient: npm run api-ref:voxengine:import-payloads -- --provider=openai-realtime --apply');
    }

    if (critical.length > 0) {
      console.error(
        `openai-realtime: openai@${sdkVersion} changed something the OpenAI connector docs already publish (${critical.length} issue(s)):`,
      );
      for (const issue of critical) console.error(`- ${issue}`);
      console.error('');
      console.error('This job failed because of an upstream OpenAI SDK change, not a VoxEngine typings problem.');
      console.error('Review scripts/voxengine/api-reference/provider-payloads/openai.yml against the new SDK, then run:');
      console.error('  npm run api-ref:voxengine:import-payloads -- --provider=openai-realtime --apply');
      console.error('  npm run api-ref:voxengine:test-payloads');
      process.exit(1);
    }

    console.log(`openai-realtime: openai@${sdkVersion} - no breaking changes vs. published provider payload metadata.`);
    return;
  }

  writeProposedYaml(PROPOSED_PATH, mapped);
  writeReport(
    REPORT_PATH,
    summarizeRun('openai-realtime', SDK_DTS_URL, mapped, unmapped, { discoveredRefs: refs.length, sdkVersion }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (${mapped.length} entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
  console.log(`Mapped: ${mapped.length}, unmapped: ${unmapped.length}, openai SDK version: ${sdkVersion}`);

  if (apply) {
    const appliedPath = applyProviderFile('openai', mapped, [], { sourceUrl: SDK_DTS_URL, sdkVersion });
    console.log(`apply: merged ${mapped.length} providerPayloads entries into ${appliedPath}`);
    console.log('Suggested: npm run api-ref:voxengine:test-payloads');
  } else {
    console.log('Suggested merge: npm run api-ref:voxengine:import-payloads -- --provider=openai-realtime --apply');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
