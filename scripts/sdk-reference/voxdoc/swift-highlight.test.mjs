import assert from 'node:assert/strict';
import test from 'node:test';
import { renderSwiftType, swiftCallableSignature, swiftPropertySignature } from './swift-highlight.mjs';

const callUrl = '/docs/references/iossdk/call/vicall';
const typeSpan = value => `<span className="sdk-reference-token-type">${value}</span>`;
const link = (label, url) => typeSpan(`[${label}](${url})`);

test('Swift collections keep their brackets outside a Markdown type link', () => {
  const dictionary = renderSwiftType(`[String : [VICall](${callUrl})]`);
  assert.equal(dictionary, `\\[${typeSpan('String')}&#160;:&#160;${link('VICall', callUrl)}\\]`);
  assert.equal(dictionary.includes('[String : [VICall]'), false);
  assert.equal(dictionary.includes('[String: [VICall]]'), false);

  const array = renderSwiftType(`[[VICall](${callUrl})]`);
  assert.equal(array, `\\[${link('VICall', callUrl)}\\]`);
  assert.equal(array.startsWith('\\[\\['), false);

  const nested = renderSwiftType(`[[String : [VICall](${callUrl})]]`);
  assert.equal(nested, `\\[\\[${typeSpan('String')}&#160;:&#160;${link('VICall', callUrl)}\\]\\]`);
});

test('multiple linked Swift types keep each target, including parentheses in the URL', () => {
  const audioUrl = 'https://example.test/a(b)';
  const videoUrl = '/docs/references/iossdk/call/viinboundvideostats';
  const dictionary = renderSwiftType(`[[VIInboundAudioStats](${audioUrl}) : [VIInboundVideoStats](${videoUrl})]`);
  assert.equal(
    dictionary,
    `\\[${link('VIInboundAudioStats', audioUrl)}&#160;:&#160;${link('VIInboundVideoStats', videoUrl)}\\]`,
  );

  const completion = '/docs/references/iossdk/messaging/vimessengercompletion';
  const event = '/docs/references/iossdk/messaging/viconversationevent';
  assert.equal(
    renderSwiftType(`[VIMessengerCompletion](${completion})<[VIConversationEvent](${event})>?`),
    `${link('VIMessengerCompletion', completion)}&lt;${link('VIConversationEvent', event)}&gt;?`,
  );
  const device = '/docs/references/iossdk/hardware/viaudiodevice';
  assert.equal(
    renderSwiftType(`Set<[VIAudioDevice](${device})>`),
    `${typeSpan('Set')}&lt;${link('VIAudioDevice', device)}&gt;`,
  );
  assert.equal(
    renderSwiftType('[String : String]?'),
    `\\[${typeSpan('String')}&#160;:&#160;${typeSpan('String')}\\]?`,
  );
  assert.equal(renderSwiftType(`[VICall](${callUrl})`), link('VICall', callUrl));
});

function property(title, type, attributes) {
  return swiftPropertySignature({ kind: 'prop', title, returns: [type], attributes });
}

test('weak var is printed only for an optional Swift instance property', () => {
  const delegate = `[VIClientCallManagerDelegate](/docs/references/iossdk/client/viclientcallmanagerdelegate)?`;
  const manager = property('callManagerDelegate', delegate, { weak: true, nullable: true, nonatomic: true });
  assert.equal(manager.plain, 'weak var callManagerDelegate: VIClientCallManagerDelegate?');
  assert.match(manager.html, /sdk-reference-token-keyword">weak<\/span>&#160;<span className="sdk-reference-token-keyword">var<\/span>&#160;callManagerDelegate:/);
  assert.match(manager.html, /\[VIClientCallManagerDelegate\]\(\/docs\/references\/iossdk\/client\/viclientcallmanagerdelegate\)/);

  const session = property('sessionDelegate', `[VIClientSessionDelegate](/docs/references/iossdk/client/viclientsessiondelegate)?`, { weak: true, nullable: true, nonatomic: true });
  assert.equal(session.plain, 'weak var sessionDelegate: VIClientSessionDelegate?');

  const calls = property('calls', `[String : [VICall](${callUrl})]`, { strong: true, readonly: true, nonatomic: true });
  assert.equal(calls.plain, 'var calls: [String : VICall] { get }');
  assert.equal(calls.html.includes('weak'), false);
  assert.match(calls.html, /\\\[<span className="sdk-reference-token-type">String<\/span>&#160;:&#160;<span className="sdk-reference-token-type">\[VICall\]/);

  const readonly = property('call', `[VICall](${callUrl})?`, { weak: true, nullable: true, readonly: true, nonatomic: true });
  assert.equal(readonly.plain, 'var call: VICall? { get }');
  assert.equal(readonly.html.includes('weak'), false);

  const frozen = property('shared', `[VICall](${callUrl})?`, { weak: true, static: true });
  assert.equal(frozen.plain, 'var shared: VICall?');
  assert.equal(frozen.html.includes('weak'), false);
  assert.equal(frozen.html.includes('>static<'), false);

  const namedOnly = property('delegate', `[VIEndpointDelegate](/docs/references/iossdk/call/viendpointdelegate)?`, { strong: true, nullable: true, nonatomic: true });
  assert.equal(namedOnly.plain, 'var delegate: VIEndpointDelegate?');
  assert.equal(namedOnly.html.includes('weak'), false);

  const nonOptional = property('delegate', `[VIAudioManagerDelegate](/docs/references/iossdk/hardware/viaudiomanagerdelegate)`, { weak: true, nullable: true, nonatomic: true });
  assert.equal(nonOptional.plain, 'var delegate: VIAudioManagerDelegate');
  assert.equal(nonOptional.html.includes('weak'), false);

  const objc = property('call', `[VICall](${callUrl})?`, { weak: true, nullable: true, displayLanguage: 'objc' });
  assert.equal(objc.plain, 'var call: VICall?');
  assert.equal(objc.html.includes('weak'), false);

  const method = swiftCallableSignature({
    kind: 'method',
    fqdn: 'references.iossdk.hardware.viaudiodevice.devicewithtype',
    title: 'deviceWithType:',
    attributes: { static: true, weak: true, displayLanguage: 'objc' },
    returns: ['instancetype'],
    params: [{ title: 'type', types: ['NSInteger'] }],
  });
  assert.equal(method.plain, '+ (instancetype)deviceWithType:(NSInteger)type;');
  assert.equal(method.html.includes('weak'), false);
});
