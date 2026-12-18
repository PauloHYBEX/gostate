const DANGEROUS_PATTERNS = [
  {
    pattern: /require\s*\(\s*['"](?:node:)?(child_process|fs|fs\/promises|net|http|https|dns|os|vm|worker_threads|module)['"]\s*\)/i,
    message: 'Uso de módulo Node sensível não é permitido',
  },
  {
    pattern: /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"](?:node:)?(child_process|fs|fs\/promises|net|http|https|dns|os|vm|worker_threads|module)['"]/i,
    message: 'Importação ESM de módulo Node sensível não é permitida',
  },
  {
    pattern: /\bimport\s*\(\s*['"](?:node:)?(child_process|fs|fs\/promises|net|http|https|dns|os|vm|worker_threads|module)['"]\s*\)/i,
    message: 'Importação dinâmica de módulo Node sensível não é permitida',
  },
  { pattern: /require\s*\(\s*['"]node:/i, message: 'Uso de módulos node:* não é permitido' },
  { pattern: /\bFunction\s*\(/, message: 'Function() não é permitido — risco de code injection' },
  { pattern: /\bexec\s*\(/, message: 'exec() não é permitido — risco de code injection' },
  { pattern: /\beval\s*\(/, message: 'eval() não é permitido — risco de code injection' },
  { pattern: /\bspawn\s*\(/, message: 'spawn() não é permitido' },
  { pattern: /\bexecSync\s*\(/, message: 'execSync() não é permitido' },
  { pattern: /\bspawnSync\s*\(/, message: 'spawnSync() não é permitido' },
  { pattern: /\bexecFile\s*\(/, message: 'execFile() não é permitido' },
  { pattern: /process\.exit\s*\(/, message: 'process.exit() não é permitido' },
  { pattern: /process\.mainModule\b/, message: 'Acesso a process.mainModule não é permitido' },
  { pattern: /process\.binding\b/, message: 'Acesso a process.binding não é permitido' },
  { pattern: /globalThis\s*\.\s*process\b/, message: 'Acesso a globalThis.process não é permitido' },
  { pattern: /process\.env\s*\[/, message: 'Acesso direto a process.env não é permitido' },
  { pattern: /__proto__/, message: 'Manipulação de __proto__ não é permitida' },
  { pattern: /constructor\s*\[/, message: 'Acesso via constructor não é permitido' },
];

export function validateScriptContent(content: string): { valid: true } | { valid: false; message: string } {
  for (const { pattern, message } of DANGEROUS_PATTERNS) {
    if (pattern.test(content)) {
      return { valid: false, message };
    }
  }
  return { valid: true };
}
