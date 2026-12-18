#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyVariant } from './variants.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cache = path.resolve(process.argv[2] || '../SDK/.sources/docc');
const manifest = JSON.parse(fs.readFileSync(path.join(cache, 'manifest.json'), 'utf8'));
const references = { swift: Object.create(null), occ: Object.create(null) };
const documents = [];
const fields = ['abstract', 'primaryContentSections', 'topicSections', 'relationshipsSections', 'seeAlsoSections', 'deprecationSummary'];
for (const source of manifest.pages) {
  const original = JSON.parse(fs.readFileSync(path.join(cache, source.file), 'utf8'));
  const variants = {};
  const languages = new Set(['swift', ...(original.variantOverrides || []).flatMap(item => (item.traits || []).map(trait => trait.interfaceLanguage))]);
  for (const language of languages) {
    if (!['swift', 'occ'].includes(language)) throw new Error(`Unsupported DocC interface language ${language}`);
    const doc = applyVariant(original, language);
    variants[language] = { metadata: doc.metadata };
    for (const field of fields) if (doc[field]) variants[language][field] = doc[field];
    for (const [id, reference] of Object.entries(doc.references || {})) {
      const selected = {};
      for (const key of ['identifier', 'title', 'url', 'type', 'kind', 'abstract', 'fragments']) if (reference[key] !== undefined) selected[key] = reference[key];
      references[language][id] = selected;
    }
  }
  documents.push({
    id: original.identifier.url,
    module: source.module,
    cohort: source.cohort || 'published',
    sourceURL: source.requestURL,
    sourceSha256: source.sha256,
    downloadedAt: source.downloadedAt || fs.statSync(path.join(cache, source.file)).mtime.toISOString(),
    paths: [...new Set((original.variants || []).flatMap(variant => variant.paths || []))],
    hierarchy: original.hierarchy?.paths || [],
    variants,
  });
}
documents.sort((a, b) => a.id.localeCompare(b.id));
for (const language of Object.keys(references)) references[language] = Object.fromEntries(Object.entries(references[language]).sort(([a], [b]) => a.localeCompare(b)));
const dataset = {
  schemaVersion: 1,
  provenance: {
    source: 'Published DocC render JSON from voximplant.com',
    snapshotCompletedAt: manifest.completedAt || manifest.fetchedAt,
    publishedSDKVersion: '3.5.0',
    repoContextHead: 'db996705a82ad95a63d4140caefeda2d738bac27',
    note: 'Repository HEAD is context only; it does not prove that the published DocC was built from this commit.',
    unavailableModules: manifest.failures,
  },
  documents,
  references,
};
fs.mkdirSync(path.join(here, 'input'), { recursive: true });
const output = path.join(here, 'input', 'ios.json');
fs.writeFileSync(output, `${JSON.stringify(dataset)}\n`);
console.log(JSON.stringify({ output, documents: documents.length, bytes: fs.statSync(output).size, unavailableModules: manifest.failures }));
