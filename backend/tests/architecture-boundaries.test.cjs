const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC_ROOT = path.resolve(__dirname, '..', 'src');
const DIST_ROOT = path.resolve(__dirname, '..', 'dist');

function walkFiles(dir, extFilter) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extFilter));
    } else if (entry.isFile() && extFilter(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('Architecture boundaries: zero cross-imports to *.routes outside app.ts and execution-artifacts child router', () => {
  const tsFiles = walkFiles(SRC_ROOT, (name) => name.endsWith('.ts'));
  const violations = [];
  const routeImportRegex = /(?:from|require\s*\()\s*['"]([^'"]+\.routes)['"]/g;

  for (const filePath of tsFiles) {
    const rel = path.relative(SRC_ROOT, filePath).replace(/\\/g, '/');
    if (rel === 'app.ts') continue;

    const content = fs.readFileSync(filePath, 'utf8');
    let match;
    while ((match = routeImportRegex.exec(content)) !== null) {
      const target = match[1];
      if (rel === 'modules/executions/executions.routes.ts' && target === './execution-artifacts.routes') {
        continue;
      }
      violations.push(`${rel} imports ${target}`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found forbidden *.routes imports outside app.ts:\n${violations.join('\n')}`,
  );
});

test('Build hygiene: zero .map files in backend/dist', () => {
  const mapFiles = walkFiles(DIST_ROOT, (name) => name.endsWith('.map'));
  assert.deepEqual(
    mapFiles.map((f) => path.relative(DIST_ROOT, f).replace(/\\/g, '/')),
    [],
    'backend/dist must not contain sourcemap or declaration map files',
  );
});
