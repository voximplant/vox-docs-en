import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import YAML from 'yaml';

const root = process.cwd();
const source = path.join(root, 'fern');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fern-author-'));
try {
  const fern = path.join(temp, 'fern');
  fs.mkdirSync(fern);
  const config = YAML.parse(fs.readFileSync(path.join(source, 'docs.yml'), 'utf8'));
  const tabs = new Set(['overview', 'voice-ai', 'platform', 'sdk', 'help']);
  config.navigation = config.navigation.filter(item => tabs.has(item.tab));
  config.tabs = Object.fromEntries(Object.entries(config.tabs).filter(([key]) => tabs.has(key)));
  config.redirects = (config.redirects || []).filter(r => /^\/(overview|voice-ai|platform|sdk|help)(\/|$)/.test(r.source));
  config.check = { ...config.check, rules: { ...config.check?.rules, 'broken-links': 'error' } };
  fs.writeFileSync(path.join(fern, 'docs.yml'), YAML.stringify(config));
  fs.copyFileSync(path.join(source, 'fern.config.json'), path.join(fern, 'fern.config.json'));
  for (const name of ['assets', 'examples']) {
    if (fs.existsSync(path.join(source, name))) fs.cpSync(path.join(source, name), path.join(fern, name), { recursive: true });
  }
  function copy(nodes) {
    for (const node of nodes || []) {
      if (node.path) {
        const from = path.resolve(source, node.path);
        const rel = path.relative(path.join(source, 'pages'), from);
        if (rel.startsWith('..') || path.isAbsolute(rel) || !/^(overview|voice-ai|platform|sdk|help)[\\/]/.test(rel) || !rel.endsWith('.mdx')) {
          throw new Error(`Not an author MDX path: ${node.path}`);
        }
        const to = path.join(fern, 'pages', rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
      }
      copy(node.contents);
    }
  }
  for (const tab of config.navigation) copy(tab.layout);
  const cli = path.join(root, 'node_modules', 'fern-api', 'cli.cjs');
  const args = ['check', '--warnings', ...(process.env.FERN_TOKEN ? [] : ['--local'])];
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: temp, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const output = (result.stdout || '') + (result.stderr || '');
  const blocks = output.split(/(?=^\s*\[(?:error|warning)\])/m);
  const excluded = block => /issue: broken link to \/reference(?:\/|\s|$)/.test(block)
    || /\[warning\][\s\S]*(?:issue: )?Page "[^"]+" was removed\. The previously published URL "\/reference(?:\/|\")/.test(block)
    || /\[warning\][\s\S]*(?:issue: )?Page "[^"]+" was moved from "\/reference(?:\/|\")[^"]*" to "\/reference(?:\/|\")/.test(block);
  const retained = blocks.filter(block => !excluded(block));
  const diagnostics = retained.filter(block => /\[(?:error|warning)\]/.test(block));
  if (diagnostics.length) console.error(diagnostics.join('\n'));
  console.log(`Fern author projection: excluded ${blocks.length - retained.length} Reference diagnostic(s); retained ${diagnostics.length} diagnostic(s).`);
  if (result.error) console.error(result.error);
  const reported = /Found (\d+) errors?/.exec(output);
  const parsedErrors = blocks.filter(block => /\[error\]/.test(block)).length;
  const unexpectedFailure = result.status !== 0 && (!reported || Number(reported[1]) !== parsedErrors);
  if (result.error || unexpectedFailure || diagnostics.some(block => /\[error\]/.test(block))) process.exitCode = 1;
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
