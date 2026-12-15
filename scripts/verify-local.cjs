// Reproducible local integration checks. Never points at an external environment.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const root=path.join(__dirname,'..');
const env=Object.fromEntries(fs.readFileSync(path.join(root,'.env'),'utf8').split(/\r?\n/).filter(l=>l && !l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1)];}));
const base=process.env.GOSTATE_VERIFY_URL || 'http://localhost:4000';
assert.ok(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Validação restrita ao ambiente local');
let token='';
const metrics=[];
async function request(method,url,body,status=200,override=token){
  const started=performance.now();
  const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(override?{Authorization:'Bearer '+override}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const data=await response.json();
  metrics.push({method,endpoint:url.split('?')[0],status:response.status,durationMs:Math.round(performance.now()-started)});
  assert.equal(response.status,status,`${method} ${url}: ${JSON.stringify(data)}`);
  return data;
}
async function until(fn,predicate,timeout=90000){
  const start=Date.now();
  while(Date.now()-start<timeout){const value=await fn();if(predicate(value)) return value;await new Promise(r=>setTimeout(r,350));}
  throw new Error('Estado esperado não observado no prazo');
}
async function main(){
  const health=await request('GET','/api/health'); assert.equal(health.db,'ok');
  const login=await request('POST','/api/auth/login',{email:env.ADMIN_EMAIL,password:env.ADMIN_PASSWORD}); token=login.token;
  await request('GET','/api/projects',undefined,401,'');
  await until(()=>request('GET','/api/agents'),data=>data.agents.some(a=>a.status==='online'));
  const suffix=randomUUID().slice(0,8);
  const project=(await request('POST','/api/projects',{name:'QA local sem IA '+suffix,description:'Casos locais controlados para validar o executor; sem chamadas externas.'},201)).project;
  const suite=(await request('POST',`/api/projects/${project.id}/suites`,{name:'Validação do goState'},201)).suite;
  const environment=(await request('POST',`/api/projects/${project.id}/environments`,{name:'Kiri local',variables:[{key:'API_URL',value:'http://backend:4000',secret:false}]},201)).data;
  const cases=[];
  const createCase=async(title,steps)=>{
    const tc=(await request('POST',`/api/suites/${suite.id}/testcases`,{title,steps},201)).test_case;
    cases.push(tc);return tc;
  };
  const canvas={editorMode:'canvas',nodes:[{id:'web',type:'webFlow',position:{x:100,y:100},data:{label:'Tela local',steps:[{type:'goto',params:{url:'data:text/html,<h1>QA sem IA</h1><button>Continuar</button>'}},{type:'expect_text',params:{selector:'h1',text:'QA sem IA'}}]}}],edges:[]};
  const web=await createCase('Canvas: verificar conteúdo da tela',canvas);
  const api=await createCase('API: status e contrato corretos',[{type:'api_call',params:{url:'{{API_URL}}/api/health',method:'GET',expectedStatus:'200',expectedBody:'{"status":"ok","db":"ok"}',timeout:'10000'}}]);
  const bad=await createCase('API: divergência deve reprovar',[{type:'api_call',params:{url:'{{API_URL}}/api/health',expectedStatus:'200',expectedBody:'{"status":"incorreto"}'}}]);
  const empty=await createCase('Caso vazio deve gerar erro',[]);
  const missing=await createCase('Variável ausente deve gerar falha',[{type:'goto',params:{url:'{{INEXISTENTE}}'}},{type:'expect_visible',params:{selector:'body'}}]);
  const reloaded=await request('GET',`/api/suites/${suite.id}/testcases/${web.id}`); assert.equal(reloaded.test_case.steps.editorMode,'canvas');
  const results=[];
  for(const [tc,expected] of [[web,'passed'],[api,'passed'],[bad,'failed'],[empty,'error'],[missing,'failed']]){
    await until(()=>request('GET','/api/agents'),data=>data.agents.some(a=>a.status==='online'));
    const execution=(await request('POST','/api/executions',{test_case_id:tc.id,environment_id:environment.id,screenshot_enabled:true,timeout:30000},201)).execution;
    const detail=await until(()=>request('GET',`/api/executions/${execution.id}`),data=>['passed','failed','error'].includes(data.execution.status));
    assert.equal(detail.execution.status,expected,JSON.stringify(detail));
    results.push({test:tc.title,status:detail.execution.status,executionId:execution.id,artifacts:detail.artifacts?.length || detail.execution.artifacts?.length || 0});
    if(tc===web) assert.ok(detail.artifacts?.length>0,'Evidência do sucesso deve persistir');
    if(tc===api){
      const artifact=detail.artifacts.find(a=>a.filename.includes('api-metrics'));
      assert.ok(artifact,'Métricas de API devem ser publicadas');
      const data=await request('GET',artifact.url); assert.equal(data[0].contractOk,true); assert.ok(data[0].durationMs>=0);
    }
  }
  const password=randomUUID()+'Aa1!';
  const user=(await request('POST','/api/users',{name:'QA isolamento '+suffix,email:`qa-${suffix}@example.invalid`,password,role:'viewer'},201)).user;
  try{
    const viewer=await request('POST','/api/auth/login',{email:`qa-${suffix}@example.invalid`,password});
    await request('GET',`/api/projects/${project.id}`,undefined,403,viewer.token);
    const visible=await request('GET','/api/projects',undefined,200,viewer.token); assert.equal(visible.projects.length,0);
    await request('PUT',`/api/suites/${suite.id}/testcases/${web.id}`,{title:'indevido'},403,viewer.token);
  }finally{if(user?.id) await request('DELETE',`/api/users/${user.id}`);}
  const output={checkedAt:new Date().toISOString(),base,projectId:project.id,suiteId:suite.id,webCaseId:web.id,results,metrics};
  fs.mkdirSync(path.join(root,'docs','validation'),{recursive:true});
  fs.writeFileSync(path.join(root,'docs','validation','local-results.json'),JSON.stringify(output,null,2));
  console.info(JSON.stringify({projectId:project.id,results,requests:metrics.length},null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
