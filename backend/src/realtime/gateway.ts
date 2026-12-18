import { Server as HttpServer } from 'http';
import { Server as SocketServer, Socket } from 'socket.io';
import { executionProject, canAccessProject } from '../shared/middleware/project-scope';
import { getDb } from '../db/schema';
import { validateScriptContent } from '../modules/scripts/script-security';
import { resolveCorsOrigin } from '../platform/env-config';
import { AuthenticatedSocket, registerSocketAuthMiddleware } from './socket-auth';
import { registerAgentSocketHandlers } from './agent-socket.handler';

let io: SocketServer;

const EXEC_PROJECT_TTL_MS = 60_000;
const EXEC_PROJECT_CACHE_MAX = 5000;
const execProjectCache = new Map<string, { projectId: string | undefined; expiresAt: number }>();

function getCachedExecutionProject(execId: string): string | undefined {
  const now = Date.now();
  const cached = execProjectCache.get(execId);
  if (cached && cached.expiresAt > now) {
    return cached.projectId;
  }
  const projectId = executionProject(execId);
  if (execProjectCache.size >= EXEC_PROJECT_CACHE_MAX) {
    execProjectCache.clear();
  }
  execProjectCache.set(execId, { projectId, expiresAt: now + EXEC_PROJECT_TTL_MS });
  return projectId;
}

function registerUserSocketHandlers(socket: AuthenticatedSocket): void {
  const user = socket.user!;
  socket.join(`user:${user.id}`);

  if (user.role === 'admin') {
    socket.join('role:admin');
  } else {
    const memberships = getDb()
      .prepare('SELECT project_id FROM project_members WHERE user_id = ?')
      .all(user.id) as Array<{ project_id: string }>;
    for (const m of memberships) {
      socket.join(`project:${m.project_id}`);
    }
  }

  const allowed = (id: string, write = false): boolean => {
    const current = getDb()
      .prepare('SELECT id, role FROM users WHERE id = ? AND active = 1')
      .get(user.id) as { id: string; role: string } | undefined;
    return !!current && canAccessProject(current, getCachedExecutionProject(id), write);
  };

  console.log(`[Socket] Cliente conectado: ${user.email}`);

  const MAX_WATCHED_EXECS = 4;
  const watchedExecs: string[] = [];

  socket.on('exec:watch', (payload: string | { execId?: string; includeScript?: boolean }) => {
    const execId = typeof payload === 'string' ? payload : payload?.execId;
    const includeScript = typeof payload === 'string' ? true : payload?.includeScript !== false;
    if (typeof execId !== 'string' || !execId || !allowed(execId)) return;

    if (!watchedExecs.includes(execId)) {
      while (watchedExecs.length >= MAX_WATCHED_EXECS) {
        const evicted = watchedExecs.shift();
        if (evicted) socket.leave(`exec:${evicted}`);
      }
      watchedExecs.push(execId);
    }
    socket.join(`exec:${execId}`);

    if (!includeScript) return;
    const db = getDb();
    const execution = db
      .prepare('SELECT script_id, test_case_id FROM executions WHERE id = ?')
      .get(execId) as { script_id: string | null; test_case_id: string | null } | undefined;

    if (execution?.script_id) {
      const script = db
        .prepare('SELECT content, filename FROM scripts WHERE id = ?')
        .get(execution.script_id) as { content?: string; filename?: string } | undefined;
      if (script) {
        socket.emit('exec:script', { execId, content: script.content || '', filename: script.filename || '', type: 'script' });
      }
    } else if (execution?.test_case_id) {
      const tc = db
        .prepare('SELECT steps, title FROM test_cases WHERE id = ?')
        .get(execution.test_case_id) as { steps?: string; title?: string } | undefined;
      if (tc) {
        socket.emit('exec:script', { execId, content: tc.steps || '[]', filename: tc.title || '', type: 'test_case' });
      }
    }
  });

  socket.on('exec:unwatch', (payload: string | { execId?: string }) => {
    const execId = typeof payload === 'string' ? payload : payload?.execId;
    if (typeof execId !== 'string' || !execId) return;
    const idx = watchedExecs.indexOf(execId);
    if (idx >= 0) watchedExecs.splice(idx, 1);
    socket.leave(`exec:${execId}`);
  });

  socket.on('exec:code_patch', (data: { execId: string; content: string }) => {
    if (!data || typeof data.execId !== 'string' || typeof data.content !== 'string') return;
    if (!allowed(data.execId, true)) return;
    const check = validateScriptContent(data.content);
    if (!check.valid) {
      socket.emit('exec:error', { execId: data.execId, error: `Patch bloqueado: ${check.message}` });
      return;
    }
    const execution = getDb()
      .prepare('SELECT agent_id FROM executions WHERE id = ?')
      .get(data.execId) as { agent_id: string | null } | undefined;
    if (execution?.agent_id) {
      io.to(`agent:${execution.agent_id}`).emit('exec:code_patch', data);
    }
  });

  socket.on('exec:pause', (data: { execId: string }) => {
    if (!data || typeof data.execId !== 'string' || !allowed(data.execId, true)) return;
    const db = getDb();
    const execution = db
      .prepare('SELECT agent_id FROM executions WHERE id = ?')
      .get(data.execId) as { agent_id: string | null } | undefined;
    if (execution?.agent_id) {
      io.to(`agent:${execution.agent_id}`).emit('exec:pause', { execId: data.execId });
      db.prepare("UPDATE executions SET status = 'paused' WHERE id = ?").run(data.execId);
      io.emit('exec:update', { id: data.execId, status: 'paused' });
    }
  });

  socket.on('exec:resume', (data: { execId: string }) => {
    if (!data || typeof data.execId !== 'string' || !allowed(data.execId, true)) return;
    const db = getDb();
    const execution = db
      .prepare('SELECT agent_id FROM executions WHERE id = ?')
      .get(data.execId) as { agent_id: string | null } | undefined;
    if (execution?.agent_id) {
      io.to(`agent:${execution.agent_id}`).emit('exec:resume', { execId: data.execId });
      db.prepare("UPDATE executions SET status = 'running' WHERE id = ?").run(data.execId);
      io.emit('exec:update', { id: data.execId, status: 'running' });
    }
  });

  socket.on('disconnect', () => {
    watchedExecs.length = 0;
    console.log(`[Socket] Cliente desconectado: ${user.email}`);
  });
}

