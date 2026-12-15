export type GuidedStep = { type: string; label: string; params: Record<string, string> };
export interface GuidedCase {
  type: 'web' | 'api';
  description: string;
  steps: GuidedStep[];
  source: { adapter: 'qa-authoring'; version: 1; template: 'web-text' | 'web-required-field' | 'api-contract' };
}
