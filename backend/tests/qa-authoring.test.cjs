const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildGuidedCase } = require('../dist/modules/qa-authoring/application/build-guided-case');
const { compileStepsToPlaywright } = require('../dist/shared/test-compiler');

const design = { objective: 'Consultar situação', businessRule: 'A situação deve estar disponível', preconditions: 'Ambiente de testes preparado' };
test('campo obrigatório exige alvos semânticos e mensagem que aparece após a tentativa', () => {
  const input = { ...design, template: 'web-required-field', url: '{{WEB_URL}}/cadastro', fieldLabel: 'Nome completo', submitLabel: 'Salvar "cadastro"', expectedText: 'Informe o nome' };
  const result = buildGuidedCase(input);
  assert.equal(result.source.template, input.template);
  assert.deepEqual(result.steps.map(step => step.type), ['goto', 'clear', 'expect_value', 'expect_hidden', 'click', 'expect_visible']);
  assert.equal(result.steps[4].params.selector, 'role=button[name="Salvar \\"cadastro\\""]');
  assert.equal(result.steps[3].params.selector, result.steps[5].params.selector);
  assert.match(compileStepsToPlaywright(result.steps), /toBeHidden/);
  assert.throws(() => buildGuidedCase({ ...input, fieldLabel: ' ' }), /campo/);
});
test('modelo de API preserva intenção e exige status e corpo sem realizar chamadas', () => {
  const result = buildGuidedCase({ ...design, template: 'api-contract', url: '{{API_URL}}/status', expectedStatus: 200, expectedBody: '{"ok":true}' });
  assert.equal(result.type, 'api');
  assert.match(result.description, /Ambiente de testes preparado/);
  assert.match(result.description, /qa-authoring\/1/);
  assert.match(compileStepsToPlaywright(result.steps), /durationMs/);
  assert.throws(() => buildGuidedCase({ ...design, template: 'api-contract', url: '{{API_URL}}', expectedStatus: 200 }), /corpo/i);
});
test('modelo web usa expectativa explícita e serializa texto sem interpolar código', () => {
  const text = 'Pedido "registrado"';
  const result = buildGuidedCase({ ...design, template: 'web-text', url: '{{WEB_URL}}/pedidos', expectedText: text });
  assert.equal(result.steps[1].params.selector, 'text=' + JSON.stringify(text));
  assert.equal(result.steps[2].params.text, text);
  assert.match(compileStepsToPlaywright(result.steps), /toContainText/);
  assert.doesNotMatch(compileStepsToPlaywright(result.steps), /waitForTimeout/);
});
test('modelo rejeita intenção vazia, protocolos executáveis, credenciais e contrato vazio', () => {
  const base = { ...design, template: 'api-contract', url: '{{API_URL}}', expectedStatus: 200, expectedBody: '{"ok":true}' };
  for (const change of [{objective: ' '}, {url:'javascript:alert(1)'}, {url:'https://user:password@example.org'}, {expectedBody:'{}'}, {expectedBody:'[]'}, {expectedStatus:99}, {template:'unknown'}]) {
    assert.throws(() => buildGuidedCase({...base, ...change}));
  }
});
