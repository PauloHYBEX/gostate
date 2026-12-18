import { AiProvider } from '../../api';

export interface AiProviderOption {
  id: AiProvider;
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
}

export const AI_PROVIDERS: AiProviderOption[] = [
  {
    id: 'local-heuristic',
    label: 'Heurística Local (Determinística)',
    defaultModel: 'deterministic-v1',
    defaultBaseUrl: '',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.0-flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-3-5-sonnet-latest',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local / Privado)',
    defaultModel: 'llama3.1',
    defaultBaseUrl: 'http://localhost:11434',
  },
];
