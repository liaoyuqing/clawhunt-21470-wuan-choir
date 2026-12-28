import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { Express } from 'express';
import { ensureSchema, openDatabase, type Db } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seedDatabase } from '../seed/seed.js';
import { DEMO_PASSWORD } from '../seed/data.js';

export interface TestContext {
  db: Db;
  app: Express;
  agent: ReturnType<typeof request.agent>;
  cleanup: () => void;
}

export async function createTestContext(username = 'zhihui'): Promise<TestContext> {
  const dir = mkdtempSync(path.join(tmpdir(), 'wuan-choir-test-'));
  const db = openDatabase(path.join(dir, 'test.db'));
  ensureSchema(db);
  seedDatabase(db);
  const app = createApp(db);
  const agent = request.agent(app);
  if (username) {
    const pass = DEMO_PASSWORD;
    await agent.post('/api/auth/login').send({ username, password: pass }).expect(200);
  }
  return {
    db,
    app,
    agent,
    cleanup() {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
