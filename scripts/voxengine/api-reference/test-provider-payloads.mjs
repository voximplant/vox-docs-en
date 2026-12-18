#!/usr/bin/env node
/**
 * Validate curated provider payload metadata.
 *
 * This intentionally checks both local consistency (typings/config/rendered
 * MDX) and external docs availability. It cannot auto-fix partner docs drift,
 * but it should fail loudly when a curated enrichment points at a broken or
 * substantially changed source page.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseVoxEngineTypings } from './lib/voxengine-ast.mjs';
import { buildReferenceModel } from './lib/reference-model.mjs';
import { renderVoxEngineMdx } from './lib/mdx-renderer.mjs';
import { loadReferenceConfig } from './lib/reference-config.mjs';
import { isVendorDeniedName } from '../../shared/int-vendor-filter.mjs';
import { assertRendererEnrichmentFixtures } from './test-renderer-enrichments.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const CONFIG_PATH = path.join(__dirname, 'voxengine-reference.config.yml');

const CHECK_URLS = process.env.VOXENGINE_PAYLOAD_SKIP_URLS !== '1';
const FAIL_TODO = process.env.VOXENGINE_PAYLOAD_FAIL_TODO === '1';
const argv = new Set(process.argv.slice(2));
/** Default: skip TODO stubs (allow CI to pass). Pass --fail-todo to enforce. */
const ALLOW_TODO = !FAIL_TODO && !argv.has('--fail-todo');

const errors = [];

function fail(message) {
  errors.push(message);
}

function loadConfig() {
  return loadReferenceConfig(CONFIG_PATH);
}

function collectEnumValues(ir) {
  const values = new Map();

  function addEnum(en) {
    for (const value of en.values || []) {
      values.set(stripQuotes(value.value), {
        enumName: en.qualifiedName,
        valueName: value.name,
      });
    }
  }

  function walkNamespace(ns) {
    ns.enums?.forEach(addEnum);
    ns.subNamespaces?.forEach(walkNamespace);
  }

  ir.enums?.forEach(addEnum);
  ir.namespaces?.forEach(walkNamespace);
  return values;
}

