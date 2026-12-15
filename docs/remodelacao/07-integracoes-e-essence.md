# 07 — Preparação para integrações futuras

## Escopo desta remodelação

Preparar o goState para receber conectores por interfaces e contratos estáveis. **Não implementar, configurar ou incorporar Essence nesta entrega ou como pré-requisito da remodelação.** Também não conectar Kiwi, GitHub, mensageria, e-mail ou qualquer fornecedor por antecipação.

O núcleo deve funcionar com integrações desativadas. Sua extensibilidade será provada com adaptadores de referência e simuladores locais. “Preparado” significa que há uma fronteira utilizável, autorização, versionamento, teste de conformidade e um exemplo; não significa suporte automático a todo software existente.

## Famílias de pontos de extensão

| Interface proposta | Necessidade | Implementação inicial/ensaio |
|---|---|---|
| `IdentityProvider` | Identidade local ou autenticação externa futura | Local e provedor simulado, sem prometer SSO existente |
| `RequirementProvider` | Consultar requisitos/chamados e suas revisões | Fonte manual/local e simulador |
| `ResultPublisher` | Publicar referência de resultado/parecer para sistema externo | Destino local que registra confirmação/erro |
| `NotificationChannel` | Avisar sobre eventos sem modificar resultado técnico | Canal local de teste |
| `TestImporter` | Receber casos/planos/pacotes de automação | Arquivo versionado com dry-run |
| `RunnerAdapter` | Executar uma tentativa e traduzir observações | Playwright inicial, runner falso em teste |
| `EvidenceStore` | Armazenar/acessar evidências | Filesystem local, store simulado |
| `SecretsProvider` | Resolver referências de credenciais | Implementação local segura e fake para testes |
| `QualityExporter` | Gerar documento/arquivo de relatório | JSON/MD/HTML de referência quando aprovados na etapa |

Um provedor pode implementar mais de uma interface, mas recebe scopes separados. Não criar uma interface `Integration.execute(any)` que obrigue o núcleo a descobrir o significado de cada fornecedor em condicionais.

## Descritor e contrato de conector

Cada adaptador informa `providerId`, versão, versões de contrato suportadas, capacidades, schemas de configuração, scopes necessários, limites conhecidos, método de verificação não destrutiva e política de compatibilidade. Registro é explícito e proveniente de código confiável, não upload arbitrário de plugin pelo usuário.

O fluxo de conexão futura é: escolher adaptador disponível → selecionar organização/projeto → configurar referência de credencial → validar configuração → testar capacidade sem efeito externo → revisar escopo → ativar capacidade autorizada. Enviar teste ou escrita real é ação separada com destino e efeito explícitos.

Contratos de erro distinguem: não autorizado, scope insuficiente, recurso inexistente, dado inválido, conflito, limite de taxa, indisponibilidade transitória e capacidade não suportada. Registrar correlação sem tokens ou conteúdo sensível.

## Envelope de eventos proposto

Usar envelope compatível com CloudEvents, com schema da carga próprio e versionado:

```json
{
  "specversion": "1.0",
  "id": "event-id-unico",
  "source": "/gostate/execution",
  "type": "gostate.test-run.completed.v1",
  "subject": "test-runs/run-id",
  "time": "2026-12-08T18:00:00Z",
  "datacontenttype": "application/json",
  "data": {
    "organizationId": "organization-id",
    "projectId": "project-id",
    "runId": "run-id",
    "correlationId": "correlation-id",
    "schemaVersion": 1
  }
}
```