export function initSocket(server: HttpServer): SocketServer {
  const socketCorsOrigin = resolveCorsOrigin(process.env.CORS_ORIGIN);
  io = new SocketServer(server, {
    cors: { origin: socketCorsOrigin, methods: ['GET', 'POST'], credentials: socketCorsOrigin !== '*' },
    transports: ['polling', 'websocket'],
  });

  const broadcast = io.emit.bind(io);
  (io as unknown as { emit: (event: string, ...args: unknown[]) => boolean }).emit = (
    event: string,
    ...args: unknown[]
  ) => {
    if (event.startsWith('agent:')) {
      return io.to('role:admin').emit(event, ...args);
    }

    if (event.startsWith('exec:') || event.startsWith('plan:') || event.startsWith('batch:')) {
      const data = (args[0] || {}) as { execId?: string; id?: string; project_id?: string; planId?: string };
      if (event === 'exec:log' && data.execId) {
        return io.to(['role:admin', `exec:${data.execId}`]).emit(event, ...args);
      }
      const id = data.execId || data.id;
      let projectId = data.project_id || (id && !event.startsWith('batch:') ? getCachedExecutionProject(id) : undefined);
      if (data.planId) {
        projectId = (
          getDb().prepare('SELECT project_id FROM test_plans WHERE id = ?').get(data.planId) as
            | { project_id?: string }
            | undefined
        )?.project_id;
      }
      const target = io.to(['role:admin', ...(projectId ? [`project:${projectId}`] : [])]);
      return target.emit(event, ...args);
    }

    return broadcast(event, ...args);
  };

  registerSocketAuthMiddleware(io);

  io.on('connection', (rawSocket: Socket) => {
    const socket = rawSocket as AuthenticatedSocket;
    if (socket.isAgent) {
      registerAgentSocketHandlers(io, socket, getDb());
    } else {
      registerUserSocketHandlers(socket);
    }
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.IO não inicializado');
  return io;
}
