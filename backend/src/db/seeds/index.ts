import Database from 'better-sqlite3';
import { seedDefaultAdmin, seedDefaultAgent } from './default-accounts';
import { seedMockProject } from './demo-project';

export function runSeeds(db: Database.Database): void {
  seedDefaultAdmin(db);
  seedDefaultAgent(db);
  if (process.env.SEED_DEMO === 'true') {
    seedMockProject(db);
  }
}

export { seedDefaultAdmin, seedDefaultAgent, seedMockProject };
