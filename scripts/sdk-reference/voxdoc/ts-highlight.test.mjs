import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { highlightedMdxIsSafe, highlightTypeScript } from './ts-highlight.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tree = JSON.parse(fs.readFileSync(path.join(HERE, 'input', 'web.json'), 'utf8').replace(/^\uFEFF/, ''));

function visibleHighlight(html) {
  return String(html)
    .replace(/<span className="[^"]*">/g, '')
    .replace(/<\/span>/g, '')
    .replace(/<br \/>/g, '')
    .replaceAll('&#36;', '$')
    .replaceAll('&#123;', '{')
    .replaceAll('&#125;', '}')
    .replaceAll('&#160;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/\\([\\`*_[\]$])/g, '$1');
}

function typesOf(value, found = []) {
  if (Array.isArray(value)) {
    if (value.every(item => typeof item === 'string')) found.push(value.join(' | '));
    value.forEach(item => typesOf(item, found));
    return found;
  }
  if (value && typeof value === 'object') Object.values(value).forEach(item => typesOf(item, found));
  return found;
}

test('TypeScript highlighter covers declarations, signatures, callbacks, and literals', () => {
  const declaration = highlightTypeScript('class VideoProcessorHelperNotInitialized extends Error', 'declaration');
  assert.match(declaration, /sdk-reference-token-keyword">class</);
  assert.match(declaration, /sdk-reference-token-type">VideoProcessorHelperNotInitialized</);
  assert.match(declaration, /sdk-reference-token-keyword">extends</);
  assert.match(declaration, /sdk-reference-token-type">Error</);
  assert.match(highlightTypeScript('interface Call', 'declaration'), /sdk-reference-token-keyword">interface<\/span>&#160;<span className="sdk-reference-token-type">Call</);
  assert.match(highlightTypeScript('enum AudioProcessingType', 'declaration'), /sdk-reference-token-keyword">enum<\/span>&#160;<span className="sdk-reference-token-type">AudioProcessingType</);
  assert.match(highlightTypeScript('type AnyCallEvent = string | number', 'declaration'), /sdk-reference-token-keyword">type<\/span>&#160;<span className="sdk-reference-token-type">AnyCallEvent<\/span>&#160;<span className="sdk-reference-token-punctuation">=<\/span>&#160;<span className="sdk-reference-token-keyword">string<\/span>&#160;<span className="sdk-reference-token-punctuation">\|<\/span>&#160;<span className="sdk-reference-token-keyword">number/);
  assert.match(highlightTypeScript('const value = 5', 'declaration'), /sdk-reference-token-keyword">const<\/span>&#160;<span className="sdk-reference-token-member">value<\/span>&#160;<span className="sdk-reference-token-punctuation">=<\/span>&#160;<span className="sdk-reference-token-number">5/);

  const signature = 'addEventListener(<br />&#160;&#160;&#160;&#160;eventName: [CallEvent](/api-reference/websdk5/call/callevents/callevent),<br />&#160;&#160;&#160;&#160;listener: (event: [AnyCallEvent](/api-reference/websdk5/call/callevents/anycallevent)) => void | Promise<void>,<br />&#160;&#160;&#160;&#160;options: [ListenerOptions](/api-reference/websdk5/core/listeneroptions)<br />): void';
  const highlighted = highlightTypeScript(signature, 'signature');
  assert.match(highlighted, /sdk-reference-token-member">addEventListener</);
  assert.match(highlighted, /<br \/>&#160;&#160;&#160;&#160;<span className="sdk-reference-token-param">eventName/);
  assert.match(highlighted, /\[CallEvent\]\(\/api-reference\/websdk5\/call\/callevents\/callevent\)/);
  assert.match(highlighted, /\[AnyCallEvent\]\(\/api-reference\/websdk5\/call\/callevents\/anycallevent\)/);
  assert.match(highlighted, /=&gt;/);
  assert.match(highlighted, /sdk-reference-token-type">Promise<\/span><span className="sdk-reference-token-punctuation">&lt;<\/span><span className="sdk-reference-token-keyword">void/);
  assert.equal(highlighted.includes('<br />'), true);
  assert.equal(highlighted.includes('&#160;'), true);
  assert.equal(highlightedMdxIsSafe(highlighted), true);

  const callback = highlightTypeScript('(event: [AnyCallEvent](/api-reference/websdk5/call/callevents/anycallevent)) => void | Promise<void>', 'type');
  assert.match(callback, /sdk-reference-token-param">event</);
  assert.match(callback, /sdk-reference-token-keyword">void<\/span>&#160;<span className="sdk-reference-token-punctuation">\|<\/span>&#160;<span className="sdk-reference-token-type">Promise/);
  assert.match(highlightTypeScript('guard?(event: Extract): boolean', 'signature'), /sdk-reference-token-member">guard<\/span><span className="sdk-reference-token-punctuation">\?<\/span>/);
  assert.match(highlightTypeScript('once?: boolean', 'signature'), /sdk-reference-token-member">once<\/span><span className="sdk-reference-token-punctuation">\?<\/span><span className="sdk-reference-token-punctuation">:<\/span>&#160;<span className="sdk-reference-token-keyword">boolean/);
  assert.match(highlightTypeScript('readonly state: string', 'signature'), /sdk-reference-token-keyword">readonly<\/span>&#160;<span className="sdk-reference-token-member">state/);
  const connectedLiteral = highlightTypeScript('Connected = "Connected"', 'signature');
  assert.match(connectedLiteral, /sdk-reference-token-member">Connected<\/span>&#160;<span className="sdk-reference-token-punctuation">=<\/span>&#160;<span className="sdk-reference-token-string">\{"\\"Connected\\""\}/);
  assert.doesNotMatch(connectedLiteral, /[“”]/);
  const audioLiteral = highlightTypeScript("mode: 'audio'", 'type');
  assert.match(audioLiteral, /sdk-reference-token-string">\{"'audio'"\}/);
  assert.doesNotMatch(audioLiteral, /[‘’]/);
  const interfaceCall = highlightTypeScript('interface Call', 'declaration');
  assert.match(interfaceCall, /sdk-reference-token-keyword">interface<\/span>&#160;<span className="sdk-reference-token-type">Call</);
  assert.equal(interfaceCall.includes('</span> <span'), false);
  assert.match(highlightTypeScript('...args: string[]', 'type'), /sdk-reference-token-punctuation">\.\.\.<\/span><span className="sdk-reference-token-param">args/);
  assert.match(highlightTypeScript('Record<keyof [CSSStyleDeclaration](https://developer.mozilla.org/en-US/docs/Web/CSS/Properties), string | null>', 'type'), /sdk-reference-token-keyword">keyof<\/span>&#160;<span className="sdk-reference-token-type">\[CSSStyleDeclaration\]\(https:\/\/developer\.mozilla\.org\/en-US\/docs\/Web\/CSS\/Properties\)/);
  const objectType = highlightTypeScript('{ audio: string, video: number | null }', 'type');
  assert.match(objectType, /sdk-reference-token-punctuation">&#123;<\/span>&#160;<span className="sdk-reference-token-param">audio/);
  assert.match(objectType, /sdk-reference-token-punctuation">&#125;/);
  assert.match(highlightTypeScript('() => this', 'type'), /sdk-reference-token-keyword">this/);
  const interpolation = '<span className="sdk-reference-token-punctuation">&#36;&#123;</span><span className="sdk-reference-token-keyword">string</span><span className="sdk-reference-token-punctuation">&#125;</span>';
  const templateLiteral = highlightTypeScript('`${string}/${string}`', 'type');
  const bareTemplate = highlightTypeScript('${string}/${string}', 'type');
  const backtick = '<span className="sdk-reference-token-string">\\`</span>';
  assert.equal(bareTemplate, `${interpolation}<span className="sdk-reference-token-punctuation">/</span>${interpolation}`);
  assert.equal(templateLiteral, `${backtick}${interpolation}<span className="sdk-reference-token-string">/</span>${interpolation}${backtick}`);
  assert.equal(templateLiteral.includes('$'), false);
  assert.equal(bareTemplate.includes('$'), false);
  assert.equal(visibleHighlight(templateLiteral), '`${string}/${string}`');
  assert.equal(visibleHighlight(bareTemplate), '${string}/${string}');
  assert.equal(highlightedMdxIsSafe(templateLiteral), true);
  assert.equal(highlightedMdxIsSafe(bareTemplate), true);
  const sendInfo = highlightTypeScript('sendInfo(<br />&#160;&#160;&#160;&#160;mimeType: ${string}/${string},<br />&#160;&#160;&#160;&#160;body: string): void', 'signature');
  assert.match(sendInfo, /sdk-reference-token-member">sendInfo/);
  assert.match(sendInfo, /sdk-reference-token-param">mimeType/);
  assert.equal(sendInfo.includes('$'), false);
  assert.equal(sendInfo.includes('<br />'), true);
  assert.equal(visibleHighlight(sendInfo), 'sendInfo(    mimeType: ${string}/${string},    body: string): void');
  assert.match(highlightTypeScript('A & B', 'type'), /sdk-reference-token-punctuation">&amp;/);
  assert.equal(highlightedMdxIsSafe(objectType), true);
  assert.equal(highlightedMdxIsSafe(highlightTypeScript('ReadonlyWatchable<[MediaDeviceInfo](https://example.test/a(b))[]>', 'type')), true);
  assert.match(highlightTypeScript('[Apple](https://example.test/a(b))', 'type'), /\[Apple\]\(https:\/\/example\.test\/a\(b\)\)/);

  const arrayOfLinks = highlightTypeScript('[VideoResolution](/api-reference/websdk5/stream/videoresolution)[], height: number | [ExtendedVideoConstraints](/api-reference/websdk5/stream/extendedvideoconstraints)', 'type');
  assert.match(arrayOfLinks, /\[VideoResolution\]\(\/api-reference\/websdk5\/stream\/videoresolution\)<\/span><span className="sdk-reference-token-punctuation">\\\[<\/span><span className="sdk-reference-token-punctuation">\\\]<\/span>/);
  assert.match(arrayOfLinks, /sdk-reference-token-param">height<\/span><span className="sdk-reference-token-punctuation">:<\/span>&#160;<span className="sdk-reference-token-keyword">number<\/span>&#160;<span className="sdk-reference-token-punctuation">\|<\/span>/);
  assert.match(arrayOfLinks, /\[ExtendedVideoConstraints\]\(\/api-reference\/websdk5\/stream\/extendedvideoconstraints\)/);
  assert.doesNotMatch(arrayOfLinks, /\\\[ExtendedVideoConstraints|height: number/);
  const tuple = highlightTypeScript('[string, [CallEvent](/api-reference/websdk5/call/callevents/callevent)]', 'type');
  assert.match(tuple, /sdk-reference-token-punctuation">\\\[<\/span><span className="sdk-reference-token-keyword">string<\/span><span className="sdk-reference-token-punctuation">,<\/span>&#160;<span className="sdk-reference-token-type">\[CallEvent\]\(\/api-reference\/websdk5\/call\/callevents\/callevent\)<\/span><span className="sdk-reference-token-punctuation">\\\]<\/span>/);
  assert.equal(highlightedMdxIsSafe(arrayOfLinks), true);
  assert.equal(highlightedMdxIsSafe(tuple), true);
});

test('every published Web type stays MDX-safe and keeps its links', () => {
  const samples = typesOf(tree);
  assert.ok(samples.length > 400);
  for (const sample of samples) {
    const html = highlightTypeScript(sample, 'type');
    assert.equal(highlightedMdxIsSafe(html), true, sample);
    for (const match of sample.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g)) {
      assert.equal(html.includes(`[${match[1]}](${match[2]})`) || html.includes(`[${match[1].replaceAll('_', '\\_')}](${match[2]})`), true, sample);
    }
  }
});
