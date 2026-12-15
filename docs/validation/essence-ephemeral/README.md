# Validação do perfil efêmero

Backend e frontend compilaram e o perfil foi salvo e reaberto no Edge a partir dos SHAs reais do caso 2127. A validação cobriu rejeição de SHA inválido, conexão SQL e comando em campos de configuração, negação a usuário anônimo, negação a outro projeto, leitura autorizada e gravação negada a perfil somente leitura. Em 360 px não houve overflow na área principal.

[Resultados HTTP e configuração verificada](resultado-isolado.json) · [Desktop](perfil-desktop.png) · [Celular](perfil-mobile.png)

O ensaio validou a configuração. A inicialização da aplicação, o banco descartável, o teste 2127 na aplicação real e a limpeza por execução permanecem pendentes. Consulte a [receita híbrida e os bloqueios do host](../../remodelacao/14-ambientes-efemeros.md).

Para reproduzir, suba a instância isolada com `scripts/start-qa-authoring-verification.ps1` e execute `node scripts/verify-ephemeral-profile.cjs`.
