# Ambientes efêmeros do Essence no goState

**Atualização do piloto.** A pipe do 2127 usa os dados existentes em `sistema-web/qa-playwright`. O trabalhador inicia a API Windows na porta 51515 e verifica seu SHA pelo Kiri antes do Playwright. O descarte do frontend após 300 segundos foi confirmado. O isolamento por execução do IIS e o suporte a múltiplas revisões da API continuam planejados. [Entregas e verificação da pipe](../validation/essence-ephemeral/PIPE-2127.md)

O alvo desta frente é a aplicação real. A execução deve receber uma instância nova do frontend, da API e da base de QA, preparada para os commits selecionados. O agente executa a suíte depois que a instância responde e remove os recursos da rodada ao encerrar.

## Capacidade da máquina verificada

| Componente | Observado | Destino |
|---|---|---|
| Kiri | Engine Linux x86-64 | Frontend Angular e agente Playwright |
| API do Essence | `Now.Services.WebApi.FacilApp` é um projeto web .NET Framework 4.7 | Provisionador Windows com MSBuild e IIS Express |
| Ferramentas Windows | MSBuild, IIS Express e serviços SQL presentes | Trabalhador Windows do mesmo projeto |
| Base descartável | Nenhum backup ou seed aprovado foi identificado nos repositórios | Definir origem, versão do schema, massa e procedimento de restauração |

O Linux do Kiri não hospeda a API atual do IIS. A receita híbrida preserva as tecnologias da branch e reserva ao provisionador Windows as tarefas que dependem do Windows.

## Entrega disponível

Em **Ambientes**, o perfil do projeto grava a referência e o SHA completo de cada repositório e o identificador opcional da base. A receita inicial é `essence-windows-kiri-v1`. Cada projeto tem um perfil editável e o backend valida escopo de leitura e escrita. O perfil aparece como pendente até que exista provisionamento.

Para o chamado 2127, a referência local `refs/remotes/origin/Dez26/fix-lancamento-ticket-go-2127` aponta para `5a61b4421eaa8b4c0fdf2969ba911b8481ef8db4`. A cópia local de `refs/remotes/origin/master` da API aponta para `ed7133a9051706fea61e16052080c3dc94734c04`. O plano do QA informa a branch da API, sem registrar um SHA histórico. Esse SHA é o candidato atual e precisa passar no ensaio de compatibilidade com a base escolhida.

O diagnóstico pode ser reproduzido sem iniciar aplicações:

```powershell
./scripts/check-essence-ephemeral-host.ps1 `
  -FrontendRepository ../sistema-web `
  -BackendRepository ../Now `
  -FrontendRef refs/remotes/origin/Dez26/fix-lancamento-ticket-go-2127 `
  -BackendRef refs/remotes/origin/master
```

## Contrato da próxima entrega

1. Registrar um trabalhador Windows confiável e a receita local versionada. O agente Playwright recebe apenas o endereço e as variáveis da instância criada para a rodada. A configuração do usuário contém referências e identificadores da receita.
2. Resolver os refs nos repositórios autorizados e comparar com os SHAs gravados. Criar checkouts novos nos commits selecionados. O front deve configurar a URL da API da própria instância. O backend deve usar a base restaurada da rodada.
3. Reservar identificador, portas, rede, instância SQL descartável e prazo de vida por execução. Validar origem da base, schema e dados de teste antes de subir serviços ou liberar a suíte.
4. Iniciar o frontend no Kiri e a API no Windows. Só liberar testes quando HTTP do frontend, API e acesso ao banco descartável estiverem saudáveis. Registrar os SHAs e a versão da base junto ao resultado.
5. Executar os casos da suíte 2127 no formulário real e preservar logs sanitizados e evidências. Ao concluir, falhar, cancelar ou atingir o prazo, encerrar o IIS da rodada, remover o container e limpar a base e os checkouts descartáveis daquela execução.

O modelo de transições deve cobrir `solicitado → preparando → pronto → executando → limpando → encerrado`, com falha e cancelamento distinguíveis. Reinício do agente deve reconciliar os recursos que pertencem à rodada. A conexão de autenticação com o produto Essence não é uma dependência dessa receita.

Para o piloto 2127, o usuário definiu o uso da massa e da loja existentes no QA. O contrato de base descartável nesta página descreve uma capacidade futura da plataforma.
