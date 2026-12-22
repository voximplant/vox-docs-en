import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { preparePublicSpec } from './import-public-openapi.mjs';

const server = 'https://api.example.com';
const publicSpec = {
  openapi: '3.1.0',
  info: { description: 'Public API documentation.', version: 'v0' },
  security: [{ bearerAuth: [] }, { sessionAuth: [] }],
  paths: {
    '/v2/applications': {
      get: {
        operationId: 'getApplications',
        tags: ['Applications'],
        responses: { '200': { $ref: '#/components/responses/ApplicationsResponse' } },
      },
    },
    '/platform_api/**': { post: { operationId: 'legacyProxy' } },
  },
  components: {
    schemas: { Application: { type: 'object' }, Unused: { type: 'string' } },
    responses: {
      ApplicationsResponse: {
        description: 'OK',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } },
      },
    },
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer' },
      sessionAuth: { type: 'http', scheme: 'SID' },
    },
  },
};

test('imports only public v2 routes and the components they use', () => {
  const result = preparePublicSpec(publicSpec, server);
  assert.deepEqual(result.paths, { '/v2/applications': publicSpec.paths['/v2/applications'] });
  assert.deepEqual(result.components.schemas, { Application: publicSpec.components.schemas.Application });
  assert.deepEqual(result.components.responses, publicSpec.components.responses);
  assert.deepEqual(result.components.securitySchemes, {
    bearerAuth: {
      ...publicSpec.components.securitySchemes.bearerAuth,
      description: 'Send a service account JWT as `Authorization: Bearer <JWT>`. Create the token as described in [Authorization](/api-reference/management-api/authorization).',
    },
    sessionAuth: {
      ...publicSpec.components.securitySchemes.sessionAuth,
      description: 'Send `Authorization: SID <account_id>/<session_id>` with an active session. See [Authorization](/api-reference/management-api/authorization).',
    },
  });
  assert.equal(result.info.title, 'Voximplant Management API v2');
  assert.deepEqual(result.security, publicSpec.security);
  assert.deepEqual(result.servers, [{ url: server }]);
});

test('rejects a full document and broken references', () => {
  assert.throws(() => preparePublicSpec({
    ...publicSpec, info: { description: 'Full API documentation.' },
  }, server), /Expected the public Swagger document/);
  const invalid = structuredClone(publicSpec);
  delete invalid.components.schemas.Application;
  assert.throws(() => preparePublicSpec(invalid, server), /Missing OpenAPI reference/);
});

test('makes the alternative recording fields visible to Fern without making either one mandatory on its own', () => {
  const source = structuredClone(publicSpec);
  source.paths['/v2/recordings'] = {
    delete: {
      operationId: 'deleteRecordingFiles',
      requestBody: {
        content: { 'application/json': { schema: { $ref: '#/components/schemas/DeleteRecordRequest' } } },
      },
    },
  };
  const properties = { recordId: { type: 'integer' }, recordUrl: { type: 'string' } };
  source.components.schemas.DeleteRecordRequest = {
    type: 'object', additionalProperties: false, properties,
    anyOf: [{ required: ['recordId'] }, { required: ['recordUrl'] }],
  };
  const { schemas } = preparePublicSpec(source, server).components;
  assert.deepEqual(schemas.DeleteRecordRequest.anyOf, [
    { type: 'object', additionalProperties: false, properties, required: ['recordId'] },
    { type: 'object', additionalProperties: false, properties, required: ['recordUrl'] },
  ]);
});

test('keeps the checked-in snapshot free of legacy proxy and unreachable components', () => {
  const snapshot = JSON.parse(readFileSync(new URL('../../fern/apis/management-api-v2/openapi.json', import.meta.url), 'utf8'));
  const reconstructed = preparePublicSpec({
    ...snapshot,
    info: { ...snapshot.info, description: 'Public API documentation.' },
  }, snapshot.servers[0].url);
  assert.deepEqual(snapshot, reconstructed);
});
