import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';

export function seedMockProject(db: Database.Database): void {
  const existingProject = db.prepare("SELECT id FROM projects WHERE name = 'Demoblaze Store Real Flow' LIMIT 1").get();
  if (existingProject) return;

  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: string } | undefined;
  const createdBy = admin ? admin.id : 'system';
  const projectId = uuidv4();

  db.prepare(`INSERT INTO projects (id, name, description, created_by) VALUES (?, ?, ?, ?)`).run(
    projectId,
    'Demoblaze Store Real Flow',
    'Fluxo real funcional utilizando o e-commerce de testes Demoblaze (Playwright Ready)',
    createdBy,
  );

  if (admin) {
    db.prepare(`INSERT INTO project_members (id, project_id, user_id, role, created_at) VALUES (?, ?, ?, ?, datetime('now'))`).run(
      uuidv4(),
      projectId,
      admin.id,
      'admin',
    );
  }

  db.prepare(`INSERT INTO environments (id, project_id, name, variables, created_by) VALUES (?, ?, ?, ?, ?)`).run(
    uuidv4(),
    projectId,
    'Produção',
    JSON.stringify([{ key: 'BASE_URL', value: 'https://www.demoblaze.com', secret: false }]),
    createdBy,
  );

  const suiteNavId = uuidv4();
  const suiteCartId = uuidv4();

  db.prepare(`INSERT INTO suites (id, project_id, name, description) VALUES (?, ?, ?, ?)`).run(
    suiteNavId,
    projectId,
    '1. Navegação de Categorias',
    'Navegação por abas e visualização de produtos',
  );
  db.prepare(`INSERT INTO suites (id, project_id, name, description) VALUES (?, ?, ?, ?)`).run(
    suiteCartId,
    projectId,
    '2. Carrinho e Compras',
    'Fluxos de compra completos',
  );

  const tcs: string[] = [];
  const insertTc = (suiteId: string, title: string, priority: string, steps: Array<Record<string, unknown>>) => {
    const id = uuidv4();
    tcs.push(id);
    db.prepare(`INSERT INTO test_cases (id, suite_id, title, description, steps, priority, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      id,
      suiteId,
      title,
      '',
      JSON.stringify(steps),
      priority,
      createdBy,
    );
  };

  insertTc(suiteNavId, 'Visualizar categoria "Laptops"', 'high', [
    { type: 'goto', order: 1, params: { url: '{{BASE_URL}}' } },
    { type: 'click', order: 2, params: { selector: "a[onclick=\"byCat('notebook')\"]" } },
    { type: 'wait_ms', order: 3, params: { ms: '1000' } },
    { type: 'screenshot', order: 4, params: { filename: 'laptops.png' } },
  ]);

  insertTc(suiteNavId, 'Abrir detalhes de um produto', 'medium', [
    { type: 'goto', order: 1, params: { url: '{{BASE_URL}}' } },
    { type: 'wait_ms', order: 2, params: { ms: '1500' } },
    { type: 'click', order: 3, params: { selector: "a[href='prod.html?idp_=1']" } },
    { type: 'wait_ms', order: 4, params: { ms: '1500' } },
    { type: 'screenshot', order: 5, params: { filename: 'samsung_galaxy_s6.png' } },
  ]);

  insertTc(suiteCartId, 'Adicionar produto ao carrinho', 'high', [
    { type: 'goto', order: 1, params: { url: '{{BASE_URL}}/prod.html?idp_=1' } },
    { type: 'wait_ms', order: 2, params: { ms: '1000' } },
    { type: 'click', order: 3, params: { selector: 'a.btn-success' } },
    { type: 'wait_ms', order: 4, params: { ms: '1000' } },
    { type: 'goto', order: 5, params: { url: '{{BASE_URL}}/cart.html' } },
    { type: 'wait_ms', order: 6, params: { ms: '1000' } },
    { type: 'screenshot', order: 7, params: { filename: 'cart_with_item.png' } },
  ]);

  insertTc(suiteCartId, 'Finalizar compra (Checkout)', 'high', [
    { type: 'goto', order: 1, params: { url: '{{BASE_URL}}/cart.html' } },
    { type: 'wait_ms', order: 2, params: { ms: '1000' } },
    { type: 'click', order: 3, params: { selector: "button[data-target='#orderModal']" } },
    { type: 'wait_ms', order: 4, params: { ms: '500' } },
    { type: 'fill', order: 5, params: { selector: '#name', value: 'Cliente de Teste' } },
    { type: 'fill', order: 6, params: { selector: '#country', value: 'Brasil' } },
    { type: 'fill', order: 7, params: { selector: '#city', value: 'São Paulo' } },
    { type: 'fill', order: 8, params: { selector: '#card', value: '1111222233334444' } },
    { type: 'fill', order: 9, params: { selector: '#month', value: '12' } },
    { type: 'fill', order: 10, params: { selector: '#year', value: '2030' } },
    { type: 'click', order: 11, params: { selector: "button[onclick='purchaseOrder()']" } },
    { type: 'wait_ms', order: 12, params: { ms: '1000' } },
    { type: 'screenshot', order: 13, params: { filename: 'order_success.png' } },
  ]);

  db.prepare(`INSERT INTO test_plans (id, project_id, name, description, test_case_ids, max_parallel, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    uuidv4(),
    projectId,
    'Regressão Demoblaze Completa',
    'Plano que executa navegação e o fluxo de compra no Demoblaze com asserções reais',
    JSON.stringify(tcs),
    2,
    createdBy,
  );

  console.log('[DB] Mock Project (Demoblaze Real Flow) seeded successfully.');
}
