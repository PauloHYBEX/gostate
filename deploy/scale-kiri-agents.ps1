param(
  [ValidateRange(1, 20)]
  [int]$Replicas = 3,
  [switch]$Build
)

$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

function Run-Kiri {
  & kiri @args
  if ($LASTEXITCODE -ne 0) { throw "Kiri falhou (exit $LASTEXITCODE)." }
}

if (-not (Get-Command kiri -ErrorAction SilentlyContinue)) {
  throw 'Kiri CLI não encontrado no PATH.'
}

$envFile = Join-Path $RootDir '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
  throw 'Arquivo .env não encontrado na raiz. Execute .\iniciar-kiri.ps1 primeiro.'
}

Run-Kiri engine start
Run-Kiri compose config --quiet

if ($Build) {
  Run-Kiri compose up -d --build --scale "agent=$Replicas"
} else {
  Run-Kiri compose up -d --no-recreate --scale "agent=$Replicas"
}

Run-Kiri compose ps
Write-Host "Agentes escalados para $Replicas réplica(s) (limite global backend MAX_GLOBAL_PARALLEL=6, padrão 2 slots/bot). Confira a capacidade da frota em http://localhost:4001"
