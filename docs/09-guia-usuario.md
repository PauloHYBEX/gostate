# 09 — Guia do usuário

## Primeiro acesso

Abra http://localhost:5173. Entre com `ADMIN_EMAIL` e `ADMIN_PASSWORD` do `.env` local. Não existe necessidade de conta ou chave de IA.

![Login real do ambiente local](screenshots/login.png)

## Criar um caso visual

1. Crie um projeto em **Projetos** e uma suíte dentro dele.
2. Crie um caso com título de negócio e resultado esperado.
3. Escolha **Passos** para uma sequência simples ou **Canvas** para blocos conectados.
4. No Fluxo Web, escolha a ação/verificação de cada passo e preencha seus campos. Use seletores estáveis por papel, rótulo ou atributo de teste, conforme a aplicação.
5. Inclua verificações de texto, valor, visibilidade ou API que demonstrem a regra de negócio.
6. Salve. No modal **Executar**, selecione o ambiente e as opções de evidência.

Alterações pendentes são salvas antes do disparo. Não converta Canvas com condições para lista: a interface bloqueia essa conversão para preservar as regras. Consultas diretas de banco ainda não estão disponíveis no executor visual.

![Editor real](screenshots/editor-steps.png)

## Validar APIs

Preencha método, URL, status esperado e JSON esperado. Headers e payload podem usar variáveis do ambiente. Objetos comparam os campos informados; arrays comparam a lista inteira. JSON inválido ou divergente reprova o teste. O timeout limita a espera; não é um SLO de desempenho.

Exemplo de URL: `{{API_URL}}/api/health`. JSON esperado: `{"status":"ok","db":"ok"}`. Cadastre `API_URL` em **Ambientes** e escolha esse ambiente ao executar. Para o backend do goState dentro do Kiri, o valor é `http://backend:4000`.

## Acompanhar resultados

Em **Execuções**, consulte status, passos, logs e artefatos. `api-metrics.json` registra método, endpoint sem query, status, duração em ms e resultado do contrato. Evidências de testes aprovados permanecem até a retenção configurada.

Os casos locais de verificação incluem falhas intencionais: divergência de JSON, variável ausente e caso vazio. Esses resultados demonstram a reprovação do executor, não um defeito do sistema de negócio.

![Execução real](screenshots/execucao-ao-vivo.png)

## Scripts e limites

Scripts Playwright são opção avançada. Os scripts ESM do QA Essence com helpers, Page Objects e arquivos externos não podem ser colados como se fossem um arquivo independente: precisam de adaptação de empacotamento. Integração com Kiwi e geração MD/HTML do Essence ainda não estão implementadas no goState.

Nunca use ambientes ou integrações reais sem autorização. O ambiente inicial fica local e não cria agendamentos nem notificações externas automaticamente.
