const { test, expect } = require('@playwright/test');

// The registration script embeds the synthetic form into the standalone script.
// All four scenarios correspond to the QA design for ticket 2127.
class LaunchForm {
  constructor(page) {
    this.page = page;
    this.launch = page.getByRole('button', { name: 'Lançar Pedido', exact: true });
    this.dialog = page.getByRole('dialog', { name: 'Atenção' });
    this.pending = this.dialog.getByRole('listitem');
    this.warnings = page.locator('small.text-danger');
  }

  marker(label) {
    return this.page.locator('label').filter({ hasText: label }).locator('span.text-danger');
  }

  async open() {
    await this.page.setContent(gostate2127Fixture);
  }

  async closeWarning() {
    await this.dialog.getByRole('button', { name: 'Fechar', exact: true }).click();
  }

  async selectCustomer() {
    await this.page.getByRole('combobox', { name: 'Cliente', exact: true }).selectOption({ label: 'Cliente QA fictício' }, { timeout: 7000 });
  }

  async resolvePending() {
    await this.page.getByRole('combobox', { name: 'Tipo de entrada', exact: true }).selectOption({ label: 'Entrega' }, { timeout: 7000 });
    await this.page.getByRole('combobox', { name: 'Coleta ou entrega', exact: true }).selectOption({ label: 'Entrega programada' }, { timeout: 7000 });
  }
}

const initialPending = ['Cliente', 'Tipo de entrada', 'Dados de coleta ou entrega'];
const partialPending = ['Tipo de entrada', 'Dados de coleta ou entrega'];
const warningColor = 'rgb(178, 34, 34)';

const qa = test.extend({
  form: async ({ page, context }, use) => {
    const errors = [];
    const requests = [];
    page.on('pageerror', () => errors.push('Erro JavaScript no formulário'));
    await context.route('**/*', route => {
      requests.push(route.request().method());
      return route.abort();
    });
    const form = new LaunchForm(page);
    await form.open();
    await use(form);
    expect(errors, 'A simulação não deve emitir erros JavaScript').toEqual([]);
    expect(requests, 'A simulação não deve enviar requisições').toEqual([]);
  },
});

qa('2127-CT01 — Indicação dos campos obrigatórios e OS condicional', async ({ page, form }) => {
  await test.step('2127-CT01 · Conferir asteriscos e regra condicional da OS', async () => {
    for (const label of ['Cliente', 'Tipo de entrada', 'Coleta ou entrega']) {
      const mark = form.marker(label);
      await expect(mark).toBeVisible();
      await expect(mark).toHaveText('*');
      await expect(mark).toHaveCSS('color', warningColor);
    }
    const osMark = page.locator('label[for="os"] span.text-danger');
    await expect(osMark).toBeHidden();
    await page.getByRole('checkbox', { name: 'Exigir OS neste pedido' }).check();
    await expect(osMark).toBeVisible();
    await expect(osMark).toHaveText('*');
    await expect(osMark).toHaveCSS('color', warningColor);
  });
});

qa('2127-CT02 — Formulário vazio exibe pendências e mantém botão habilitado', async ({ form, page }, testInfo) => {
  await test.step('2127-CT02 · Conferir o modal com os três campos pendentes', async () => {
    await form.launch.click();
    await expect(form.dialog).toBeVisible();
    await expect(form.pending).toHaveText(initialPending);
    await page.screenshot({ path: testInfo.outputPath('manual-screenshot-2127-ct02-modal.png') });
  });
  await test.step('2127-CT02 · Fechar o modal e conferir avisos e botão', async () => {
    await form.closeWarning();
    await expect(form.dialog).toBeHidden();
    const visibleWarnings = form.warnings.filter({ visible: true });
    await expect(visibleWarnings).toHaveCount(initialPending.length);
    for (const warning of await visibleWarnings.all()) await expect(warning).toHaveCSS('color', warningColor);
    await expect(form.launch).toBeEnabled();
  });
});

qa('2127-CT03 — Preenchimento parcial atualiza as pendências', async ({ form }) => {
  await test.step('2127-CT03 · Selecionar cliente e tentar novamente sem recarregar', async () => {
    await form.launch.click();
    await expect(form.pending).toHaveText(initialPending);
    await form.closeWarning();
    await form.selectCustomer();
    await form.launch.click();
    await expect(form.pending).toHaveText(partialPending);
    await form.closeWarning();
    await expect(form.launch).toBeEnabled();
  });
});

qa('2127-CT04 — Corrigir os campos remove os avisos sem recarregar', async ({ form }) => {
  await test.step('2127-CT04 · Corrigir campos e conferir o formulário habilitado', async () => {
    await form.selectCustomer();
    await form.launch.click();
    await expect(form.pending).toHaveText(partialPending);
    await form.closeWarning();
    await expect(form.warnings.filter({ visible: true })).toHaveCount(partialPending.length);
    await form.resolvePending();
    await expect(form.warnings.filter({ visible: true })).toHaveCount(0);
    await expect(form.launch).toBeEnabled();
  });
});
