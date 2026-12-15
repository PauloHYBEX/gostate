$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$verificationDirectory = Join-Path $projectRoot '.verification'
New-Item -ItemType Directory -Force -Path $verificationDirectory | Out-Null
$verificationEnv = Join-Path $verificationDirectory '.env'
if (-not (Test-Path -LiteralPath $verificationEnv)) {
    $newSecret = { [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) }
    @("JWT_SECRET=$(& $newSecret)", 'ADMIN_EMAIL=qa-local@gostate.test', "ADMIN_PASSWORD=$(& $newSecret)", "DEFAULT_AGENT_TOKEN=$(& $newSecret)") | Set-Content -Encoding utf8 -LiteralPath $verificationEnv
}
$kiriDocker = Join-Path $env:LOCALAPPDATA 'Kiri/bin/docker.exe'
if (-not (Test-Path -LiteralPath $kiriDocker)) { throw 'Instale o Kiri para iniciar a validação isolada.' }
& $kiriDocker --context kiri compose --project-name gostate-qa-adaptativo --env-file $verificationEnv -f (Join-Path $projectRoot 'compose.qa-authoring.yml') up -d --build
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível iniciar a validação isolada.' }
