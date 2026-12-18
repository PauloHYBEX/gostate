import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sliders } from 'lucide-react';
import { adminApi } from '../api';
import { PlatformSettingsSection } from '../features/operations/PlatformSettingsSection';
import { QaSyncSection } from '../features/operations/QaSyncSection';
import { AiValidatorConfigSection } from '../features/operations/AiValidatorConfigSection';
import { RateLimitsSection } from '../features/operations/RateLimitsSection';
import { ArtifactsLedgerSection } from '../features/operations/ArtifactsLedgerSection';

export default function ArtifactsPage() {
  const [workspacePath, setWorkspacePath] = useState('');

  const { data: overviewRes } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => adminApi.getOverview(),
  });

  const overview = overviewRes?.data;

  return (
    <div className="admin-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Operações da Plataforma · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Sliders className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>Configurações, IA & Artefatos</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Calibre limites globais de execução, provedor de validação por IA, sincronização QA e retenção em disco.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <PlatformSettingsSection
          workspacePath={workspacePath}
          onWorkspacePathChange={setWorkspacePath}
        />
        <QaSyncSection workspacePath={workspacePath} qaHub={overview?.qa_hub} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <AiValidatorConfigSection />
        <RateLimitsSection overview={overview} />
      </div>

      <ArtifactsLedgerSection />
    </div>
  );
}
