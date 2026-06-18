const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const oldAmount = '12';

test('tracked source does not contain hardcoded local secrets', () => {
  const files = [
    'server.js',
    'package.json',
    'public/index.html',
    'public/manifest.json',
  ];
  const combined = files.map(read).join('\n');
  const internalAuthName = ['fin', 'control'].join('');

  assert.doesNotMatch(combined, new RegExp(internalAuthName, 'i'));
  assert.doesNotMatch(read('server.js'), /\b[a-f0-9]{48,}\b/i);
  assert.doesNotMatch(read('server.js'), /password:\s*'(?!AUTH_DB_PASS)[^']{8,}'/);
});

test('the app ships with English defaults and an internal Portuguese toggle', () => {
  const html = read('public/index.html');
  const manifest = JSON.parse(read('public/manifest.json'));

  assert.match(html, /<html lang="en">/);
  assert.match(html, /const I18N = \{/);
  assert.match(html, /toggleLanguage/);
  assert.match(html, /saveLanguagePreference/);
  assert.match(html, /language: lang/);
  assert.match(html, /Energy Challenge/);
  assert.match(html, /settings-item-price/);
  assert.equal(manifest.name, 'Energy Challenge');
  assert.equal(manifest.description, 'Skip energy drinks, build better habits');
});

test('settings schema supports per-user language preferences', () => {
  const schema = read('docs/schema.sql');
  const server = read('server.js');

  assert.match(schema, /user_id VARCHAR\(64\) NOT NULL PRIMARY KEY/);
  assert.match(schema, /language VARCHAR\(8\) NOT NULL DEFAULT 'en'/);
  assert.match(server, /language VARCHAR\(8\) NOT NULL DEFAULT 'en'/);
});

test('frontend script is valid JavaScript', () => {
  const html = read('public/index.html');
  const script = html.match(/<script>([\s\S]*)<\/script>/)?.[1];

  assert.ok(script, 'inline script is missing');
  assert.doesNotThrow(() => new Function(script));
});

test('publishable source does not use old brand or price-specific challenge copy', () => {
  const publishable = [
    'README.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    'server.js',
    'public/index.html',
    'public/manifest.json',
    'package.json',
    '.env.example',
    'docs/schema.sql',
  ].map(read).join('\n');
  const oldBrand = ['Mon', 'ster'].join('');
  const oldBrandLower = oldBrand.toLowerCase();
  const oldRecordColumn = ['tomou', oldBrandLower].join('_');
  const oldDatabaseName = ['desafio', oldBrandLower].join('_');
  const oldEnvName = ['CHALLENGE', 'DAILY', 'VALUE'].join('_');
  assert.doesNotMatch(publishable, new RegExp(oldBrand, 'i'));
  assert.doesNotMatch(publishable, new RegExp(`Desafio\\s+R?\\$?${oldAmount}`, 'i'));
  assert.doesNotMatch(publishable, new RegExp(`${oldEnvName}|${oldRecordColumn}|${oldDatabaseName}`, 'i'));
});

test('English-facing copy does not use Brazilian currency branding', () => {
  const englishDocs = [
    'README.md',
    'CONTRIBUTING.md',
    'server.js',
    'public/manifest.json',
    'package.json',
  ].map(read).join('\n');

  assert.doesNotMatch(englishDocs, /R\$/);
  assert.doesNotMatch(englishDocs, new RegExp(`\\$${oldAmount}`));
});

test('payment wallet copy is not present in publishable source', () => {
  const publishable = [
    'README.md',
    'server.js',
    'public/index.html',
    'public/manifest.json',
  ].filter(file => fs.existsSync(path.join(root, file))).map(read).join('\n');
  const blockedPaymentBrand = ['Mer' + 'cado', 'Pago'].join('\\s*');

  assert.doesNotMatch(publishable, new RegExp(blockedPaymentBrand, 'i'));
});

test('open source contribution scaffolding exists', () => {
  [
    'README.md',
    'LICENSE',
    'CONTRIBUTING.md',
    'SECURITY.md',
    '.env.example',
    '.github/workflows/ci.yml',
  ].forEach(file => {
    assert.equal(fs.existsSync(path.join(root, file)), true, `${file} is missing`);
  });
});
