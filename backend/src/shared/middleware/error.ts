import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../../platform/errors';
import { redactSecrets } from '../utils';

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Dados inválidos',
      code: 'VALIDATION_ERROR',
      details: err.flatten(),
    });
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Erro interno do servidor');
  const safeMessage = redactSecrets(rawMessage);
  const status = err?.status || err?.statusCode || 500;

  if (isProd) {
    console.error(`[ERROR] ${req.method} ${req.path} (${status}): ${safeMessage}`);
  } else {
    const safeStack = err?.stack ? redactSecrets(String(err.stack)) : '';
    console.error(`[ERROR] ${req.method} ${req.path} (${status}): ${safeMessage}`, safeStack);
  }

  const clientError = status >= 500 && isProd ? 'Erro interno do servidor' : safeMessage || 'Erro interno do servidor';
  res.status(status).json({
    error: clientError,
    ...(!isProd && err?.stack ? { stack: redactSecrets(String(err.stack)) } : {}),
  });
}

export function notFound(req: Request, res: Response): void {
  res.status(404).json({ error: `Rota não encontrada: ${req.method} ${req.path}` });
}
