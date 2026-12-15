import { z } from 'zod';

const ref = z.string().trim().max(240).regex(
  /^refs\/(?:heads|remotes\/origin)\/[A-Za-z0-9_][A-Za-z0-9_./-]*$/,
  'Use uma referência Git local completa, como refs/remotes/origin/master',
).refine(value => !value.includes('..') && !value.includes('//') && !value.endsWith('/'), 'Referência Git inválida');

const revision = z.object({
  ref,
  commit: z.string().trim().regex(/^[0-9a-f]{40}$/i, 'Informe o SHA completo do commit').transform(value => value.toLowerCase()),
}).strict();

export const ephemeralProfileSchema = z.object({
  recipe: z.literal('essence-windows-kiri-v1'),
  frontend: revision,
  backend: revision,
  seedAlias: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, 'Informe apenas o identificador da base de teste').nullable(),
}).strict();

export type EphemeralProfile = z.infer<typeof ephemeralProfileSchema>;

export function profileBlockers(profile: EphemeralProfile | null): string[] {
  if (!profile) return ['Salve o perfil com os commits do frontend e da API.'];
  return ['A execução verifica a imagem da branch no Kiri e a disponibilidade da API local.'];
}
