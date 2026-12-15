import { z } from 'zod';
import { GuidedCase } from '../domain/guided-case';

const required = (label: string) => z.string({ required_error: `Informe ${label}` }).trim().min(1, `Informe ${label}`).max(4000);
const common = {
  objective: required('o objetivo'),
  businessRule: required('a regra de negócio'),
  preconditions: required('as pré-condições'),
  url: required('o endereço').refine(address => {
    // Variables are resolved by the existing executor, never by the authoring adapter.
    try {
      const parsed = new URL(address.replace(/\{\{[A-Z_][A-Z0-9_]*\}\}/g, 'https://environment.invalid'));
      return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
    } catch { return false; }
  }, 'Use endereço HTTP(S) ou variável {{WEB_URL}}/{{API_URL}}, sem credenciais no endereço'),
};
const inputSchema = z.discriminatedUnion('template', [
  z.object({ ...common, template: z.literal('web-text'), expectedText: required('o texto esperado') }).strict(),
  z.object({
    ...common, template: z.literal('web-required-field'),
    fieldLabel: required('o nome do campo obrigatório'),
    submitLabel: required('o nome do botão'),
    expectedText: required('a mensagem de validação'),
  }).strict(),
  z.object({ ...common, template: z.literal('api-contract'), expectedStatus: z.number().int().min(100).max(599), expectedBody: required('o corpo JSON esperado') }).strict(),
]);

/** Translates an explicit test design into native steps; it performs no I/O. */
export function buildGuidedCase(input: unknown): GuidedCase {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map(issue => issue.message).join('; '));
  const data = parsed.data;
  let expected: string;
  let steps: GuidedCase['steps'];
  if (data.template === 'api-contract') {
    let payload: unknown;
    try { payload = JSON.parse(data.expectedBody); } catch { throw new Error('Informe um corpo JSON esperado válido'); }
    if ((Array.isArray(payload) && !payload.length) || (payload !== null && typeof payload === 'object' && !Object.keys(payload).length)) {
      throw new Error('O corpo esperado precisa verificar conteúdo; {} e [] não definem um contrato útil neste modelo');
    }
    expected = `Status ${data.expectedStatus}; JSON esperado: ${data.expectedBody}`;
    steps = [{ type: 'api_call', label: 'Consultar API e validar status e conteúdo', params: {
      url: data.url, method: 'GET', expectedStatus: String(data.expectedStatus), expectedBody: data.expectedBody, timeout: '30000',
    } }];
  } else if (data.template === 'web-required-field') {
    const field = `role=textbox[name=${JSON.stringify(data.fieldLabel)}]`;
    const button = `role=button[name=${JSON.stringify(data.submitLabel)}]`;
    const message = `text=${JSON.stringify(data.expectedText)}`;
    expected = `Com “${data.fieldLabel}” em branco, clicar em “${data.submitLabel}” exibe “${data.expectedText}”.`;
    steps = [
      { type: 'goto', label: 'Abrir formulário no ambiente de teste', params: { url: data.url } },
      { type: 'clear', label: `Limpar campo “${data.fieldLabel}”`, params: { selector: field } },
      { type: 'expect_value', label: 'Conferir que o campo está em branco', params: { selector: field, value: '' } },
      { type: 'expect_hidden', label: 'Conferir que o aviso ainda não aparece', params: { selector: message } },
      { type: 'click', label: `Acionar “${data.submitLabel}”`, params: { selector: button } },
      { type: 'expect_visible', label: `Conferir o aviso “${data.expectedText}”`, params: { selector: message } },
    ];
  } else {
    expected = `Texto visível: ${data.expectedText}`;
    steps = [
      { type: 'goto', label: 'Abrir página do cenário', params: { url: data.url } },
      { type: 'expect_visible', label: 'Conferir visibilidade do resultado', params: { selector: 'text=' + JSON.stringify(data.expectedText) } },
      { type: 'expect_text', label: 'Conferir texto esperado', params: { selector: 'text=' + JSON.stringify(data.expectedText), text: data.expectedText } },
    ];
  }
  return {
    type: data.template === 'api-contract' ? 'api' : 'web', steps,
    source: { adapter: 'qa-authoring', version: 1, template: data.template },
    description: `Objetivo: ${data.objective}\n\nRegra de negócio: ${data.businessRule}\n\nPré-condições: ${data.preconditions}\n\nResultado esperado: ${expected}\n\nOrigem: qa-authoring/1 (${data.template}); adaptação dos padrões de design do essence-qa-automation.`,
  };
}
