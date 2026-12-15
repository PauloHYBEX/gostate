# Acesso direto aos casos de teste

Recorte de implementação inicial de E3 conforme o [plano de navegação](../../remodelacao/04-menus-e-rotas.md).

1. Adicionar a rota protegida `/app/test-cases` e o atalho Casos de teste no menu principal.
2. Usar as consultas existentes de projetos, coleções e casos. Guardar `projectId` e `suiteId` na URL e consultar casos somente quando os dois vínculos estiverem confirmados pelas listas autorizadas.
3. Mostrar título, tipo e situação. Criar rascunho pela API de casos existente e encaminhar ao editor. Ao voltar, recuperar o catálogo pela entrada anterior no histórico.
4. Confirmar estados vazios, erros, criação, URL direta, retorno, restrição de escrita e largura de 360 px. Atualizar o handoff com limites e critérios.

O vínculo com coleção continua obrigatório enquanto o armazenamento usar o modelo atual. As rotas legadas seguem disponíveis durante a transição. A política de publicação e os estados de execução pertencem às etapas próprias.
