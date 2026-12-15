const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { getDb } = require('/app/dist/db/schema');

const root = '/app/data/essence-catalog';
const { projectId, catalog } = JSON.parse(readFileSync(path.join(root, 'catalog.json'), 'utf8'));
const db = getDb();
const find = db.prepare(`SELECT tc.* FROM test_cases tc JOIN suites s ON s.id = tc.suite_id
  WHERE tc.id = ? AND s.project_id = ?`);
const update = db.prepare("UPDATE test_cases SET steps = ?, updated_at = datetime('now') WHERE id = ?");
const version = db.prepare(`INSERT INTO tc_versions (id, tc_id, version, steps, comment, author)
  SELECT ?, ?, COALESCE(MAX(version), 0) + 1, ?, ?, ? FROM tc_versions WHERE tc_id = ?`);

function sourceCheckpoints(source) {
  return [...source.matchAll(/^\s*\/\/\s*(CT[-\s]?\d+\s*[—:-]\s*\S[^\r\n]*)$/gim)]
    .map(match => match[1].trim());
}

const output = db.transaction(() => {
  let updated = 0;
  let fromReports = 0;
  let fromSource = 0;
  for (const item of catalog) {
    const tc = find.get(item.id, projectId);
    if (!tc || tc.status !== 'draft' || JSON.parse(tc.steps).length !== 0) continue;
    const summaries = item.runs.filter(run => run.steps?.some(step => step.name));
    const report = summaries.sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''))[0];
    const checkpoints = report
      ? report.steps.filter(step => step.name)
      : sourceCheckpoints(readFileSync(path.join(root, item.source), 'utf8')).map(name => ({ name }));
    if (!checkpoints.length) throw new Error('Sem checkpoints verificáveis em ' + item.source);
    const steps = checkpoints.map((checkpoint, index) => ({
      id: randomUUID(), type: 'reference', label: String(checkpoint.name).slice(0, 350), order: index + 1,
      params: { source: item.source, report: report?.file ?? '', historicalStatus: checkpoint.status ?? '' },
    }));
    const payload = JSON.stringify(steps);
    version.run(randomUUID(), tc.id, payload, 'Fluxo reconstruído a partir da automação original', tc.created_by, tc.id);
    update.run(payload, tc.id);
    updated++;
    if (report) fromReports++;
    else fromSource++;
  }
  return { total: catalog.length, updated, fromReports, fromSource };
})();
console.log(JSON.stringify(output));
