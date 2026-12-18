import assert from 'node:assert/strict';
import { buildReferenceModel } from './lib/reference-model.mjs';
import { renderVoxEngineMdx } from './lib/mdx-renderer.mjs';

/** Exercise enrichment branches with conflicting metadata and real parsed signatures. */
export function assertRendererEnrichmentFixtures(originalIr, originalConfig, findMethod) {
  assert.equal(findMethod(originalIr, 'XAI.createRealtimeTTSPlayer')?.method?.name, 'createRealtimeTTSPlayer', 'Metadata validator must accept canonical namespace factory keys');
  assert.equal(findMethod(originalIr, 'setTimeout')?.method?.name, 'setTimeout', 'Metadata validator must accept global function keys');
  const ir = structuredClone(originalIr);
  const player = ir.namespaces.find((n) => n.name === 'XAI').classes.find((c) => c.name === 'RealtimeTTSPlayer');
  const send = player.members.methods.find((m) => m.name === 'send');
  send.signatures.push({...structuredClone(send.signatures[0]), text: 'send(parameters: Object, fixture?: boolean): void'});
  send.signatures[1].params.push({name: 'fixture', type: 'boolean', optional: true, rest: false});

  const objectPayload = (name) => ({
    docsUrl: 'https://example.test/' + name, description: name,
    fields: [{name, type: 'string', optional: false, description: name}],
  });
  const methodPayload = (marker) => ({
    docsUrl: 'https://example.test/' + marker, description: marker, paramName: 'parameters',
    examples: [{title: marker + '_one', value: {fixture: marker + '_one'}}, {title: marker + '_two', value: {fixture: marker + '_two'}}],
  });
  const config = structuredClone(originalConfig);
  config.objectFieldPayloads = {
    'XAI.RealtimeTTSPlayerParameters.connectionParameters': objectPayload('fixture_exact'),
    'RealtimeTTSPlayerParameters.connectionParameters': objectPayload('fixture_alias'),
  };
  config.methodPayloads = {
    'XAI.createRealtimeTTSPlayer': methodPayload('factory_send'),
    'XAI.RealtimeTTSPlayer.send': methodPayload('exact_send'),
    'RealtimeTTSPlayer.send': methodPayload('alias_send'),
    'XAI.RealtimeTTSPlayer.sendMediaTo': methodPayload('inherited_send'),
  };
  const render = () => {
    const {pages} = renderVoxEngineMdx(ir, buildReferenceModel(ir, config));
    const page = (suffix) => pages.find((p) => p.relativePath.endsWith(suffix)).contents.replace(/<wbr\s*\/>/g, '');
    return {xai: page('/xai/index.mdx'), tts: page('/xai/realtime-tts-player.mdx')};
  };
  const first = render();
  for (const name of ['createRealtimeTTSPlayer', 'createVoiceAgentAPIClient']) {
    const id = name.toLowerCase();
    assert.ok(!first.xai.includes('<a id="' + id + '"'), 'Fern factory heading must own its canonical id: ' + id);
    assert.ok(first.xai.includes('### <Icon icon="fa-duotone fa-brackets-curly" /> ' + name), 'Factory heading must preserve the canonical link target: ' + id);
  }
  for (const [page, events] of [[first.xai, ['Error', 'SessionCreated']], [first.tts, ['Created', 'PlaybackReady']]]) {
    for (const name of events) {
      assert.ok(!page.includes('<a id="' + name.toLowerCase() + '"'), 'Accordion title must own its canonical id: ' + name);
      assert.ok(page.includes('<Accordion title="' + name + '"'), 'Event Accordion must remain present: ' + name);
      assert.ok(page.includes('<a id="-' + name.toLowerCase() + '"'), 'Historical event alias must survive: ' + name);
    }
  }
  assert.ok(first.xai.includes('connectionParameters.fixture_exact'), 'Qualified object owner must render parent.field rows');
  assert.ok(!first.xai.includes('fixture_alias'), 'Qualified Object metadata must win over a competing short owner');
  for (const marker of ['factory_send_one', 'factory_send_two']) {
    assert.equal(first.xai.split(JSON.stringify({fixture: marker}, null, 2)).length - 1, 1, 'Namespace factory must resolve its canonical function metadata key: ' + marker);
  }
  assert.ok(first.tts.includes('Overload 2'), 'Fixture must exercise overloaded method rendering');
  for (const marker of ['exact_send_one', 'exact_send_two', 'inherited_send_one', 'inherited_send_two']) {
    const json = JSON.stringify({fixture: marker}, null, 2);
    assert.equal(first.tts.split(json).length - 1, 1, 'Overloaded and inherited methods must render the complete JSON once: ' + marker);
  }
  assert.ok(!first.tts.includes('alias_send'), 'Qualified method metadata must win over a short alias');

  delete config.objectFieldPayloads['XAI.RealtimeTTSPlayerParameters.connectionParameters'];
  delete config.methodPayloads['XAI.RealtimeTTSPlayer.send'];
  const legacy = {docsUrl: 'https://example.test/single', description: 'Legacy single example', paramName: 'parameters', example: {fixture: 'single_example'}};
  config.methodPayloads['XAI.RealtimeTTSPlayer.sendMediaTo'] = legacy;
  config.methodPayloads['XAI.createRealtimeTTSPlayer'] = {...legacy, example: {fixture: 'single_factory_example'}};
  const second = render();
  assert.equal(second.xai.split(JSON.stringify({fixture: 'single_factory_example'}, null, 2)).length - 1, 1, 'Factory must preserve the legacy single-example form');
  assert.ok(second.xai.includes('connectionParameters.fixture_alias'), 'Short object owner must work when no qualified metadata exists');
  for (const marker of ['alias_send_one', 'alias_send_two', 'single_example']) {
    const json = JSON.stringify({fixture: marker}, null, 2);
    assert.equal(second.tts.split(json).length - 1, 1, 'Fallback overload and legacy inherited single-example JSON must be preserved once: ' + marker);
  }
}
