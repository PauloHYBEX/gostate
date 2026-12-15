const { chromium, expect } = require('@playwright/test');
const { rename, writeFile } = require('node:fs/promises');
const path = require('node:path');

const origin = 'http://127.0.0.1';
const scenarioIds = ['2127-CT01', '2127-CT02', '2127-CT03'];
const authPaths = new Set(['/api/account/login', '/api/account/trocarnegocio']);
const telemetryPath = '/api/logsistema/savesystemlogs';
const deliveryHoursTitle = /entrega fora do horário de funcionamento/i;

class LaunchPage {
  constructor(page) {
    this.page = page;
    this.launch = page.getByRole('button', { name: /lançar pedido/i }).filter({ visible: true });
    this.dialog = page.locator('mat-dialog-container:visible, .modal.show:visible').filter({ hasText: /atenção/i });
  }
  marker(tag) {
    return this.page.locator(`${tag} span.text-danger:visible`).filter({ hasText: /^\s*\*\s*$/ });
  }
  async closeWarning() {
    await this.dialog.getByRole('button', { name: /fechar|^ok$/i }).click();
  }
  async clickLaunch() {
    await expect(this.launch).toBeEnabled();
    await this.launch.evaluate(button => button.scrollIntoView({ block: 'center', inline: 'nearest' }));
    await this.launch.click();
  }
  async selectCustomer(name, markStep) {
    const customer = this.page.locator('app-cliente #selectcli');
    const input = customer.locator('input:visible');
    markStep('digitar o cliente QA');
    await input.click();
    // A leading digit can select the code-only lookup in the Essence settings.
    const search = name.replace(/^\d+\s+/, '');
    const lookup = this.page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname.toLowerCase() === '/api/cliente/buscarclienteslancamento' &&
        url.searchParams.get('desc') === search;
    }, { timeout: 15000 });
    await input.pressSequentially(search);
    markStep('consultar os clientes da loja QA');
    const response = await lookup;
    const authReasons = ['Missing Authorization', 'Missing Jwt Token', 'Different NegocioId', 'Different UsuarioId',
      'Invalid NegocioId', 'Invalid UsuarioId', 'Invalid token', 'Usuario Deslogado'];
    const reason = authReasons.find(value => value === response.statusText());
    markStep(`consultar os clientes da loja QA com HTTP ${response.status()}${reason ? ' (' + reason + ')' : ''}`);
    expect(response.ok()).toBeTruthy();
    const customers = await response.json();
    expect(Array.isArray(customers.Clientes)).toBeTruthy();
    markStep('selecionar o cliente QA na lista');
    const option = this.page.locator('.ng-option:visible').filter({ hasText: name }).first();
    const [selected] = await Promise.all([
      this.page.waitForResponse(response =>
        new URL(response.url()).pathname.toLowerCase() === '/api/cliente/get', { timeout: 15000 }),
      option.click(),
    ]);
    markStep(`carregar o cliente selecionado com HTTP ${selected.status()}`);
    expect(selected.ok()).toBeTruthy();
    const { Nome } = await selected.json();
    expect(typeof Nome === 'string' && Nome.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))).toBeTruthy();
    markStep('confirmar o cliente selecionado no formulário');
    await expect(this.page.locator('app-cliente img[alt="Ok"]:visible')).toBeVisible();
  }
}

