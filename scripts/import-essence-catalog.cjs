const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { getDb } = require('/app/dist/db/schema');

const source = '/qa-source';
const destination = '/app/data/essence-catalog';
const projectId = 'bceeb440-0aae-4729-a86d-ced5cc1a7ae5';
const specsPattern = /\.spec\.(?:mjs|cjs|js|ts)$/i;
const collectionRoots = ['suites', 'resultados', 'evidencias', 'core', 'helpers', 'pages', 'runner', 'design-de-teste', 'docs', 'integrations'];
const extensions = /\.(?:[cm]?js|ts|json|md|html|txt|png|jpe?g|webp|webm|mp4|pdf|xml|yml|yaml|xlsx|csv|feature)$/i;

function list(dir) {
  const folder = path.join(source, dir);
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => {
      const name = path.posix.join(dir, entry.name);
      if (entry.name.startsWith('.') || ['node_modules', 'storage-state', 'auth-state'].includes(entry.name)) return [];
      if (entry.isDirectory()) return list(name);
      return entry.isFile() && extensions.test(entry.name) && !/(?:^|[_.-])(secret|credentials|storageState|cookies|\.env)(?:[_.-]|$)/i.test(entry.name)
        ? [name] : [];
    });
}

const files = collectionRoots.flatMap(list);
const specs = files.filter(file => file.startsWith('suites/') && specsPattern.test(file));
if (!specs.length) throw new Error('Nenhum spec encontrado no diretório de QA.');

const reports = files.filter(file => file.startsWith('resultados/') && file.endsWith('.result.json')).map(file => {
  try {
    const { id, title, sprint, status, startedAt, finishedAt, durationMs, steps, frontBranch, backBranch } =
      JSON.parse(fs.readFileSync(path.join(source, file), 'utf8').replace(/^\uFEFF/, ''));
    return {
      file, id, title, sprint, status, startedAt, finishedAt, durationMs, frontBranch, backBranch,
      steps: Array.isArray(steps) ? steps.map(step => ({ name: step.name, status: step.status })) : [],
    };
  } catch (error) {
    throw new Error(`Resultado inválido: ${file}`, { cause: error });
  }
});
const db = getDb();
const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1").get();
if (!admin || db.prepare('SELECT COUNT(*) AS total FROM projects').get().total !== 0) {
  throw new Error('O importador exige uma base nova com um administrador configurado.');
}

const catalog = specs.map(file => {
  const [, sprint] = file.split('/');
  const key = path.posix.basename(file).replace(specsPattern, '');
  const runs = reports.filter(report => report.sprint === sprint &&
    (report.id === key || path.posix.basename(report.file) === key + '.result.json'));
  const evidence = files.filter(name => name.startsWith(`evidencias/${sprint}/${key}/`));
  const title = runs.find(report => report.title)?.title ?? key.replace(/^\d+_/, '').replaceAll('_', ' ');
  return { id: randomUUID(), sprint, title, source: file, runs, evidence };
});
for (const file of files) {
  const output = path.join(destination, file);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.copyFileSync(path.join(source, file), output);
}
fs.writeFileSync(path.join(destination, 'catalog.json'), JSON.stringify({ projectId, catalog, reports, files }));

const profile = {
  recipe: 'essence-windows-kiri-v1',
  frontend: { ref: 'refs/remotes/origin/Dez26/fix-lancamento-ticket-go-2127', commit: '5a61b4421eaa8b4c0fdf2969ba911b8481ef8db4' },
  backend: { ref: 'refs/remotes/origin/master', commit: 'ed7133a9051706fea61e16052080c3dc94734c04' },
  seedAlias: null,
};

db.transaction(() => {
  db.prepare('INSERT INTO projects (id, name, description, created_by) VALUES (?, ?, ?, ?)')
    .run(projectId, 'Essence QA', 'Catálogo de automação, histórico e componentes do Essence.', admin.id);
  db.prepare('INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, ?)')
    .run(randomUUID(), projectId, admin.id, 'admin');
  db.prepare('INSERT INTO ephemeral_environment_profiles (project_id, profile_json, updated_at) VALUES (?, ?, ?)')
    .run(projectId, JSON.stringify(profile), new Date().toISOString());
  const groups = new Map();
  const insertSuite = db.prepare('INSERT INTO suites (id, project_id, name, description) VALUES (?, ?, ?, ?)');
  const insertCase = db.prepare("INSERT INTO test_cases (id, suite_id, title, description, tags, status, type, created_by) VALUES (?, ?, ?, ?, ?, 'draft', 'web', ?)");
  for (const entry of catalog) {
    if (!groups.has(entry.sprint)) {
      const id = randomUUID();
      insertSuite.run(id, projectId, entry.sprint.replaceAll('_', ' '), 'Agrupamento original da automação Essence.');
      groups.set(entry.sprint, id);
    }
    insertCase.run(entry.id, groups.get(entry.sprint), entry.title,
      `Spec original: ${entry.source}\nConsulte o código, resultados e evidências no acervo do projeto. Converta o caso antes de executá-lo no editor guiado.`,
      JSON.stringify(['essence', entry.sprint]), admin.id);
  }
})();
console.log(JSON.stringify({
  projectId, specs: catalog.length, groups: new Set(catalog.map(entry => entry.sprint)).size,
  reports: reports.length, evidences: files.filter(file => file.startsWith('evidencias/')).length,
  unmatchedReports: reports.filter(report => !catalog.some(entry => entry.runs.includes(report))).length, files: files.length,
}));
