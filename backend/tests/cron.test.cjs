const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cronMatchesDate}=require('../dist/scheduler/cron-match');
test('cron respeita hora, dia, mês, listas e intervalos',()=>{
  const monday=new Date(2026,11,7,8,0);
  assert.equal(cronMatchesDate('0 8 * * 1-5',monday),true);
  assert.equal(cronMatchesDate('0 9 * * 1-5',monday),false);
  assert.equal(cronMatchesDate('0 8 1 * *',monday),false);
  assert.equal(cronMatchesDate('0 8 * 1 *',monday),false);
  assert.equal(cronMatchesDate('0 8,18 * * 1',monday),true);
  assert.equal(cronMatchesDate('*/15 * * * *',new Date(2026,11,7,8,16)),false);
});
