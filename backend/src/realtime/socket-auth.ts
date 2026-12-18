import { Server as SocketServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getDb } from '../db/schema';
import { JWT_SECRET, parseCookie } from '../shared/middleware/auth';
import { verifyAgentTokenTimingSafe } from '../shared/agent-auth';

export interface SocketUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'tester' | 'viewer';
}

export interface AuthenticatedSocket extends Socket {
  isAgent?: boolean;
  agentId?: string;
  agentName?: string;
  isEphemeral?: boolean;
  targetExecId?: string | null;
  user?: SocketUser;
}

interface JwtPayload {
  id: string;
  tv?: number;
}

export function registerSocketAuthMiddleware(io: SocketServer): void {
  io.use((rawSocket: Socket, next) => {
    const socket = rawSocket as AuthenticatedSocket;
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace('Bearer ', '') ||
      parseCookie(socket.handshake.headers?.cookie, 'gostate_session');
    const agentToken = socket.handshake.auth?.agentToken;

    if (agentToken) {
      const db = getDb();
      const agent = verifyAgentTokenTimingSafe(String(agentToken), db);
      if (!agent) {
        next(new Error('Token de agente inválido'));
        return;
      }
      const isEphemeral = Boolean(socket.handshake.auth?.ephemeral) || agent.host_type === 'ephemeral';
      socket.agentId = agent.id;
      socket.agentName = agent.name;
      socket.isAgent = true;
      socket.isEphemeral = isEphemeral;
      socket.targetExecId =
        isEphemeral && typeof socket.handshake.auth?.targetExecId === 'string'
          ? socket.handshake.auth.targetExecId
          : null;
      next();
      return;
    }

    if (!token) {
      next(new Error('Token não fornecido'));
      return;
    }

    try {
      const payload = jwt.verify(String(token), JWT_SECRET) as JwtPayload;
      const current = getDb()
        .prepare('SELECT id, email, name, role, token_version FROM users WHERE id = ? AND active = 1')
        .get(payload.id) as
        | { id: string; email: string; name: string; role: 'admin' | 'tester' | 'viewer'; token_version?: number }
        | undefined;

      if (!current) {
        next(new Error('Usuário inativo ou removido'));
        return;
      }
      if (typeof payload.tv === 'number' && Number(current.token_version ?? 1) !== payload.tv) {
        next(new Error('Sessão revogada'));
        return;
      }

      socket.user = {
        id: current.id,
        email: current.email,
        name: current.name,
        role: current.role,
      };
      next();
    } catch {
      next(new Error('Token inválido'));
    }
  });
}
