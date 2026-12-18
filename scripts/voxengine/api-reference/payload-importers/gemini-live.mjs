#!/usr/bin/env node
/**
 * Parse @google/genai LiveServerMessage types for Gemini Live payload reports.
 * The proto is the canonical source, but SDK AST gives a stable PR37-sized
 * bridge to the JavaScript names users see.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Project } from 'ts-morph';

import { parseVoxEngineTypings } from '../lib/voxengine-ast.mjs';
import {
  CACHE_DIR,
  collectEnumPublicKeys,
  defaultSourceChecks,
  ensureCacheDir,
  partnerEventTypeToPascalName,
  parseImporterArgs,
  schemaTypeToString,
  summarizeRun,
  writeProposedYaml,
  writeReport,
} from './shared.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const DTS_PATH = path.join(REPO_ROOT, 'typings/voxengine.d.ts');
const PROPOSED_PATH = path.join(CACHE_DIR, 'proposed-gemini-live.yml');
const REPORT_PATH = path.join(CACHE_DIR, 'report-gemini-live.json');
const DOCS_URL = 'https://ai.google.dev/api/live#BidiGenerateContentServerMessage';

function findGenAiDts() {
  const direct = path.join(REPO_ROOT, 'node_modules', '@google', 'genai', 'dist', 'genai.d.ts');
  if (fs.existsSync(direct)) return direct;

  const req = createRequire(path.join(REPO_ROOT, 'package.json'));
  let pkgPath;
  try {
    pkgPath = req.resolve('@google/genai/package.json');
  } catch {
    return null;
  }
  const pkgDir = path.dirname(pkgPath);
  const candidates = [
    path.join(pkgDir, 'dist', 'genai.d.ts'),
    path.join(pkgDir, 'dist', 'index.d.ts'),
    path.join(pkgDir, 'build', 'src', 'index.d.ts'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function createSourceFile(dtsText) {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: {
      strict: false,
      skipLibCheck: true,
    },
  });
  return project.createSourceFile('google-genai.d.ts', dtsText);
}

function jsDocText(node) {
  return (node.getJsDocs?.() || [])
    .map((doc) => doc.getDescription().trim())
    .filter(Boolean)
    .join('\n\n');
}

function typeNodeToType(typeText) {
  const text = String(typeText || '').replace(/\s*\|\s*undefined$/, '').trim();
  if (text.endsWith('[]')) return `${text.slice(0, -2)}[]`;
  return schemaTypeToString({ type: text || 'object' });
}

function geminiLiveEnumKey(fieldName) {
  const tail = partnerEventTypeToPascalName(String(fieldName || '').replace(/([a-z0-9])([A-Z])/g, '$1.$2'));
  return tail ? `Gemini.LiveAPI.${tail}` : '';
}

function extractLiveServerMessageFields(dtsText, enumKeys) {
  const sourceFile = createSourceFile(dtsText);
  const cls = sourceFile.getClass('LiveServerMessage');
  if (!cls) return { mapped: [], unmapped: [{ reason: 'LiveServerMessage class not found' }], fields: [] };

  const mapped = [];
  const unmapped = [];
  const fields = [];
  for (const prop of cls.getProperties()) {
    const name = prop.getName();
    const type = typeNodeToType(prop.getTypeNode()?.getText() || 'object');
    const description = jsDocText(prop) || `Gemini Live server message field \`${name}\`.`;
    fields.push({ name, type, description, optional: prop.hasQuestionToken() });
    if (name === 'usageMetadata') continue;
    const voxKey = geminiLiveEnumKey(name);
    if (!enumKeys.has(voxKey)) {
      unmapped.push({ field: name, reason: 'no matching Gemini.LiveAPI enum value', tried: voxKey });
      continue;
    }
    mapped.push({
      voxKey,
      partnerEvent: name,
      docsUrl: DOCS_URL,
      description,
      sourceChecks: defaultSourceChecks(name, [name, 'BidiGenerateContentServerMessage']),
      fields: [
        { name, type, optional: false, description },
        {
          name: 'usageMetadata',
          type: 'UsageMetadata',
          optional: true,
          description: 'Usage metadata about the response.',
        },
      ],
      example: { [name]: {} },
    });
  }
  return { mapped, unmapped, fields };
}

async function main() {
  const { apply } = parseImporterArgs(process.argv.slice(2));
  ensureCacheDir();
  let dtsPath;
  try {
    dtsPath = findGenAiDts();
  } catch {
    dtsPath = null;
  }

  if (!dtsPath) {
    writeProposedYaml(PROPOSED_PATH, []);
    writeReport(REPORT_PATH, summarizeRun('gemini-live', '@google/genai', [], [{ reason: '@google/genai types not found' }]));
    console.log('gemini-live: @google/genai not installed or types not found.');
    console.log(`Wrote ${PROPOSED_PATH}`);
    return;
  }

  const text = fs.readFileSync(dtsPath, 'utf-8');
  const ir = parseVoxEngineTypings(DTS_PATH);
  const enumKeys = collectEnumPublicKeys(ir);
  const { mapped, unmapped, fields } = extractLiveServerMessageFields(text, enumKeys);

  writeProposedYaml(PROPOSED_PATH, mapped);
  writeReport(
    REPORT_PATH,
    summarizeRun('gemini-live', dtsPath, mapped, unmapped, {
      liveServerMessageFields: fields,
      mode: mapped.length ? 'proposed-provider-payloads' : 'report-only',
    }),
  );
  console.log(`Wrote ${PROPOSED_PATH} (${mapped.length} entries).`);
  console.log(`Wrote ${REPORT_PATH}.`);
  console.log(`Mapped: ${mapped.length}, unmapped: ${unmapped.length}`);

  if (apply && mapped.length > 0) {
    console.log('gemini-live: --apply intentionally deferred until Gemini.LiveAPI enum mapping is manually reviewed.');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
