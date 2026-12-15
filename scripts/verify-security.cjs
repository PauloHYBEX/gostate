const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {io}=require('../agent/node_modules/socket.io-client');
const root=path.join(__dirname,'..');
const env=require('../agent/node_modules/dotenv').parse(fs.readFileSync(path.join(root,'.env')));
const fixture=JSON.parse(fs.readFileSync(path.join(root,'docs/validation/local-results.json')));
const base='http://localhost:4000';
let token='';
const checks=[];
async function req(method,url,body,status=200,auth=token){
 const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
 assert.equal(response.status,status,`${method} ${url.split('?')[0]}: ${text}`);return data;
}
async function until(fn,predicate,timeout=90000){const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(predicate(value))return value;await new Promise(r=>setTimeout(r,250));}throw new Error('Estado não atingido');}
function connected(auth){return new Promise((resolve,reject)=>{const socket=io(base,{auth:{token:auth},transports:['websocket'],reconnection:false,timeout:5000});socket.once('connect',()=>resolve(socket));socket.once('connect_error',e=>{socket.close();reject(e);});});}
async function main(){
 token=(await req('POST','/api/auth/login',{email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD})).token;
 const media=(await req('GET',`/api/executions/${fixture.results[0].executionId}`)).artifacts[0];
 await req('GET',media.url.split('?')[0],undefined,401,'');
 const publicUrl=media.url.split('?')[0].replace('/api/artifacts/','/data/artifacts/');await req('GET',publicUrl,undefined,404,'');
 const signed=await fetch(base+media.url);assert.equal(signed.status,200);checks.push('Mídia assinada acessível; caminhos não autorizados bloqueados');
 const suffix=randomUUID().slice(0,8),password=randomUUID()+'Aa1!';
 const editor=(await req('POST','/api/users',{name:'QA socket',email:`editor-${suffix}@example.invalid`,password,role:'tester'},201)).user;
 const outsider=(await req('POST','/api/users',{name:'QA externo',email:`outsider-${suffix}@example.invalid`,password,role:'tester'},201)).user;
 const sockets=[];let scheduleId;
 try{
  await req('POST',`/api/projects/${fixture.projectId}/members`,{email:`editor-${suffix}@example.invalid`,role:'editor'},201);
  const editorToken=(await req('POST','/api/auth/login',{email:`editor-${suffix}@example.invalid`,password})).token;
  const outsiderToken=(await req('POST','/api/auth/login',{email:`outsider-${suffix}@example.invalid`,password})).token;
  await req('GET',media.url.split('?')[0],undefined,403,outsiderToken);
  const editorSocket=await connected(editorToken),otherSocket=await connected(outsiderToken);sockets.push(editorSocket,otherSocket);
  const leaked=[];otherSocket.onAny((event,data)=>{if(event.startsWith('exec:'))leaked.push({event,data});});
  const event=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Editor não recebeu evento da execução')),10000);editorSocket.once('exec:created',data=>{clearTimeout(timer);resolve(data);});});
  await req('POST','/api/executions',{test_case_id:fixture.webCaseId},201);await event;
  await until(()=>req('GET','/api/agents'),data=>data.agents.some(a=>a.status==='online'));
  assert.equal(leaked.length,0);checks.push('Eventos de execução chegam ao editor e não chegam a outro projeto');
  const disconnected=new Promise(resolve=>editorSocket.once('disconnect',resolve));
  await req('PUT',`/api/users/${editor.id}`,{active:false});await disconnected;
  await assert.rejects(()=>connected(editorToken),/inativo|removido/);checks.push('Usuário inativo perde Socket.IO e JWT antigo não reconecta');
  const tc=(await req('POST',`/api/suites/${fixture.suiteId}/testcases`,{title:'QA cancelamento controlado',steps:[{type:'goto',params:{url:'data:text/html,<h1>Cancelamento</h1>'}},{type:'expect_visible',params:{selector:'#inexistente'}}]},201)).test_case;
  const execution=(await req('POST','/api/executions',{test_case_id:tc.id,timeout:30000},201)).execution;
  await until(()=>req('GET',`/api/executions/${execution.id}`),data=>data.execution.status==='running');
  await req('POST',`/api/executions/${execution.id}/cancel`,{});
  await until(()=>req('GET','/api/agents'),data=>data.agents.some(a=>a.status==='online'));
  const cancelled=await req('GET',`/api/executions/${execution.id}`);assert.equal(cancelled.execution.status,'cancelled');checks.push('Cancelamento preserva status terminal e libera agente');
  await req('POST','/api/schedules',{project_id:fixture.projectId,cron:'inválido',label:'inválido'},400);
  const apiCase=fixture.results.find(r=>r.test.startsWith('API: status'));
  const source=(await req('GET',`/api/executions/${apiCase.executionId}`)).execution;
  const schedule=(await req('POST','/api/schedules',{project_id:fixture.projectId,test_case_id:source.test_case_id,environment_id:source.environment_id,cron:'* * * * *',enabled:true,label:'QA temporário — apagar ao terminar'},201)).schedule;scheduleId=schedule.id;
  assert.equal(schedule.environment_id,source.environment_id);
  const dispatched=await until(()=>req('GET',`/api/executions?project_id=${fixture.projectId}`),data=>data.executions.some(e=>e.schedule_id===schedule.id),75000);
  await req('PATCH',`/api/schedules/${schedule.id}`,{enabled:false});
  const scheduled=dispatched.executions.find(e=>e.schedule_id===schedule.id);
  const done=await until(()=>req('GET',`/api/executions/${scheduled.id}`),data=>['passed','failed','error'].includes(data.execution.status));
  assert.equal(done.execution.status,'passed');checks.push('Agendamento real executa Canvas/API com ambiente persistido e CRON válido');
 }finally{
  for(const s of sockets)s.close();
  if(scheduleId)await req('DELETE',`/api/schedules/${scheduleId}`,undefined,204);
  for(const user of [editor,outsider])await req('DELETE',`/api/users/${user.id}`);
 }
 fs.writeFileSync(path.join(root,'docs/validation/security-results.json'),JSON.stringify({checkedAt:new Date().toISOString(),checks},null,2));console.info(JSON.stringify(checks,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
