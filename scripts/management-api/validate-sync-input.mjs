import fs from 'node:fs';
import { validateSnapshot } from './lib/management-api-migration.mjs';

const bytes = fs.readFileSync(process.argv[2]);
const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
let input;
try {
  input = JSON.parse(source);
} catch {
  throw new Error('GitLab input.json is not valid JSON');
}
validateSnapshot(input);

const patterns = {
  'private key': /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/,
  'GitLab token': /\b(?:glpat|gldt|glrt)-[\w-]{20,}\b/,
  'GitHub token': /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[\w]{40,})\b/,
  // This exact access key ID is a placeholder published in the AWS IAM docs.
  'AWS access key': /\b(?!AKIAIOSFODNN7EXAMPLE\b)(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  'Slack credential': /\bxox[baprs]-[\w-]{20,}|https:\/\/hooks\.slack\.com\/services\/[\w/-]{25,}/,
  'credential in URL': /https?:\/\/[^\s/:@]+:[^\s/@]+@/,
};
for (const [label, pattern] of Object.entries(patterns)) {
  const hit = pattern.exec(source);
  if (hit) {
    const line = source.slice(0, hit.index).split('\n').length;
    throw new Error(`Possible ${label} in GitLab input.json at line ${line}`);
  }
}
