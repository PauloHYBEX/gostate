import { useState } from 'react';
import { CheckCircle2, Copy, Loader2 } from 'lucide-react';
import { AgentRecord, ProvisionCommands } from '../../api';
import { getCommandForTab, HOST_PROFILES, WizardTab } from './agentCommands';

export interface ProvisionWizardConnectStepProps {
  provisioned: {
    agent: AgentRecord;
    token: string;
    commands: ProvisionCommands;
  };
  isConnectedNow: boolean;
  activeTab: WizardTab;
  onTabChange: (tab: WizardTab) => void;
  subVariant: string;
  onSubVariantChange: (variant: string) => void;
}

export function ProvisionWizardConnectStep({
  provisioned,
  isConnectedNow,
  activeTab,
  onTabChange,
  subVariant,
  onSubVariantChange,
}: ProvisionWizardConnectStepProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    });
  };

  const activeCommand = getCommandForTab(provisioned.commands, activeTab, subVariant);

  return (
    <>
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border px-4 py-3 text-xs"
        style={{
          borderColor: isConnectedNow
            ? 'color-mix(in srgb, var(--emerald) 45%, var(--hair))'
            : 'var(--hair)',
          background: isConnectedNow
            ? 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))'
            : 'var(--deep)',
        }}
      >
        <div className="flex items-center gap-2.5">
          {isConnectedNow ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
          ) : (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
          )}
          <span style={{ color: 'var(--ink)' }}>
            {isConnectedNow
              ? `Agente "${provisioned.agent.name}" conectado e pronto para receber testes!`
              : 'Aguardando primeira conexão do agente... Execute o comando abaixo no servidor/máquina.'}
          </span>
        </div>
        <span className="status-pill" data-tone={isConnectedNow ? 'success' : 'warning'}>
          {isConnectedNow ? 'ONLINE' : 'AGUARDANDO'}
        </span>
      </div>

      <div className="card-muted space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="eyebrow">Token de Autenticação (exibição única)</span>
          <button
            type="button"
            className="btn-ghost !min-h-7 !px-2 text-xs"
            style={{ color: copiedKey === 'token' ? 'var(--emerald)' : 'var(--brand)' }}
            onClick={() => copyText('token', provisioned.token)}
          >
            {copiedKey === 'token' ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedKey === 'token' ? 'Token copiado' : 'Copiar token'}</span>
          </button>
        </div>
        <div className="code-block select-all break-all p-3 font-mono text-xs" style={{ color: 'var(--cyan)' }}>
          {provisioned.token}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5 border-b pb-3" style={{ borderColor: 'var(--hair)' }}>
          {HOST_PROFILES.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onTabChange(tab.id);
                  onSubVariantChange('default');
                }}
                className="inline-flex items-center gap-2 rounded-[6px] border px-3 py-2 font-mono text-xs font-semibold transition-colors"
                style={
                  active
                    ? { background: 'var(--brand-2)', borderColor: 'var(--brand-2)', color: '#ffffff' }
                    : { background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--muted-2)' }
                }
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.title}</span>
              </button>
            );
          })}
        </div>

        {activeCommand.variants && (
          <div className="flex flex-wrap gap-1.5">
            {activeCommand.variants.map((v) => {
              const active = subVariant === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSubVariantChange(v.id)}
                  className="rounded-[4px] border px-2.5 py-1 font-mono text-xs font-medium transition-colors"
                  style={{
                    borderColor: active ? 'var(--brand)' : 'var(--hair)',
                    background: active ? 'var(--sidebar-active-bg)' : 'transparent',
                    color: active ? 'var(--ink)' : 'var(--muted-2)',
                  }}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="code-block overflow-hidden">
          <div
            className="flex items-center justify-between border-b px-3.5 py-2"
            style={{ borderColor: 'var(--hair)' }}
          >
            <span className="text-xs" style={{ color: 'var(--muted)' }}>
              {activeCommand.title}
            </span>
            <button
              type="button"
              className="btn-ghost !min-h-7 !px-2 text-xs"
              style={{ color: copiedKey === 'cmd' ? 'var(--emerald)' : 'var(--brand)' }}
              onClick={() => copyText('cmd', activeCommand.code)}
            >
              {copiedKey === 'cmd' ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === 'cmd' ? 'Copiado!' : 'Copiar comando'}</span>
            </button>
          </div>
          <pre className="max-h-64 overflow-auto whitespace-pre p-4 text-xs leading-relaxed">
            {activeCommand.code}
          </pre>
        </div>
      </div>
    </>
  );
}
