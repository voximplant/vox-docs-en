#!/usr/bin/env node

import fs from 'node:fs';
import { buildErrorsMdx } from './lib/management-api-core.mjs';
import { auditMigration, validateSnapshot } from './lib/management-api-migration.mjs';
import YAML from 'yaml';

import {
  buildCurrentManagementApi,
  ERRORS_OUT,
  getOperation,
  isPublic,
  normaliseDescription,
  OPENAPI_OUT,
  validateValueAgainstSchema,
} from './lib/management-api-core.mjs';
import {
  collectUnreviewedVendorHitsFromManagementInput,
  documentMentionsVendor,
  formatUnreviewedVendorError,
  isRussiaSpecificApiExample,
  matchesVendorPattern,
  omitVendorKeyedFields,
  pruneRussiaSpecificExampleValue,
  sanitizeVendorData,
} from '../shared/int-vendor-filter.mjs';

function addError(errors, message) {
  errors.push(message);
}

function sortedNames(items) {
  return items.map((item) => item.name).sort((a, b) => a.localeCompare(b));
}

function assertCoverage(input, openapi, errors) {
  const publicMethods = (input.methods || []).filter(isPublic);
  const publicStructures = (input.structures || []).filter(
    (structure) => isPublic(structure) && !matchesVendorPattern(structure.name),
  );
  const publicMethodNames = new Set(publicMethods.map((method) => method.name));
  const operationIds = new Set(
    Object.values(openapi.paths || {})
      .map((pathItem) => pathItem?.post?.['x-voximplant-method-name'] || pathItem?.post?.operationId)
      .filter(Boolean),
  );

  if (Object.keys(openapi.paths || {}).length !== publicMethods.length) {
    addError(errors, `Expected ${publicMethods.length} OpenAPI paths, found ${Object.keys(openapi.paths || {}).length}`);
  }
  if (Object.keys(openapi.components?.schemas || {}).length !== publicStructures.length) {
    addError(
      errors,
      `Expected ${publicStructures.length} component schemas, found ${Object.keys(openapi.components?.schemas || {}).length}`,
    );
  }

  const missing = sortedNames(publicMethods).filter((name) => !operationIds.has(name));
  const extra = [...operationIds].sort((a, b) => a.localeCompare(b)).filter((name) => !publicMethodNames.has(name));
  if (missing.length > 0) addError(errors, `Missing public operations: ${missing.join(', ')}`);
  if (extra.length > 0) addError(errors, `Extra operations not present in legacy public methods: ${extra.join(', ')}`);
}

function assertDescriptionFidelity(input, openapi, errors) {
  for (const method of (input.methods || []).filter(isPublic)) {
    const operation = getOperation(openapi, method.name);
    if (!operation) continue;
    const methodDescription = normaliseDescription(method.description);
    if (methodDescription && !String(operation.description || '').includes(methodDescription)) {
      addError(errors, `${method.name}: method description was not preserved`);
    }

    const parametersByName = new Map((operation.parameters || []).map((parameter) => [parameter.name, parameter]));
    const requestBodyProperties =
      operation.requestBody?.content?.['multipart/form-data']?.schema?.properties || {};
    for (const param of method.params || []) {
      if (!isPublic(param) || !param.type || matchesVendorPattern(param.name)) continue;
      const expected = normaliseDescription(param.description);
      if (!expected) continue;
      const actual = parametersByName.get(param.name)?.description || requestBodyProperties[param.name]?.description;
      if (!actual || !String(actual).includes(expected)) {
        addError(errors, `${method.name}.${param.name}: parameter description was not preserved`);
      }
    }

    const responseProperties = operation.responses?.[200]?.content?.['application/json']?.schema?.properties || {};
    for (const ret of method.returns || []) {
      if (!isPublic(ret) || matchesVendorPattern(ret.name)) continue;
      const expected = normaliseDescription(ret.description);
      if (!expected) continue;
      const actual = responseProperties[ret.name]?.description;
      if (!actual || !String(actual).includes(expected)) {
        addError(errors, `${method.name}.${ret.name}: return description was not preserved`);
      }
    }
  }

  const schemas = openapi.components?.schemas || {};
  for (const structure of (input.structures || []).filter(isPublic)) {
    if (matchesVendorPattern(structure.name)) continue;
    const schema = schemas[structure.name];
    if (!schema) continue;
    const structureDescription = normaliseDescription(structure.description);
    if (structureDescription && !String(schema.description || '').includes(structureDescription)) {
      addError(errors, `${structure.name}: structure description was not preserved`);
    }
    for (const field of structure.fields || []) {
      if (!isPublic(field) || matchesVendorPattern(field.name)) continue;
      const expected = normaliseDescription(field.description);
      if (!expected) continue;
      const actual = schema.properties?.[field.name]?.description;
      if (!actual || !String(actual).includes(expected)) {
        addError(errors, `${structure.name}.${field.name}: field description was not preserved`);
      }
    }
  }
}

