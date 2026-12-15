const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../frontend/node_modules/typescript');
test('trocar modelo mantém notas livres e somente um design ativo', () => {
  const source = fs.readFileSync('frontend/src/features/qa-authoring/guided-description.ts', 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports });
  const web = exports.replaceGuidedDescription('Nota de negócio livre', 'Resultado esperado: texto web');
  const api = exports.replaceGuidedDescription(web, 'Resultado esperado: status e JSON');
  assert.match(api, /Nota de negócio livre/);
  assert.match(api, /status e JSON/);
  assert.doesNotMatch(api, /texto web/);
  assert.equal((api.match(/gostate:qa-design:start/g) || []).length, 1);
});
