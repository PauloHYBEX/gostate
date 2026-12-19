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

test('Architecture boundaries: zero import cycles in backend/src', () => {
  const tsFiles = walkFiles(SRC_ROOT, (name) => name.endsWith('.ts'));
  const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const graph = new Map();

  function resolveImport(fromFile, spec) {
    if (!spec.startsWith('.')) return null;
    const base = path.resolve(path.dirname(fromFile), spec);
    const candidates = [base + '.ts', path.join(base, 'index.ts'), base];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        return path.relative(SRC_ROOT, c).replace(/\\/g, '/');
      }
    }
    return null;
  }

  for (const filePath of tsFiles) {
    const rel = path.relative(SRC_ROOT, filePath).replace(/\\/g, '/');
    const content = fs.readFileSync(filePath, 'utf8');
    const deps = new Set();
    let match;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(content)) !== null) {
      const spec = match[1] || match[2] || match[3];
      if (!spec || !spec.startsWith('.')) continue;
      const resolved = resolveImport(filePath, spec);
      if (resolved) deps.add(resolved);
    }
    graph.set(rel, [...deps]);
  }

  const visited = new Set();
  const onStack = new Set();
  const stack = [];
  const cycles = [];
  const cycleKeys = new Set();

  function dfs(node) {
    visited.add(node);
    onStack.add(node);
    stack.push(node);
    for (const next of graph.get(node) || []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (onStack.has(next)) {
        const idx = stack.indexOf(next);
        const cyc = stack.slice(idx);
        const key = [...cyc].sort().join('|');
        if (!cycleKeys.has(key)) {
          cycleKeys.add(key);
          cycles.push([...cyc, next].join(' -> '));
        }
      }
    }
    stack.pop();
    onStack.delete(node);
  }

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node);
  }

  assert.deepEqual(cycles, [], `Found forbidden import cycles in backend/src:\n${cycles.join('\n')}`);
});

test('Architecture boundaries: zero repository -> service and shared -> service inversions in backend/src', () => {
  const tsFiles = walkFiles(SRC_ROOT, (name) => name.endsWith('.ts'));
  const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const violations = [];

  for (const filePath of tsFiles) {
    const rel = path.relative(SRC_ROOT, filePath).replace(/\\/g, '/');
    const isRepo = rel.endsWith('.repository.ts');
    const isShared = rel.startsWith('shared/');
    if (!isRepo && !isShared) continue;

    const content = fs.readFileSync(filePath, 'utf8');
    let match;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(content)) !== null) {
      const spec = match[1] || match[2];
      if (!spec || !spec.startsWith('.')) continue;
      if (spec.endsWith('.service')) {
        violations.push(`${rel} imports ${spec}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found forbidden layer inversions (repository/shared -> service):\n${violations.join('\n')}`,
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
