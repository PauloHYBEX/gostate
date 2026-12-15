# E4 — Modelo Campo obrigatório

O caso 2127-CT02 do QA do Essence inspirou a adaptação da regra de campo obrigatório. O goState recebe os nomes acessíveis de um campo de texto e do botão, além da mensagem esperada. A prévia registra a intenção e mostra seis passos editáveis. Durante a execução, o agente limpa o campo, verifica que está vazio e que o aviso ainda está oculto, aciona o botão e verifica a mensagem visível.

A verificação cobre o aviso exibido ao usuário. A ausência de gravação no servidor precisa de um critério próprio. Use o modelo com dados fictícios em ambiente preparado.

## Verificação

- Compilação TypeScript/Vite e 12 testes de regressão concluídos.
- Prévia HTTP 200 com seis passos e 422 para botão ausente. As três chamadas da prévia levaram 3, 4 e 6 ms neste ensaio local. [Resultados](results.json)
- Editor testado em 1366 e 360 px. A prévia preservou o rascunho, que foi salvo depois de aplicar os passos. Rascunho vazio dispensa confirmação de substituição.
- Agente no Kiri aprovou o formulário que exibe o aviso. O controle sem aviso falhou na asserção de visibilidade da mensagem esperada.
- O teste usou apenas uma página fictícia e o frontend e backend isolados.

## Capturas para o Antigravity

[Prévia no desktop](preview-desktop.png) · [Prévia a 360 px](preview-mobile.png)

Ao ajustar o layout, os nomes do campo e do botão devem permanecer separados e identificáveis. A prévia precisa mostrar a diferença entre verificar a ausência da mensagem antes da ação e a presença depois.

## Reprodução local

Suba os serviços isolados com `scripts/start-qa-authoring-verification.ps1`. Use o executável do Kiri no contexto `kiri` para copiar a página fictícia ao frontend isolado e rode o ensaio com Node e Edge instalados.

```powershell
& "$env:LOCALAPPDATA/Kiri/bin/docker.exe" --context kiri cp scripts/fixtures/required-field.html gostate-qa-adaptativo-frontend-1:/usr/share/nginx/html/fixture-required-field.html
node scripts/verify-required-field.cjs
```