async function openLaunch(page) {
  const waitForAccountPost = action => page.waitForResponse(response =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname.toLowerCase() === '/api/account/' + action,
  { timeout: 25000 });
  await page.goto(origin + '/#/login', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({
    content: 'input[type=email], input[formcontrolname=email], input[type=password] { -webkit-text-security: disc !important; }',
  });
  await page.locator('input[type=email], input[formcontrolname=email]').first().fill(process.env.QA_EMAIL);
  await page.locator('input[type=password]').first().fill(process.env.QA_PASSWORD);
  const [login] = await Promise.all([
    waitForAccountPost('login'),
    page.getByRole('button', { name: /acessar|entrar/i }).first().click(),
  ]);
  expect(login.ok()).toBeTruthy();
  await page.waitForURL(url => !url.hash.startsWith('#/login'), { timeout: 20000 });
  if (new URL(page.url()).hash.includes('/modulo')) {
    const [moduleChange] = await Promise.all([
      waitForAccountPost('trocarnegocio'),
      page.getByText(/^go\.?$/i).filter({ visible: true }).first().click(),
    ]);
    expect(moduleChange.ok()).toBeTruthy();
    // The module selector revokes the previous token and saves its replacement before navigating.
    await page.waitForURL(url => !url.hash.startsWith('#/modulo'), { timeout: 20000 });
  }
  const storeSelector = page.locator('#loja-btn');
  await expect(storeSelector).toBeVisible({ timeout: 20000 });
  if (!(await storeSelector.innerText()).toLocaleUpperCase('pt-BR').includes(process.env.QA_STORE.toLocaleUpperCase('pt-BR'))) {
    const previousToken = await page.evaluate(() => sessionStorage.getItem('jwt'));
    await storeSelector.click();
    const [storeChange] = await Promise.all([
      waitForAccountPost('trocarnegocio'),
      page.locator('#loja-body label.loja-item').filter({ hasText: process.env.QA_STORE }).click(),
    ]);
    expect(storeChange.ok()).toBeTruthy();
    await page.waitForFunction(previous => {
      const current = sessionStorage.getItem('jwt');
      return Boolean(current) && current !== previous;
    }, previousToken, { timeout: 20000 });
  }
  await expect(storeSelector).toContainText(process.env.QA_STORE, { ignoreCase: true, timeout: 20000 });
  await page.goto(origin + '/?qa=2127#/lancamento', { waitUntil: 'domcontentloaded' });
  await expect(storeSelector).toContainText(process.env.QA_STORE, { ignoreCase: true, timeout: 20000 });
  const form = new LaunchPage(page);
  await expect(form.launch).toBeVisible({ timeout: 20000 });
  return form;
}

async function run() {
  const report = { state: 'failed', message: '', scenarios: [], cleanupAt: null, screenshot: null };
  const browser = await chromium.launch();
  const mediaDir = process.env.GOSTATE_RUN_MEDIA;
  let context;
  let timer;
  let frame;
  let recording;
  try {
    context = await browser.newContext({
      serviceWorkers: 'block',
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      ...(mediaDir ? { recordVideo: { dir: mediaDir, size: { width: 960, height: 540 } } } : {}),
    });
    let authenticating = true;
    let deniedWrites = 0;
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      if (url.origin === origin && (['GET', 'HEAD', 'OPTIONS'].includes(method) ||
        (authenticating && method === 'POST' && authPaths.has(url.pathname.toLowerCase())))) {
        await route.continue();
        return;
      }
      const isTelemetry = url.origin === origin && method === 'POST' && url.pathname.toLowerCase() === telemetryPath;
      if (!isTelemetry && !['GET', 'HEAD', 'OPTIONS'].includes(method)) deniedWrites++;
      await route.abort();
    });
    const page = await context.newPage();
    recording = page.video();
    page.setDefaultTimeout(7000);
    const answerLater = page.getByRole('button', { name: /^responder depois$/i });
    await page.addLocatorHandler(answerLater, button => button.click());
    const deliveryHoursNotice = page.locator('mat-dialog-container:visible').filter({ hasText: deliveryHoursTitle });
    await page.addLocatorHandler(deliveryHoursNotice, async notice => {
      // The notice dismisses the time warning without changing the date or saving an order.
      await notice.getByRole('button', { name: /^continuar$/i }).click();
    });
    const form = await openLaunch(page);
    authenticating = false;
    if (mediaDir) {
      const publish = () => {
        if (frame) return;
        const draft = path.join(mediaDir, 'live.tmp');
        frame = page.screenshot({ type: 'jpeg', quality: 50, timeout: 1200 })
          .then(image => writeFile(draft, image))
          .then(() => rename(draft, path.join(mediaDir, 'live.jpg')))
          .catch(() => {})
          .finally(() => { frame = undefined; });
      };
      publish();
      timer = setInterval(publish, 950);
    }
    deniedWrites = 0;
    let step;
    const markStep = name => { step = name; };
    const scenarios = [
      async () => {
        await expect(form.marker('app-cliente').first()).toBeVisible();
        await expect(form.marker('app-tipo-entrada').first()).toBeVisible();
      },
      async () => {
        markStep('aguardar o botão Lançar Pedido ficar habilitado');
        await expect(form.launch).toBeEnabled();
        markStep('clicar em Lançar Pedido com o formulário em branco');
        await form.clickLaunch();
        markStep('verificar o modal de campos obrigatórios em branco');
        await expect(form.dialog).toBeVisible();
        await expect(form.dialog).toContainText(/cliente/i);
        await expect(form.dialog).toContainText(/tipo de entrada/i);
        const image = (await form.dialog.screenshot()).toString('base64');
        if (image.length < 1400000) report.screenshot = 'data:image/png;base64,' + image;
        markStep('validar os avisos após fechar o primeiro modal');
        await form.closeWarning();
        await expect(form.dialog).toBeHidden();
        await expect(page.locator('small.text-danger:visible').first()).toBeVisible();
        await expect(form.launch).toBeEnabled();
      },
      async () => {
        await form.selectCustomer(process.env.QA_CUSTOMER, markStep);
        markStep('clicar em Lançar Pedido com a combinação parcial');
        await form.clickLaunch();
        markStep('aguardar o modal da combinação parcial');
        await expect(form.dialog, 'modal da combinação parcial').toBeVisible();
        const evidence = (await form.dialog.screenshot()).toString('base64');
        if (evidence.length < 1400000) report.screenshot = 'data:image/png;base64,' + evidence;
        markStep('verificar se Tipo de entrada aparece entre as pendências');
        await expect(form.dialog, 'tipo de entrada informado como pendente').toContainText(/tipo de entrada/i);
        markStep('verificar se Dados de coleta ou entrega aparece entre as pendências');
        await expect(form.dialog, 'coleta ou entrega informada como pendente').toContainText(/dados de coleta ou entrega/i);
        markStep('verificar se Cliente saiu da lista de pendências');
        await expect(form.dialog, 'cliente removido da lista de pendências').not.toContainText(/\bcliente\b/i);
        markStep('fechar o modal e confirmar o botão habilitado');
        await form.closeWarning();
        await expect(form.launch).toBeEnabled();
      },
    ];

    const failures = [];
    for (const [index, scenario] of scenarios.entries()) {
      const id = scenarioIds[index];
      step = undefined;
      try {
        const writesBefore = deniedWrites;
        await scenario();
        markStep('verificar a ausência de tentativa de escrita de negócio');
        expect(deniedWrites, 'tentativa de escrita de negócio bloqueada').toBe(writesBefore);
        report.scenarios.push({ id, status: 'passed' });
      } catch (error) {
        report.scenarios.push({ id, status: 'failed' });
        let detail = error.message.includes('intercepts pointer events') ? ' (clique interceptado por outro elemento)'
          : error.message.includes('element is not enabled') ? ' (botão desabilitado)'
          : error.message.includes('strict mode violation') ? ' (mais de um elemento encontrado)' : '';
        if (step?.startsWith('clicar') && !detail) {
          const dateRestriction = page.locator('mat-dialog-container:visible').filter({ hasText: /data bloqueada por/i });
          const visibleButton = page.locator('button.custom-btn-pedido:visible');
          if (await dateRestriction.first().isVisible()) detail = ' (o Essence exibiu um bloqueio de data de coleta ou entrega)';
          else if (await deliveryHoursNotice.first().isVisible()) detail = ' (o Essence abriu o aviso de entrega fora do horário de funcionamento)';
          else if (new URL(page.url()).hash.startsWith('#/login')) detail = ' (a aplicação voltou à tela de login)';
          else if (await visibleButton.count() && !(await visibleButton.first().isEnabled())) detail = ' (botão desabilitado)';
          else if (await page.locator('mat-dialog-container:visible').count()) detail = ' (outro modal do Essence está aberto)';
          else if (!(await form.launch.count())) detail = ' (botão ausente após a interação anterior)';
        }
        failures.push(step ? `${id}: ${step}${detail}` : id);
        if (await form.dialog.isVisible()) await form.closeWarning().catch(() => {});
      }
    }
    report.state = report.scenarios.every(scenario => scenario.status === 'passed') ? 'passed' : 'failed';
    report.message = report.state === 'passed'
      ? 'Os três cenários passaram no formulário real.'
      : 'Verificações que falharam no formulário real: ' + failures.join(', ') + '.';
  } catch {
    report.message = 'Falha ao abrir o formulário real ou confirmar a loja de teste.';
    report.scenarios = scenarioIds.map(id => ({ id, status: 'skipped' }));
  } finally {
    clearInterval(timer);
    await frame;
    try {
      await context?.close();
      if (recording && mediaDir) await recording.saveAs(path.join(mediaDir, 'recording.webm'));
    } finally {
      await browser.close();
    }
  }
  process.stdout.write('GOSTATE_RESULT=' + JSON.stringify(report) + '\n');
}

run().catch(() => { process.exitCode = 1; });
