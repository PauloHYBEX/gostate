const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { compileGraphToPlaywright, compileStepsToPlaywright } = require('../dist/shared/test-compiler');

test('caso vazio não pode produzir aprovação', () => {
  assert.throws(() => compileStepsToPlaywright([]), /vazio/i);
});
test('API exige expectativa e gera status, JSON e métricas', () => {
  assert.throws(() => compileStepsToPlaywright([{type:'api_call',params:{url:'{{API_URL}}'}}]), /status/i);
  const code = compileStepsToPlaywright([{type:'api_call',params:{url:'{{API_URL}}',expectedStatus:'200',expectedBody:'{"ok":true}'}}]);
  assert.match(code, /durationMs/);
  assert.match(code, /toMatchObject/);
  assert.match(code, /\.status\(\)/);
  new vm.Script(code);
});
test('Canvas rejeita ciclos, desconexões e nós desconhecidos', () => {
  const node = {id:'a',type:'webFlow',data:{steps:[{type:'expect_visible',params:{selector:'body'}}]}};
  assert.throws(() => compileGraphToPlaywright({nodes:[node],edges:[{source:'a',target:'a'}]}), /ciclo|inicial/i);
  assert.throws(() => compileGraphToPlaywright({nodes:[node,{...node,id:'b'}],edges:[]}), /inicial|conect/i);
  assert.throws(() => compileGraphToPlaywright({nodes:[{...node,type:'invalid'}],edges:[]}), /tipo/i);
});
test('Canvas com ramo convergente mantém validação nos dois caminhos', () => {
  const nodes = [
    {id:'a',type:'ifCondition',data:{selector:'body'}},
    {id:'b',type:'logNode',data:{message:'sim'}},
    {id:'c',type:'logNode',data:{message:'não'}},
    {id:'d',type:'webFlow',data:{steps:[{type:'expect_text',params:{selector:'body',text:'fim'}}]}}
  ];
  const code = compileGraphToPlaywright({nodes,edges:[{source:'a',target:'b',sourceHandle:'true'},{source:'a',target:'c',sourceHandle:'false'},{source:'b',target:'d'},{source:'c',target:'d'}]});
  assert.equal((code.match(/toContainText/g)||[]).length,2);
  new vm.Script(code);
});
test('passos desconhecidos e espera fixa falham explicitamente', () => {
  assert.throws(() => compileStepsToPlaywright([{type:'unknown'}]), /desconhecido/i);
  assert.throws(() => compileStepsToPlaywright([{type:'wait_ms'}]), /estado/i);
});