Exemplo conceitual, não evento já implementado. Identidade, origem, tipo e versão seguem a referência [CloudEvents](https://github.com/cloudevents/spec/blob/main/cloudevents/spec.md). O envelope não concede permissão nem garante exactly-once; consumidor precisa validar schema, origem autenticada, escopo e duplicidade.

## Entrega e recebimento confiáveis

**Saída:** gravar mudança de negócio e evento de outbox na mesma transação. Worker prepara entrega para uma conexão autorizada, aplica mapeamento e registra confirmação. Retentativa usa eventId/destination/operationKey; evento de origem não é recriado para cada envio.

**Entrada:** autenticar transporte, validar assinatura quando suportada, janela/replay, schema e relação com a conexão; registrar inbox antes de aplicar operação idempotente. IDs externos nunca determinam organização local sem mapeamento autorizado.

**Falha:** classificar erro, respeitar limite/Retry-After quando informado, aplicar backoff configurado com jitter e encaminhar esgotamentos para fila de intervenção. Não repetir indefinidamente, não enviar a outro destino e não reiniciar testes para “consertar notificação”.

**Operação:** telas de entregas mostram tentativa, estado, motivo, próxima ação e correlação. Reprocessamento é autorizado e reutiliza a chave de idempotência quando o efeito pode já ter ocorrido.

Timeouts, número de tentativas e janela de replay serão definidos por capacidade e contrato do provedor; não há valores universais presumidos neste plano.

## Contratos de importação/exportação

Pacote de importação informa versão, origem, IDs externos, recursos, referências e manifesto de arquivos/hashes. Executar validação e dry-run: novos, atualizados, mantidos, conflitantes e rejeitados. Exigir confirmação para alterações; não ativar agendamentos/conectores importados automaticamente.

Implementação de automação informa runner, dependências, fixtures, entrypoint, variáveis e política de permissões. Um pacote com helpers/Page Objects não é reduzido a um arquivo de script. Contratos devem permitir formatos futuros sem prometer que todos sejam suportados pelo runner inicial.

Exportação tem versão e escopo autorizado. Não exportar segredos nem tokens de URL de evidência como identidade permanente do artefato. Arquivos e vínculos de acesso temporário são tratados separadamente.

## Essence apenas como cenário de compatibilidade

Esse cenário serve para testar se os pontos de extensão são suficientes. Não cria integração, não altera menus de produção do Essence e não define uma data de incorporação.

| Tema futuro | Evidência local | Preparação no goState | Descoberta obrigatória antes de integrar |
|---|---|---|---|
| Identidade | Front usa sessão/bearer próprio | IdentityProvider e identidade externa mapeada | Issuer, audience, revogação, MFA e possibilidade real de federação |
| Negócio/loja | Interceptor transmite contexto de negócio | Contexto externo mapeado a projeto/ambiente por regra explícita | Relação entre usuário, negócio, organização e autorização |
| Chamados | Backend `SugestaoBugController` é proprietário do domínio | RequirementProvider + external mapping | Contratos disponíveis, paginação, estados, revisões e permissão de leitura |
| Resultado QA | Reporter mantém pareceres e resultados próprios | Modelo separa tentativa de parecer; QualityExporter | Mapeamento aprovado dos estados, autoria e evidências |
| Suítes existentes | QA contém helpers, runner e Page Objects | TestImporter aceita pacote/manifesto e dependências | Entry points, formatos, licenças e política de execução segura |
| Kiwi/MD/HTML | Scripts locais compõem cadeia própria | ResultPublisher/QualityExporter opcionais | Autoridade dos IDs, idempotência e autorização de publicação |
| Acesso por dentro do Essence | Angular e goState React são aplicações diferentes | Contratos independentes da apresentação | Produto decide se haverá link, proxy, federação ou outra experiência; nenhuma presumida |

O header de negócio não é prova de autorização. Credenciais e constantes legadas não devem ser copiadas para o novo núcleo. Login compartilhado não se implementa compartilhando secrets de assinatura ou lendo localStorage de outra aplicação.

Se um projeto futuro incorporar a experiência ao Essence, os casos de uso e IDs continuam os mesmos. Isso poderá demandar gateway, SSO, roteamento e acordos de operação, mas será uma iniciativa separada com escopo e aceite próprios.

## Limites de escrita e autoridade

Manter autoridade explícita por campo: origem externa governa seus registros, goState governa seus registros, e mapeamento registra a relação. Um sync não pode sobrescrever objetivo de caso ou parecer humano por uma mudança de título do chamado sem política aprovada.

O uso atual autorizado de Admin Essence em produção é somente leitura. A preparação de contratos não autoriza publicação, comentários, mudança de status, emissão fiscal, operação financeira ou edição automática do documento Evo. Toda escrita futura exige capacidade, política, usuário responsável e autorização correspondente.

## Critérios de “pronto para integrar”

- Um adaptador de referência é conectado pelo contrato, sem modificar domínio, tabelas de outros módulos ou switches centrais de fornecedor.
- Interface continua funcionando quando o adaptador não está instalado ou seu destino está offline.
- Testes de conformidade exercitam erro, timeout, duplicidade, reordenação, limite de taxa, revogação, incompatibilidade e recuperação.
- Mapeamento de contexto impede que ID externo de outro cliente/projeto seja aceito.
- Um evento duplicado não cria caso, rodada, parecer ou mensagem duplicados no efeito suportado.
- Trocar implementação de storage/runner/identity por fake em teste não exige carregar a aplicação inteira.
- Documentação oferece exemplo completo, matriz de capacidades e limites; “qualquer integração” permanece uma possibilidade arquitetural, não uma garantia comercial.
