import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PROVIDER_PAYLOADS_DIR = path.resolve(
  __dirname,
  '..',
  'provider-payloads',
);

function readYamlFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return YAML.parse(fs.readFileSync(filePath, 'utf-8')) || {};
}

function mergeMapSection(target, source, sectionName, sourceLabel) {
  const section = source?.[sectionName] || {};
  for (const [key, value] of Object.entries(section)) {
    target[key] = {
      ...value,
      source: value?.source || source?.source || sourceLabel,
    };
  }
}

function readProviderPayloadFiles(providerPayloadsDir) {
  if (!fs.existsSync(providerPayloadsDir)) return [];
  return fs
    .readdirSync(providerPayloadsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ya?ml)$/i.test(entry.name))
    .map((entry) => path.join(providerPayloadsDir, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

export function loadReferenceConfig(configPath, options = {}) {
  const providerPayloadsDir = options.providerPayloadsDir || PROVIDER_PAYLOADS_DIR;
  const config = readYamlFile(configPath);
  const merged = {
    ...config,
    providerPayloads: { ...(config.providerPayloads || {}) },
    methodPayloads: { ...(config.methodPayloads || {}) },
    objectFieldPayloads: { ...(config.objectFieldPayloads || {}) },
  };

  for (const filePath of readProviderPayloadFiles(providerPayloadsDir)) {
    const source = readYamlFile(filePath);
    const sourceLabel = path.basename(filePath);
    mergeMapSection(merged.providerPayloads, source, 'providerPayloads', sourceLabel);
    mergeMapSection(merged.methodPayloads, source, 'methodPayloads', sourceLabel);
    mergeMapSection(merged.objectFieldPayloads, source, 'objectFieldPayloads', sourceLabel);
  }

  return merged;
}
