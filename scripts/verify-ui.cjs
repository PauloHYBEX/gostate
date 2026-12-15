const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium,expect}=require('../agent/node_modules/@playwright/test');
const root=path.join(__dirname,'..');
const env=Object.fromEntries(fs.readFileSync(path.join(root,'.env'),'utf8').split(/\r?\n/).filter(l=>l && !l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1)];}));
const results=JSON.parse(fs.readFileSync(path.join(root,'docs/validation/local-results.json')));
const screenshots=path.join(root,'docs/screenshots');
const base=process.env.GOSTATE_UI_URL || 'http://localhost:5173';
async function main(){
 await expect.poll(async()=>{try{return (await fetch(base,{signal:AbortSignal.timeout(3000)})).status===200;}catch{return false;}},{timeout:15000,message:'Frontend pronto'}).toBe(true);
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_BROWSER_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'});
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 fs.mkdirSync(screenshots,{recursive:true});
 try{
  await page.goto(base+'/login');
  await page.screenshot({path:path.join(screenshots,'login.png'),fullPage:true});
  await page.locator('input[type=email]').fill(env.ADMIN_EMAIL);
  await page.locator('input[type=password]').fill(env.ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.screenshot({path:path.join(screenshots,'dashboard.png'),fullPage:true});
  await page.goto(`${base}/suites/${results.suiteId}/testcases/${results.webCaseId}/editor`);
  await expect(page.getByRole('heading',{name:'Canvas: verificar conteúdo da tela'})).toBeVisible();
  await page.getByRole('button',{name:'Passos',exact:true}).click();
  await page.getByRole('button',{name:'Canvas',exact:true}).click();
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(page.getByText('Test Case salvo com sucesso')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'Canvas: verificar conteúdo da tela'})).toBeVisible();
  await page.screenshot({path:path.join(screenshots,'editor-steps.png'),fullPage:true});
  const layouts=[];
  for(const width of [1920,1366,1024,412,375,360]){
   await page.setViewportSize({width,height:width<500?812:900});
   if (width < 768) { await expect(page.getByRole('button',{name:'Expandir menu'})).toBeVisible(); await expect(page.locator('aside')).toHaveCSS('width','56px'); }
   const mainWidth=await page.locator('main').evaluate(el=>el.getBoundingClientRect().width);
   assert.ok(mainWidth >= width - (width < 768 ? 60 : 230), 'Editor comprimido pelo menu');
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
   layouts.push({width,overflow,mainWidth});
   await expect.poll(async()=>{
     const node=await page.locator('.react-flow__node').first().boundingBox();
     const canvas=await page.locator('.react-flow').boundingBox();
     return !!node && !!canvas && node.x >= canvas.x - 1 && node.x+node.width <= canvas.x+canvas.width+1;
   }, {message:'Canvas deve caber em '+width+'px'}).toBe(true);
   await page.screenshot({path:path.join(screenshots,`editor-${width}.png`),fullPage:true});
   assert.equal(overflow,false,`Overflow horizontal no editor em ${width}px`);
  }
  await page.locator('.react-flow__node').first().click();
  await expect(page.getByText('Configurações do Bloco')).toBeVisible();
  await expect(page.getByLabel('Tipo do passo 1')).toBeVisible();
  const panelOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(panelOverflow,false,'Painel de configuração mobile não pode ter overflow');
  await page.screenshot({path:path.join(screenshots,'editor-config-360.png'),fullPage:true});
  await page.getByText('Configurações do Bloco').locator('..').getByRole('button').click();
  await page.setViewportSize({width:1366,height:768});
  await page.getByRole('button',{name:'Executar',exact:true}).click();
  await expect(page.getByLabel('Ambiente de teste')).toBeVisible();
  await page.getByLabel('Ambiente de teste').selectOption({label:'Kiri local'});
  await page.getByRole('button',{name:'Disparar',exact:true}).click();
  await expect(page).toHaveURL(/executions\//);
  await page.screenshot({path:path.join(screenshots,'execucao-ao-vivo.png'),fullPage:true});
  const media=results.results.find(r=>r.status==='passed').executionId;
  await page.goto(`${base}/executions/${media}`);
  await page.getByRole('button',{name:/Artefatos \(/}).click();
  const image=page.locator('img').first();
  await expect(image).toBeVisible();
  await expect.poll(()=>image.evaluate(el=>el.complete && el.naturalWidth>0)).toBe(true);
  await page.screenshot({path:path.join(screenshots,'artefatos.png'),fullPage:true});
  await page.goto('http://localhost:4001');
  await page.screenshot({path:path.join(screenshots,'admin-login.png'),fullPage:true});
  await page.locator('input[type=email]').fill(env.ADMIN_EMAIL);
  await page.locator('input[type=password]').fill(env.ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await page.screenshot({path:path.join(screenshots,'admin-dashboard.png'),fullPage:true});
  fs.writeFileSync(path.join(root,'docs/validation/ui-results.json'),JSON.stringify({checkedAt:new Date().toISOString(),layouts,pageErrors:errors},null,2));
  assert.deepEqual(errors,[]);
  console.info(JSON.stringify({layouts,pageErrors:errors}));
 }catch(error){await page.screenshot({path:path.join(screenshots,'ui-failure.png'),fullPage:true});throw error;}finally{await browser.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