function stripQuotes(value) {
  return String(value || '').replace(/^['"]|['"]$/g, '');
}

function isTodoDescription(description) {
  if (description == null) return false;
  const s = String(description);
  return s === 'TODO — manual review needed' || s.startsWith('TODO');
}

function collectAllClasses(ir) {
  const out = [...(ir.classes || []), ...(ir.privateClasses || [])];
  function walk(ns) {
    out.push(...(ns.classes || []), ...(ns.privateClasses || []));
    (ns.subNamespaces || []).forEach(walk);
  }
  (ir.namespaces || []).forEach(walk);
  return out;
}

function collectAllInterfaces(ir) {
  const out = [...(ir.interfaces || []), ...(ir.privateInterfaces || [])];
  function walk(ns) {
    out.push(...(ns.interfaces || []), ...(ns.privateInterfaces || []));
    (ns.subNamespaces || []).forEach(walk);
  }
  (ir.namespaces || []).forEach(walk);
  return out;
}

/**
 * @param {string} fqn e.g. XAI.VoiceAgentAPIClient.conversationItemCreate
 */
function findMethod(ir, fqn) {
  const functions = [...(ir.functions || [])];
  const walkFunctions = (ns) => {
    functions.push(...(ns.functions || []));
    (ns.subNamespaces || []).forEach(walkFunctions);
  };
  (ir.namespaces || []).forEach(walkFunctions);
  const fn = functions.find((entry) => entry.qualifiedName === fqn || (!entry.parentNamespace && entry.name === fqn));
  if (fn) return {classFqn: fn.parentNamespace || null, method: fn, inheritedFrom: null};
  const lastDot = fqn.lastIndexOf('.');
  if (lastDot <= 0) return null;
  const classFqn = fqn.slice(0, lastDot);
  const methodName = fqn.slice(lastDot + 1);
  for (const cls of collectAllClasses(ir)) {
    if (cls.qualifiedName !== classFqn) continue;
    const own = cls.members?.methods?.find((m) => m.name === methodName);
    if (own) return { classFqn, method: own, inheritedFrom: null };
    const inh = cls.inheritedMembers?.methods?.find((m) => m.name === methodName);
    if (inh) return { classFqn, method: inh, inheritedFrom: inh.inheritedFrom || null };
  }
  return null;
}

function findInterfaceProperty(ir, fqn) {
  const lastDot = fqn.lastIndexOf('.');
  if (lastDot <= 0) return null;
  const interfaceFqn = fqn.slice(0, lastDot);
  const propertyName = fqn.slice(lastDot + 1);
  for (const iface of collectAllInterfaces(ir)) {
    if (iface.qualifiedName !== interfaceFqn) continue;
    const properties = [
      ...(iface.members?.properties || []),
      ...(iface.inheritedMembers?.properties || []),
    ];
    const property = properties.find((item) => item.name === propertyName);
    return property ? { interfaceFqn, property } : null;
  }
  return null;
}

function assertPayloadShape(eventValue, payload) {
  if (!payload || typeof payload !== 'object') {
    fail(`${eventValue}: payload metadata must be an object`);
    return;
  }

  for (const fieldName of ['partnerEvent', 'docsUrl', 'description']) {
    if (!payload[fieldName]) fail(`${eventValue}: missing ${fieldName}`);
  }

  try {
    // Validate URL syntax early; fetch below validates reachability.
    new URL(payload.docsUrl);
  } catch {
    fail(`${eventValue}: docsUrl is not a valid URL (${payload.docsUrl})`);
  }

  if (!Array.isArray(payload.fields) || payload.fields.length === 0) {
    fail(`${eventValue}: fields must be a non-empty array`);
  } else {
    for (const field of payload.fields) {
      for (const fieldName of ['name', 'type', 'description']) {
        if (!field[fieldName]) fail(`${eventValue}: field ${JSON.stringify(field)} missing ${fieldName}`);
      }
    }
  }

  if (!Array.isArray(payload.sourceChecks) || payload.sourceChecks.length === 0) {
    fail(`${eventValue}: sourceChecks must include at least one expected token from the partner docs page`);
  }
}

function assertMethodPayloadShape(methodFqn, payload) {
  if (!payload || typeof payload !== 'object') {
    fail(`${methodFqn}: method payload metadata must be an object`);
    return;
  }
  for (const fieldName of ['paramName', 'docsUrl', 'description']) {
    if (payload[fieldName] == null || payload[fieldName] === '') {
      fail(`${methodFqn}: missing ${fieldName}`);
    }
  }
  if (payload.example == null && !payload.examples?.length) {
    fail(`${methodFqn}: missing example or examples`);
  }
  for (const example of payload.examples || []) {
    if (!example?.title || example.value == null) {
      fail(`${methodFqn}: each examples entry must include title and value`);
    }
  }
  try {
    new URL(payload.docsUrl);
  } catch {
    fail(`${methodFqn}: docsUrl is not a valid URL (${payload.docsUrl})`);
  }
  if (!Array.isArray(payload.sourceChecks) || payload.sourceChecks.length === 0) {
    fail(`${methodFqn}: sourceChecks must include at least one expected token from the partner docs page`);
  }
}

function assertObjectFieldPayloadShape(fieldFqn, payload) {
  if (!payload || typeof payload !== 'object') {
    fail(`${fieldFqn}: object field metadata must be an object`);
    return;
  }
  for (const fieldName of ['docsUrl', 'description']) {
    if (!payload[fieldName]) fail(`${fieldFqn}: missing ${fieldName}`);
  }
  try {
    new URL(payload.docsUrl);
  } catch {
    fail(`${fieldFqn}: docsUrl is not a valid URL (${payload.docsUrl})`);
  }
  if (!Array.isArray(payload.fields) || payload.fields.length === 0) {
    fail(`${fieldFqn}: fields must be a non-empty array`);
  } else {
    for (const field of payload.fields) {
      for (const fieldName of ['name', 'type', 'description']) {
        if (field[fieldName] == null || field[fieldName] === '') {
          fail(`${fieldFqn}: field ${JSON.stringify(field)} missing ${fieldName}`);
        }
      }
      if (typeof field.optional !== 'boolean') {
        fail(`${fieldFqn}: field ${field.name || '(unnamed)'} must declare optional as boolean`);
      }
    }
  }
  if (!Array.isArray(payload.sourceChecks) || payload.sourceChecks.length === 0) {
    fail(`${fieldFqn}: sourceChecks must include at least one expected token from the partner docs page`);
  }
}
function assertRenderedOutput(eventValue, payload, pages) {
  const matchingPage = pages.find((page) => page.contents.includes(payload.docsUrl));
  if (!matchingPage) {
    fail(`${eventValue}: rendered MDX does not include the enriched provider payload`);
    return;
  }
  const contents = matchingPage.contents.replace(/<wbr\s*\/>/g, '');

  const requiredSnippets = [payload.docsUrl];
  for (const field of payload.fields || []) {
    const dataPath = `data.${field.name}`;
    requiredSnippets.push(dataPath);
  }

  for (const snippet of requiredSnippets) {
    if (!contents.includes(snippet)) {
      fail(`${eventValue}: rendered MDX ${matchingPage.relativePath} is missing ${snippet}`);
    }
  }
}

function assertMethodRenderedOutput(methodFqn, payload, pages) {
  const matchingPage = pages.find((page) => page.contents.includes(payload.docsUrl));
  if (!matchingPage) {
    fail(`${methodFqn}: rendered MDX does not include the enriched method payload`);
    return;
  }
  const snippets = (payload.examples || []).flatMap((example) => [example.title, JSON.stringify(example.value, null, 2)]);
  if (payload.example != null) snippets.push(JSON.stringify(payload.example, null, 2));
  for (const snippet of snippets) {
    if (!matchingPage.contents.includes(snippet)) {
      fail(`${methodFqn}: rendered MDX ${matchingPage.relativePath} is missing example ${snippet}`);
    }
  }
}

function assertObjectFieldRenderedOutput(fieldFqn, payload, pages) {
  const matchingPage = pages.find((page) => page.contents.includes(payload.docsUrl));
  if (!matchingPage) {
    fail(`${fieldFqn}: rendered MDX does not include the enriched object field`);
    return;
  }
  const contents = matchingPage.contents.replace(/<wbr\s*\/>/g, '');
  for (const field of payload.fields || []) {
    const nestedPath = `${fieldFqn.slice(fieldFqn.lastIndexOf('.') + 1)}.${field.name}`;
    if (!contents.includes(nestedPath)) {
      fail(`${fieldFqn}: rendered MDX ${matchingPage.relativePath} is missing nested field ${nestedPath}`);
    }
  }
}

function assertNoVisibleProviderTodoInGeneratedMdx(pages) {
  for (const page of pages) {
    const providerTodo = /TODO — manual review needed|^\|[^|\n]*`data(?:\.[^`]*)?`[^|\n]*\|[^|\n]*\|[^|\n]*\|[^|\n]*\bTODO\b[^|\n]*\|/im;
    if (providerTodo.test(page.contents)) {
      fail(`${page.relativePath}: generated MDX must not expose TODO payload stubs to readers`);
    }
  }
}

function partnerDocsText(text) {
  // Partner docs insert <wbr> inside long identifiers
  // (optimize_<wbr/>streaming_<wbr/>latency). A raw substring check
  // then reports a token that is still on the page.
  return text.replace(/<\/?wbr\b[^>]*>/gi, '');
}

async function assertSourcePage(label, payload) {
  if (!CHECK_URLS) return;
  const checkUrl = payload.sourceCheckUrl || payload.docsUrl;

  let response;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    response = await fetch(checkUrl, {
      signal: controller.signal,
      headers: {
        'user-agent': 'voxengine-api-reference-payload-check/1.0',
      },
    });
    clearTimeout(timeout);
  } catch (error) {
    fail(`${label}: failed to fetch sourceCheckUrl ${checkUrl}: ${error.message}`);
    return;
  }

  if (!response.ok) {
    fail(`${label}: sourceCheckUrl ${checkUrl} returned HTTP ${response.status}`);
    return;
  }

  const text = partnerDocsText(await response.text());
  for (const expected of payload.sourceChecks || []) {
    if (!text.includes(expected)) {
      fail(`${label}: sourceCheckUrl ${checkUrl} no longer contains expected token ${JSON.stringify(expected)}`);
    }
  }
}

function assertXaiTtsIntegration(pages, config) {
  const xai = pages.find((page) => page.relativePath.endsWith('/xai/index.mdx'));
  const tts = pages.find((page) => page.relativePath.endsWith('/xai/realtime-tts-player.mdx'));
  if (!xai || !tts) { fail('XAI must retain its namespace and separate RealtimeTTSPlayer routes'); return; }
  for (const snippet of ['createVoiceAgentAPIClient', 'createRealtimeTTSPlayer', 'VoiceAgentAPIEvents']) {
    if (!xai.contents.includes(snippet)) fail('XAI namespace lost existing Voice Agent/factory content: ' + snippet);
  }
  for (const id of ['send', 'clearbuffer', 'stop']) {
    if (tts.contents.includes('<a id="' + id + '"')) fail('TTS must let the Fern heading supply the canonical method anchor: ' + id);
    const title = {send: 'send', clearbuffer: 'clearBuffer', stop: 'stop'}[id];
    if (!tts.contents.includes('<Icon icon="fa-duotone fa-function" /> ' + title)) fail('TTS canonical method heading missing: ' + id);
  }
  for (const type of ['text.delta', 'text.done', 'text.clear']) {
    if (!tts.contents.includes(JSON.stringify({type}, null, 2).split('\n')[1])) fail('TTS send lacks JSON example: ' + type);
  }
  const fields = config.objectFieldPayloads['XAI.RealtimeTTSPlayerParameters.connectionParameters'].fields;
  const accepted = ['voice', 'language', 'speed', 'optimize_streaming_latency', 'text_normalization'];
  if (fields.length !== accepted.length || fields.some((f) => !accepted.includes(f.name))) fail('XAI adapter table must contain only runtime-supported controls');
}

async function main() {
  const config = loadConfig();
  const providerPayloads = config.providerPayloads || {};
  const methodPayloads = config.methodPayloads || {};
  const objectFieldPayloads = config.objectFieldPayloads || {};
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumValues = collectEnumValues(ir);
  const referenceModel = buildReferenceModel(ir, config);
  const { pages } = renderVoxEngineMdx(ir, referenceModel);
  assertNoVisibleProviderTodoInGeneratedMdx(pages);
  assertXaiTtsIntegration(pages, config);
  assertRendererEnrichmentFixtures(ir, config, findMethod);

  let skippedTodoProvider = 0;
  let skippedTodoMethod = 0;

  for (const [eventValue, payload] of Object.entries(providerPayloads)) {
    if (isVendorDeniedName(eventValue)) continue;
    const todo = ALLOW_TODO && isTodoDescription(payload.description);
    if (todo) {
      skippedTodoProvider += 1;
      if (FAIL_TODO) {
        fail(`${eventValue}: TODO description flagged by VOXENGINE_PAYLOAD_FAIL_TODO=1`);
      }
      continue;
    }

    if (!enumValues.has(eventValue)) {
      fail(`${eventValue}: no matching enum value found in voxengine.d.ts`);
    }

    assertPayloadShape(eventValue, payload);
    assertRenderedOutput(eventValue, payload, pages);
    await assertSourcePage(eventValue, payload);
  }

  for (const [methodFqn, payload] of Object.entries(methodPayloads)) {
    if (isVendorDeniedName(methodFqn)) continue;
    const todo = ALLOW_TODO && isTodoDescription(payload.description);
    if (todo) {
      skippedTodoMethod += 1;
      if (FAIL_TODO) {
        fail(`${methodFqn}: TODO description flagged by VOXENGINE_PAYLOAD_FAIL_TODO=1`);
      }
      continue;
    }

    const hit = findMethod(ir, methodFqn);
    if (!hit) {
      fail(`${methodFqn}: no matching class method found in voxengine.d.ts`);
    }

    assertMethodPayloadShape(methodFqn, payload);
    assertMethodRenderedOutput(methodFqn, payload, pages);
    await assertSourcePage(methodFqn, payload);
  }

  for (const [fieldFqn, payload] of Object.entries(objectFieldPayloads)) {
    if (!findInterfaceProperty(ir, fieldFqn)) {
      fail(`${fieldFqn}: no matching interface property found in voxengine.d.ts`);
    }
    assertObjectFieldPayloadShape(fieldFqn, payload);
    assertObjectFieldRenderedOutput(fieldFqn, payload, pages);
    await assertSourcePage(fieldFqn, payload);
  }

  if (errors.length > 0) {
    console.error(`Provider/method/object-field metadata check failed with ${errors.length} issue(s):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  const urlNote = CHECK_URLS ? 'including partner docs URL checks' : 'with partner docs URL checks skipped';
  const todoNote =
    ALLOW_TODO
      ? `; ${skippedTodoProvider} provider TODO(s) and ${skippedTodoMethod} method TODO(s) skipped`
      : '';
  console.log(
    `Payload metadata check passed for ${Object.keys(providerPayloads).length} provider event(s), ${Object.keys(methodPayloads).length} method(s), and ${Object.keys(objectFieldPayloads).length} object field(s), ${urlNote}${todoNote}.`,
  );
}

main();
