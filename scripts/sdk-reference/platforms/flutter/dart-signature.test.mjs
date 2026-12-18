import test from 'node:test';
import assert from 'node:assert/strict';
import { createDartRenderer, partitionDartParameters } from './dart-signature.mjs';

const env = {
  plainType: value => String(value).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'),
  typeHtml: value => String(value).replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
  escapeMd: value => String(value).replaceAll('{', '&#123;').replaceAll('}', '&#125;').replaceAll('[', '\\[').replaceAll(']', '\\]'),
  keyword: word => `<span className="sdk-reference-token-keyword">${word}</span>`,
};
const dart = createDartRenderer(env);

test('named required, named optional, and defaults stay in a Dart parameter list', () => {
  const signature = dart.callableSignature({
    kind: 'method',
    title: 'connect',
    fqdn: 'references.fluttersdk.client.viclient.connect',
    returns: ['Future<void>'],
    params: [
      { title: 'node', types: ['[VINode](/docs/references/fluttersdk/client/vinode)'], properties: { named: true } },
      { title: 'connectivityCheck', types: ['bool'], properties: { named: true, optional: true, defaultValue: 'false' } },
      { title: 'servers', types: ['List<String>?'], properties: { named: true, optional: true } },
    ],
  });
  assert.equal(signature.plain, 'Future<void> connect({\n    required VINode node,\n    bool connectivityCheck = false,\n    List<String>? servers\n})');
  assert.match(signature.html, /sdk-reference-token-keyword">required</);
  assert.match(signature.html, /Future&lt;void&gt;/);
  assert.match(signature.html, /&#160;/);
  assert.doesNotMatch(signature.plain, /\bRequired\b/);
  assert.doesNotMatch(signature.html, /Future<void>/);
});

test('positional required, positional optional, and mixed named calls keep Dart brackets', () => {
  const hold = dart.callableSignature({ kind: 'method', title: 'hold', returns: ['Future<void>'], params: [{ title: 'enable', types: ['bool'], properties: [] }] });
  assert.equal(hold.plain, 'Future<void> hold(bool enable)');
  const decline = dart.callableSignature({
    kind: 'method', title: 'decline', returns: ['Future<void>'],
    params: [{ title: 'headers', types: ['Map<String, String>?'], properties: { optional: true }, attributes: { optional: true } }],
  });
  assert.equal(decline.plain, 'Future<void> decline([Map<String, String>? headers])');
  const call = dart.callableSignature({
    kind: 'method', title: 'call', returns: ['Future<[VICall](/docs/references/fluttersdk/call/vicall)>'],
    params: [
      { title: 'number', types: ['String'], properties: [] },
      { title: 'settings', types: ['[VICallSettings](/docs/references/fluttersdk/call/vicallsettings)?'], properties: { named: true, optional: true } },
    ],
  });
  assert.equal(call.plain, 'Future<VICall> call(String number, {VICallSettings? settings})');
  assert.match(call.plain, /VICallSettings\?/);
});

test('typedefs and nullable positional constructor arguments keep their Dart form', () => {
  const listener = dart.typeDeclaration({
    kind: 'typedef', title: 'VILogListener', returns: ['void'],
    params: [
      { title: 'level', types: ['[VILogLevel](/docs/references/fluttersdk/client/viloglevel)'], properties: [] },
      { title: 'logMessage', types: ['String'], properties: [] },
    ],
  });
  assert.equal(listener.plain, 'typedef VILogListener = void Function(VILogLevel level, String logMessage);');
  const file = dart.callableSignature({
    kind: 'constructor', title: 'VIAudioFile.file',
    params: [
      { title: 'name', types: ['String?'], properties: [] },
      { title: 'type', types: ['String?'], properties: [] },
      { title: 'usage', types: ['VIAudioFileUsage'], properties: { named: true, optional: true, defaultValue: 'VIAudioFileUsage.unknown' } },
    ],
  });
  assert.equal(file.plain, 'VIAudioFile.file(String? name, String? type, {VIAudioFileUsage usage = VIAudioFileUsage.unknown})');
  const custom = dart.callableSignature({
    kind: 'constructor', title: 'Example',
    params: [{ title: 'customData', types: ['Map<String, Object>'], properties: { named: true, optional: true, defaultValue: 'const {}' } }],
  });
  assert.match(custom.html, /&#123;&#125;/);
  assert.doesNotMatch(custom.html, /const \{\}/);
});

test('enum cases stay case names and class constants stay static const', () => {
  assert.equal(dart.propertySignature({ kind: 'const', title: 'Critical', dartOwner: 'enum', attributes: { static: true } }).plain, 'Critical');
  assert.equal(dart.propertySignature({ kind: 'const', title: 'ERROR_ALREADY_IN_THIS_STATE', dartOwner: 'class', attributes: { static: true }, fqdn: 'x' }).plain, 'static const ERROR_ALREADY_IN_THIS_STATE');
  assert.equal(dart.typeDeclaration({ kind: 'class', title: 'VIClient' }).plain, 'class VIClient');
  assert.equal(dart.typeDeclaration({ kind: 'enum', title: 'VINode' }).plain, 'enum VINode');
});

test('parameter order that Dart cannot represent fails closed', () => {
  assert.throws(() => partitionDartParameters([
    { title: 'settings', properties: { named: true, optional: true } },
    { title: 'number', properties: [] },
  ], 'mixed'), /Positional parameter after named/);
  assert.throws(() => dart.callableSignature({
    kind: 'method', title: 'bad', returns: ['void'],
    params: [{ title: 'value', types: ['int'], properties: { named: true, defaultValue: '1' } }],
  }), /Required Dart parameter has a default/);
});
