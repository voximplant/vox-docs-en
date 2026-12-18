import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, evaluate } from '@mdx-js/mdx';
import { renderSwiftSignature, extractParameterType } from './swift-signature.mjs';

const input = JSON.parse(fs.readFileSync(new URL('./input/ios.json', import.meta.url), 'utf8'));
const declaration = suffix => input.documents.find(document => document.id.includes(suffix))
  .variants.swift.primaryContentSections.find(section => section.kind === 'declarations').declarations[0].tokens;
const resolve = token => token.identifier?.includes('Voximplant') ? `/sdk/${token.text.toLowerCase()}` : null;
const visible = markup => markup.replace(/<br \/>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll('&#160;', ' ').replaceAll('&gt;', '>').replaceAll('&lt;', '<')
  .replaceAll('&#123;', '{').replaceAll('&#125;', '}').replace(/\\([\\`*_\[\]])/g, '$1');

test('Swift declarations retain token text and exact linked types without fragment code badges', async () => {
  const tokens = declaration('/VIClient/connect(to:gateways:completion:)');
  const rendered = renderSwiftSignature(tokens, resolve);
  assert.match(rendered, /sdk-reference-token-keyword">func<\/span>/);
  assert.match(rendered, /\[<span className="sdk-reference-token-type">VINode<\/span>\]\(\/sdk\/vinode\)/);
  assert.doesNotMatch(rendered, /`/);
  assert.equal(visible(rendered).replace(/\s+/g, ''), tokens.map(token => token.text).join('').replace(/\s+/g, ''));
  await compile(`<div className="sdk-reference-signature sdk-reference-swift">\n\n${rendered}\n\n</div>`);
  const jsx = (type, props) => ({ type, props });
  const compiled = await evaluate(rendered, { jsx, jsxs: jsx, Fragment: 'fragment' });
  const nodes = [];
  const visit = node => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    nodes.push(node);
    visit(node.props?.children);
  };
  visit(compiled.default({}));
  assert.ok(nodes.some(node => node.type === 'a' && node.props.href === '/sdk/vinode'
    && node.props.children.type === 'span' && node.props.children.props.children === 'VINode'));
  assert.ok(nodes.some(node => node.type === 'br'));
});

test('long Swift initializers break only at their outer argument boundaries', async () => {
  const tokens = declaration('/VIBroadcastSettings/init(');
  const rendered = renderSwiftSignature(tokens, resolve);
  const lines = visible(rendered).split('\n');
  assert.equal(lines.length, 6);
  assert.match(lines[0], /init\($/);
  assert.match(lines[1], /^    localVideoStream: VILocalVideoStream,$/);
  assert.match(lines[2], /^    customData: String\? = nil,$/);
  assert.match(lines[3], /^    extraHeaders: \[String : String\]\? = nil,$/);
  assert.match(lines[4], /^    preferredVideoCodec: VIVideoCodec = \.auto$/);
  assert.equal(lines[5], ')');
  await compile(rendered);
});

test('parameter closure types keep linked SDK types and function result punctuation together', async () => {
  const tokens = declaration('/VIClient/connect(to:gateways:completion:)');
  const type = extractParameterType(tokens, 'completion');
  assert.equal(type.map(token => token.text).join(''), '@escaping (VIConnectionError?) -> Void');
  const rendered = renderSwiftSignature(type, resolve, { multiline: false, highlight: false });
  assert.equal(rendered, '@escaping ([VIConnectionError](/sdk/viconnectionerror)?) -&gt; Void');
  assert.doesNotMatch(rendered, /<br|`|<span/);
  await compile(`**completion** <span className="sdk-reference-field-type">${rendered}</span>`);
});

test('generic and closure commas never become outer argument line breaks', () => {
  const tokens = [
    { kind: 'keyword', text: 'func' }, { kind: 'text', text: ' ' }, { kind: 'identifier', text: 'perform' },
    { kind: 'text', text: '(' }, { kind: 'externalParam', text: 'value' }, { kind: 'text', text: ': Dictionary<String, [Int]>, ' },
    { kind: 'externalParam', text: 'completion' }, { kind: 'text', text: ': (Bool, Int) -> Void)' },
  ];
  const rendered = visible(renderSwiftSignature(tokens, () => null, { lineLength: 20 }));
  assert.equal(rendered, 'func perform(\n    value: Dictionary<String, [Int]>,\n    completion: (Bool, Int) -> Void\n)');
  const compact = renderSwiftSignature(tokens, () => null, { multiline: false });
  assert.doesNotMatch(compact, /<br/);
});
