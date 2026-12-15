# Validação da E3 — Coleções, Planos, Ambientes e Equipe

Em 09/12/2026, a compilação TypeScript e o build do frontend passaram. O teste com Edge e Kiri isolado usou um projeto fictício com plano, ambiente e membro.

| Área | Rota atual | Rota anterior | Captura |
|---|---|---|---|
| Planos de teste | `/app/test-plans?projectId=…` | `/projects/:projectId/plans` | [Desktop](planos.png) |
| Ambientes | `/app/environments?projectId=…` | `/projects/:projectId/environments` | [Desktop](ambientes.png) |
| Equipe do projeto | `/app/team?projectId=…` | `/projects/:projectId/members` | [Desktop](equipe.png) · [360 px](equipe-360.png) |
| Coleções | `/app/test-collections?projectId=…` | `/projects/:projectId` oferece o link contextual | [Desktop](colecoes.png) · [360 px](colecoes-360.png) |

O teste verificou seleção de projeto, contexto ao usar o menu, redirecionamento das três rotas anteriores, troca de projeto, retorno pelo navegador, consulta da equipe sem ação de convite para um perfil somente leitura, projeto indisponível sem associação e largura de 360 px nas três páginas. Os formulários e as permissões de gravação continuam nos contratos existentes. O ensaio cobriu a navegação e a consulta, com criação de dados de teste pela API no ambiente isolado.

Para Coleções, o ensaio também cobriu criação, renomeio preservando descrição e posição, consulta dos casos dentro da coleção, busca persistida após recarga, catálogo com projeto e coleção selecionados e retorno. Em 360 px, a coleção aberta coube na largura disponível. O perfil somente leitura conseguiu consultar e recebeu 403 ao tentar criar. A API continua usando `suites` e a tela mantém as operações de casos da implementação anterior. O layout do Antigravity deve preservar a confirmação explícita de exclusão e o vínculo com o catálogo.

## Filtros no catálogo e Auditoria

O ensaio em Edge verificou busca de «situação» digitada sem acento, combinação com tipo API e situação Rascunho, contagem de 1 de 3, resultado vazio, limpeza de filtros, retorno pelo botão do editor e recarga com a URL filtrada. Na Auditoria, confirmou o redirecionamento de `/audit` preservando os filtros, recuperação de página inexistente, aviso de acesso restrito e HTTP 403 para o perfil somente leitura. As duas telas foram testadas a 360 px sem overflow da área principal. A tabela da auditoria mantém rolagem própria quando necessário. Backend e contratos HTTP existentes foram usados neste recorte.

[Catálogo filtrado no desktop](catalogo-filtrado.png) · [Catálogo filtrado a 360 px](catalogo-filtrado-360.png) · [Auditoria no desktop](auditoria.png)

Reprodução com `scripts/start-qa-authoring-verification.ps1` e `node scripts/verify-project-navigation.cjs` na raiz do goState. O script usa Edge e pode receber o caminho do arquivo de configuração isolado por `GOSTATE_ISOLATED_ENV`.
