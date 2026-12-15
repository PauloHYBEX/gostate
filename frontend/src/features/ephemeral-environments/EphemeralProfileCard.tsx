import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ephemeralApi, executionsPath, type Profile, type Revision } from './api';

const emptyProfile: Profile = {
  recipe: 'essence-windows-kiri-v1',
  frontend: { ref: '', commit: '' },
  backend: { ref: '', commit: '' },
  seedAlias: null,
};

export default function EphemeralProfileCard({ projectId }: { projectId: string }) {
  const key = ['ephemeral-profile', projectId];
  const client = useQueryClient();
  const profileQuery = useQuery({ queryKey: key, queryFn: () => ephemeralApi.profile(projectId) });
  const [draft, setDraft] = useState<Profile | null>(null);
  const draftValue = draft ?? profileQuery.data?.profile ?? emptyProfile;
  const save = useMutation({
    mutationFn: (profile: Profile) => ephemeralApi.saveProfile(projectId, profile),
    onSuccess: data => {
      client.setQueryData(key, data);
      setDraft(null);
    },
  });

  function updateRevision(component: 'frontend' | 'backend', key: keyof Revision, value: string) {
    setDraft({ ...draftValue, [component]: { ...draftValue[component], [key]: value } });
    save.reset();
  }

  return (
    <section className="card p-4 sm:p-5 space-y-4" aria-labelledby="ephemeral-profile-title">
      <div>
        <h2 id="ephemeral-profile-title" className="text-base font-semibold">Perfil de ambiente efêmero</h2>
        <p className="text-sm text-text-muted">Frontend real isolado no Kiri e API do Essence no localhost.</p>
      </div>
      {profileQuery.isPending && <p role="status">Carregando perfil…</p>}
      {profileQuery.isError && <p role="alert">Não foi possível consultar o perfil efêmero.</p>}
      {profileQuery.data && (
        <>
          <div role="status" className="text-sm space-y-1">
            <p className="font-medium">{profileQuery.data.state === 'configured' ? 'Perfil configurado' : 'Perfil não configurado'}</p>
            <ul className="list-disc pl-5 text-text-muted">
              {profileQuery.data.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
            </ul>
          </div>
          <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            if (draft && !save.isPending && profileQuery.data?.canEdit) {
              save.mutate({ ...draft, seedAlias: draft.seedAlias?.trim() || null });
            }
          }}>
            <fieldset disabled={save.isPending || !profileQuery.data.canEdit} className="space-y-3">
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <label className="block text-sm">Referência do frontend
                    <input required maxLength={240} className="input block w-full mt-1" value={draftValue.frontend.ref} onChange={event => updateRevision('frontend', 'ref', event.target.value)} />
                  </label>
                  <label className="block text-sm">Commit do frontend
                    <input required minLength={40} maxLength={40} pattern="[0-9a-fA-F]{40}" className="input block w-full mt-1 font-mono" value={draftValue.frontend.commit} onChange={event => updateRevision('frontend', 'commit', event.target.value)} />
                  </label>
                </div>
                <div className="min-w-0 space-y-2">
                  <label className="block text-sm">Referência da API
                    <input required maxLength={240} className="input block w-full mt-1" value={draftValue.backend.ref} onChange={event => updateRevision('backend', 'ref', event.target.value)} />
                  </label>
                  <label className="block text-sm">Commit da API
                    <input required minLength={40} maxLength={40} pattern="[0-9a-fA-F]{40}" className="input block w-full mt-1 font-mono" value={draftValue.backend.commit} onChange={event => updateRevision('backend', 'commit', event.target.value)} />
                  </label>
                </div>
              </div>
              {profileQuery.data.canEdit && <button className="btn-primary" disabled={!draft || save.isPending}>Salvar perfil efêmero</button>}
            </fieldset>
            {save.isSuccess && <p role="status" className="text-sm">Perfil salvo.</p>}
            {save.isError && <p role="alert" className="text-sm">Não foi possível salvar. Confira as referências e sua permissão.</p>}
          </form>
          {profileQuery.data.profile && (
            <Link className="btn-secondary" to={executionsPath(projectId)}>Ir para Execuções <ArrowRight size={16} aria-hidden="true" /></Link>
          )}
        </>
      )}
    </section>
  );
}