function assertResponseExamples(input, openapi, errors) {
  let checked = 0;
  let methodsWithExamples = 0;
  for (const method of (input.methods || []).filter(isPublic)) {
    const examples = (method.responseexamples || []).filter((example) => !example.api_ignore && example.data !== undefined);
    if (examples.length === 0) continue;
    methodsWithExamples++;
    const schema = getOperation(openapi, method.name)?.responses?.[200]?.content?.['application/json']?.schema;
    if (!schema) {
      addError(errors, `${method.name}: missing response schema`);
      continue;
    }
    examples.forEach((example, index) => {
      if (isRussiaSpecificApiExample(example)) return;
      const value = omitVendorKeyedFields(pruneRussiaSpecificExampleValue(sanitizeVendorData(example.data)));
      if (value === undefined) return;
      if (value && Array.isArray(value.result) && value.result.length === 0) return;
      checked++;
      const exampleErrors = validateValueAgainstSchema(schema, value, openapi);
      if (exampleErrors.length > 0) {
        addError(
          errors,
          `${method.name} response example ${index + 1} failed schema validation: ${exampleErrors.slice(0, 8).join('; ')}`,
        );
      }
    });
  }
  return { checked, methodsWithExamples };
}

function assertGeneratedFilesExist(errors) {
  if (!fs.existsSync(OPENAPI_OUT)) addError(errors, `Missing generated OpenAPI file: ${OPENAPI_OUT}`);
  if (!fs.existsSync(ERRORS_OUT)) addError(errors, `Missing generated errors page: ${ERRORS_OUT}`);
  if (fs.existsSync(OPENAPI_OUT)) {
    try {
      YAML.parse(fs.readFileSync(OPENAPI_OUT, 'utf-8'));
    } catch (error) {
      addError(errors, `Generated OpenAPI YAML cannot be parsed: ${error.message}`);
    }
  }
}

function assertNoUnreviewedVendorHits(input, errors) {
  const hits = collectUnreviewedVendorHitsFromManagementInput(input);
  if (hits.length) addError(errors, formatUnreviewedVendorError(hits, 'management-api/legacy/input.json'));
}

function assertGeneratedOpenApiHidesVendors(openapi, errors) {
  const text = YAML.stringify(openapi);
  if (documentMentionsVendor(text)) {
    addError(errors, 'Generated Management API OpenAPI still mentions a filtered INT vendor');
  }
}

function main() {
  const { input, openapi, overrides } = buildCurrentManagementApi();
  validateSnapshot(input);
  const errors = [];

  assertGeneratedFilesExist(errors);
  assertCoverage(input, openapi, errors);
  errors.push(...auditMigration(input, openapi, overrides, process.argv[2]));
  if (fs.existsSync(ERRORS_OUT) && fs.readFileSync(ERRORS_OUT, 'utf8').replace(/\r\n/g, '\n') !== buildErrorsMdx(input.errors)) {
    addError(errors, 'Generated errors page does not cover the current catalogue');
  }
  assertDescriptionFidelity(input, openapi, errors);
  assertNoUnreviewedVendorHits(input, errors);
  assertGeneratedOpenApiHidesVendors(openapi, errors);
  const exampleStats = assertResponseExamples(input, openapi, errors);

  if (errors.length > 0) {
    console.error(`Management API audit failed with ${errors.length} issue(s):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }

  console.log('Management API audit passed.');
  console.log(`  ${exampleStats.checked} legacy response example(s) validated across ${exampleStats.methodsWithExamples} method(s).`);
}

main();
