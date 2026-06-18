const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.AUTH_DB_USER = process.env.AUTH_DB_USER || 'test_user';
process.env.AUTH_DB_PASS = process.env.AUTH_DB_PASS || 'test_password';
process.env.AUTH_DB_NAME = process.env.AUTH_DB_NAME || 'test_auth';

const {
  app,
  assertRuntimeConfig,
  isValidISODate,
} = require('../server');

test('server exports the Express app without starting a listener', () => {
  assert.equal(typeof app.use, 'function');
  assert.equal(typeof app.listen, 'function');
});

test('runtime configuration accepts environment-provided auth settings', () => {
  assert.doesNotThrow(() => assertRuntimeConfig());
});

test('ISO date validation rejects malformed and impossible dates', () => {
  assert.equal(isValidISODate('2026-06-17'), true);
  assert.equal(isValidISODate('2026-02-29'), false);
  assert.equal(isValidISODate('2024-02-29'), true);
  assert.equal(isValidISODate('17/06/2026'), false);
  assert.equal(isValidISODate('2026-13-01'), false);
  assert.equal(isValidISODate(''), false);
});
