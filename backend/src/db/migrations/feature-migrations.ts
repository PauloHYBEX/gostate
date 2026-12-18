import Database from 'better-sqlite3';

export function addColumnIfMissing(
  db: Database.Database,
  table: string,
  column: string,
  definition: string,
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function applyFeatureMigrations(db: Database.Database, applied: number[]): void {
  addColumnIfMissing(db, 'executions', 'timeout', 'INTEGER NOT NULL DEFAULT 60000');
  addColumnIfMissing(db, 'executions', 'script_content', 'TEXT');
  addColumnIfMissing(db, 'schedules', 'environment_id', 'TEXT');

  if (!applied.includes(23)) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ephemeral_environment_profiles (
          project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
          profile_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      db.prepare('INSERT INTO migrations (version) VALUES (23)').run();
    })();
  }

  if (!applied.includes(24)) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS ephemeral_runs (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          profile_json TEXT NOT NULL,
          state TEXT NOT NULL CHECK (state IN ('queued','preparing','blocked','passed','failed')),
          result_json TEXT,
          created_at TEXT NOT NULL,
          claimed_at TEXT,
          finished_at TEXT
        );
        CREATE INDEX IF NOT EXISTS ephemeral_runs_project ON ephemeral_runs(project_id, created_at);
      `);
      db.prepare('INSERT INTO migrations (version) VALUES (24)').run();
    })();
  }

  if (!applied.includes(25)) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS execution_batches (
          id TEXT PRIMARY KEY,
          project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
          test_plan_id TEXT REFERENCES test_plans(id) ON DELETE SET NULL,
          suite_id TEXT REFERENCES suites(id) ON DELETE SET NULL,
          label TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','cancelled')),
          trigger_source TEXT NOT NULL DEFAULT 'manual' CHECK(trigger_source IN ('manual','plan','suite','schedule','cicd','qa_replay')),
          max_parallel INTEGER NOT NULL DEFAULT 3,
          environment_id TEXT REFERENCES environments(id) ON DELETE SET NULL,
          browsers TEXT NOT NULL DEFAULT '["chromium"]',
          ci_provider TEXT,
          ci_branch TEXT,
          ci_commit TEXT,
          ci_pipeline_url TEXT,
          total_items INTEGER NOT NULL DEFAULT 0,
          passed_items INTEGER NOT NULL DEFAULT 0,
          failed_items INTEGER NOT NULL DEFAULT 0,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          started_at TEXT,
          finished_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS idx_execution_batches_project_id ON execution_batches(project_id);
        CREATE INDEX IF NOT EXISTS idx_execution_batches_status ON execution_batches(status);
        CREATE INDEX IF NOT EXISTS idx_execution_batches_created_at ON execution_batches(created_at);

        CREATE TABLE IF NOT EXISTS qa_hub_specs (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          spec_key TEXT NOT NULL UNIQUE,
          sprint TEXT NOT NULL,
          title TEXT NOT NULL,
          source_path TEXT NOT NULL,
          test_case_id TEXT REFERENCES test_cases(id) ON DELETE SET NULL,
          source_code TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_qa_hub_specs_sprint ON qa_hub_specs(sprint);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_specs_tc_id ON qa_hub_specs(test_case_id);

        CREATE TABLE IF NOT EXISTS qa_hub_runs (
          id TEXT PRIMARY KEY,
          spec_id TEXT REFERENCES qa_hub_specs(id) ON DELETE CASCADE,
          run_key TEXT NOT NULL UNIQUE,
          sprint TEXT NOT NULL,
          title TEXT NOT NULL,
          execution_id TEXT REFERENCES executions(id) ON DELETE SET NULL,
          status TEXT NOT NULL,
          quality_review_status TEXT,
          front_branch TEXT,
          back_branch TEXT,
          front_commit TEXT,
          back_commit TEXT,
          started_at TEXT,
          finished_at TEXT,
          duration_ms INTEGER,
          steps_json TEXT NOT NULL DEFAULT '[]',
          api_metrics_json TEXT NOT NULL DEFAULT '[]',
          diagnostics_json TEXT NOT NULL DEFAULT '{}',
          extra_json TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_qa_hub_runs_spec_id ON qa_hub_runs(spec_id);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_runs_sprint ON qa_hub_runs(sprint);

        CREATE TABLE IF NOT EXISTS qa_hub_evidences (
          id TEXT PRIMARY KEY,
          spec_id TEXT REFERENCES qa_hub_specs(id) ON DELETE CASCADE,
          run_id TEXT REFERENCES qa_hub_runs(id) ON DELETE CASCADE,
          sprint TEXT NOT NULL,
          folder TEXT NOT NULL,
          label TEXT NOT NULL,
          file_name TEXT NOT NULL,
          relative_path TEXT NOT NULL UNIQUE,
          ext TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          is_bug INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_qa_hub_evidences_sprint ON qa_hub_evidences(sprint);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_evidences_spec_id ON qa_hub_evidences(spec_id);

        CREATE TABLE IF NOT EXISTS qa_hub_docs (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL CHECK(category IN ('design','doc')),
          sprint TEXT,
          relative_path TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_qa_hub_docs_category ON qa_hub_docs(category);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_docs_sprint ON qa_hub_docs(sprint);
      `);

      addColumnIfMissing(db, 'executions', 'batch_id', 'TEXT');
      addColumnIfMissing(db, 'executions', 'trigger_source', "TEXT NOT NULL DEFAULT 'manual'");
      addColumnIfMissing(db, 'executions', 'api_metrics', "TEXT NOT NULL DEFAULT '[]'");
      addColumnIfMissing(db, 'executions', 'quality_review_status', 'TEXT');
      addColumnIfMissing(db, 'executions', 'quality_review_note', 'TEXT');
      addColumnIfMissing(db, 'executions', 'source_meta', 'TEXT');
      db.exec('CREATE INDEX IF NOT EXISTS idx_executions_batch_id ON executions(batch_id);');

      addColumnIfMissing(db, 'agents', 'max_concurrent', 'INTEGER NOT NULL DEFAULT 3');
      addColumnIfMissing(db, 'agents', 'host_type', "TEXT NOT NULL DEFAULT 'docker'");
      addColumnIfMissing(db, 'agents', 'active_slots', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'agents', 'system_metrics', "TEXT NOT NULL DEFAULT '{}'");
      addColumnIfMissing(db, 'agents', 'draining', 'INTEGER NOT NULL DEFAULT 0');

      addColumnIfMissing(db, 'user_api_tokens', 'scopes', `TEXT NOT NULL DEFAULT '["ci:trigger","read:reports"]'`);
      addColumnIfMissing(db, 'test_cases', 'source_key', 'TEXT');

      db.prepare('INSERT INTO migrations (version) VALUES (25)').run();
      console.log('[DB] Migration v25 applied');
    })();
  }

  if (!applied.includes(26)) {
    db.transaction(() => {
      addColumnIfMissing(db, 'test_cases', 'automation_base', "TEXT NOT NULL DEFAULT '{}'");
      addColumnIfMissing(db, 'executions', 'automation_base_override', 'TEXT');
      addColumnIfMissing(db, 'executions', 'execution_mode', "TEXT NOT NULL DEFAULT 'standard'");
      addColumnIfMissing(db, 'executions', 'ephemeral_container_id', 'TEXT');

      db.exec(`
        CREATE TABLE IF NOT EXISTS ephemeral_templates (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          description TEXT,
          engine TEXT NOT NULL DEFAULT 'docker',
          base_image TEXT NOT NULL DEFAULT 'gostate-agent:local',
          git_ref TEXT,
          npm_packages_json TEXT NOT NULL DEFAULT '[]',
          env_json TEXT NOT NULL DEFAULT '{}',
          memory_mb INTEGER NOT NULL DEFAULT 1024,
          nano_cpus INTEGER NOT NULL DEFAULT 1000000000,
          ttl_seconds INTEGER NOT NULL DEFAULT 300,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS ephemeral_containers (
          id TEXT PRIMARY KEY,
          container_docker_id TEXT,
          name TEXT NOT NULL,
          template_id TEXT REFERENCES ephemeral_templates(id) ON DELETE SET NULL,
          execution_id TEXT REFERENCES executions(id) ON DELETE SET NULL,
          image_tag TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'creating',
          host_info_json TEXT NOT NULL DEFAULT '{}',
          started_at TEXT,
          ttl_expires_at TEXT,
          destroyed_at TEXT,
          destroy_reason TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_ephemeral_containers_exec_id ON ephemeral_containers(execution_id);
        CREATE INDEX IF NOT EXISTS idx_ephemeral_containers_status ON ephemeral_containers(status);

        CREATE INDEX IF NOT EXISTS idx_executions_status_created_desc ON executions(status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_executions_tc_created_desc ON executions(test_case_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_evidences_sprint_bug ON qa_hub_evidences(sprint, is_bug);
      `);

      db.prepare(`
        INSERT OR IGNORE INTO ephemeral_templates (
          id, name, description, engine, base_image, npm_packages_json, env_json, memory_mb, nano_cpus, ttl_seconds
        ) VALUES (
          'tpl-playwright-default',
          'Playwright Padrão (1GB / 5min TTL)',
          'Container efêmero isolado com Chromium e Playwright pré-instalados, autodestruição após execução.',
          'docker',
          'gostate-agent:local',
          '[]',
          '{}',
          1024,
          1000000000,
          300
        )
      `).run();

      db.prepare('INSERT INTO migrations (version) VALUES (26)').run();
      console.log('[DB] Migration v26 applied');
    })();
  }

  if (!applied.includes(27)) {
    db.transaction(() => {
      addColumnIfMissing(db, 'users', 'token_version', 'INTEGER NOT NULL DEFAULT 1');

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_executions_agent_status ON executions(agent_id, status);
        CREATE INDEX IF NOT EXISTS idx_executions_batch_status ON executions(batch_id, status);
        CREATE INDEX IF NOT EXISTS idx_ephemeral_containers_status_ttl ON ephemeral_containers(status, ttl_expires_at);
        CREATE INDEX IF NOT EXISTS idx_ephemeral_runs_state_created ON ephemeral_runs(state, created_at);
        CREATE INDEX IF NOT EXISTS idx_qa_hub_runs_spec_updated ON qa_hub_runs(spec_id, updated_at);
      `);

      db.prepare('INSERT INTO migrations (version) VALUES (27)').run();
      console.log('[DB] Migration v27 applied');
    })();
  }
}
