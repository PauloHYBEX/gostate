import { Router } from 'express';
import { getDb } from '../../db/schema';
import { AuthRequest, requireProjectAccess } from '../../shared/middleware/auth';
import { ephemeralProfileSchema, EphemeralProfile, profileBlockers } from './profile';

const router = Router({ mergeParams: true });

function findProject(id: string) {
  return Boolean(getDb().prepare('SELECT id FROM projects WHERE id = ?').get(id));
}

function readProfile(projectId: string) {
  const row = getDb().prepare('SELECT profile_json, updated_at FROM ephemeral_environment_profiles WHERE project_id = ?')
    .get(projectId) as { profile_json: string; updated_at: string } | undefined;
  const profile: EphemeralProfile | null = row ? ephemeralProfileSchema.parse(JSON.parse(row.profile_json)) : null;
  return { profile, state: profile ? 'configured' : 'unconfigured', blockers: profileBlockers(profile), updatedAt: row?.updated_at ?? null };
}

router.get('/', requireProjectAccess('viewer'), (req: AuthRequest, res) => {
  if (!findProject(req.params.projectId)) { res.status(404).json({ error: 'Projeto não encontrado' }); return; }
  res.json({ ...readProfile(req.params.projectId), canEdit: req.projectRole === 'editor' || req.projectRole === 'admin' });
});

router.put('/', requireProjectAccess('editor'), (req, res) => {
  const projectId = req.params.projectId;
  if (!findProject(projectId)) { res.status(404).json({ error: 'Projeto não encontrado' }); return; }
  const parsed = ephemeralProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: 'Confira as referências, os commits e o identificador da base.', details: parsed.error.flatten() });
    return;
  }
  getDb().prepare(`
    INSERT INTO ephemeral_environment_profiles (project_id, profile_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET profile_json = excluded.profile_json, updated_at = excluded.updated_at
  `).run(projectId, JSON.stringify(parsed.data), new Date().toISOString());
  res.json({ ...readProfile(projectId), canEdit: true });
});

export default router;
