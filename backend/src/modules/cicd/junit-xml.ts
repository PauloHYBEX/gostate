function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildJUnitXml(
  batch: {
    id: string;
    label: string;
    created_at?: string;
  },
  executions: Array<{
    id: string;
    tc_title?: string | null;
    status: string;
    duration_ms?: number | null;
    logs?: string | null;
  }>,
): string {
  const total = executions.length;
  const failures = executions.filter((e) => e.status === 'failed').length;
  const errors = executions.filter((e) => e.status === 'error').length;
  const skipped = executions.filter((e) => e.status === 'cancelled' || e.status === 'queued').length;
  const totalTimeSec = (
    executions.reduce((acc, e) => acc + (typeof e.duration_ms === 'number' ? e.duration_ms : 0), 0) / 1000
  ).toFixed(3);

  const casesXml = executions
    .map((exec) => {
      const name = exec.tc_title || `Execution ${exec.id.slice(0, 8)}`;
      const timeSec = ((typeof exec.duration_ms === 'number' ? exec.duration_ms : 0) / 1000).toFixed(3);
      const attrs = `classname="${escapeXml(batch.label)}" name="${escapeXml(name)}" time="${timeSec}"`;

      if (exec.status === 'failed') {
        const msg = (exec.logs || 'Teste falhou').slice(0, 1000);
        return `    <testcase ${attrs}>\n      <failure message="Test failed">${escapeXml(msg)}</failure>\n    </testcase>`;
      }
      if (exec.status === 'error') {
        const msg = (exec.logs || 'Erro de execução').slice(0, 1000);
        return `    <testcase ${attrs}>\n      <error message="Execution error">${escapeXml(msg)}</error>\n    </testcase>`;
      }
      if (exec.status === 'cancelled' || exec.status === 'queued') {
        return `    <testcase ${attrs}>\n      <skipped />\n    </testcase>`;
      }
      return `    <testcase ${attrs} />`;
    })
    .join('\n');

  const timestamp = escapeXml(batch.created_at || new Date().toISOString());
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="goState" tests="${total}" failures="${failures}" errors="${errors}" skipped="${skipped}" time="${totalTimeSec}">`,
    `  <testsuite name="${escapeXml(batch.label)}" id="${escapeXml(batch.id)}" tests="${total}" failures="${failures}" errors="${errors}" skipped="${skipped}" time="${totalTimeSec}" timestamp="${timestamp}">`,
    casesXml,
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n');
}
