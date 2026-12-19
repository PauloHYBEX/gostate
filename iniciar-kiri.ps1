param([switch]$NoBuild)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Run-Kiri {
  & kiri @args
  if ($LASTEXITCODE -ne 0) { throw "Kiri falhou (exit $LASTEXITCODE)." }
}

function New-LocalSecret {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

Run-Kiri engine start

$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
  $lines = @(
    "JWT_SECRET=$(New-LocalSecret)",
    'ADMIN_EMAIL=admin@gostate.dev',
    "ADMIN_PASSWORD=$(New-LocalSecret)",
    "DEFAULT_AGENT_TOKEN=$(New-LocalSecret)",
    'CORS_ORIGIN=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4001,http://127.0.0.1:4001',
    'VITE_API_BASE=',
    'BACKEND_URL=http://localhost:4000',
    'INTERNAL_BACKEND_URL=http://backend:4000',
    'QA_WORKSPACE_PATH=/qa-source',
    'AUTO_SYNC_QA=true',
    'MAX_GLOBAL_PARALLEL=6',
    'AGENT_MAX_CONCURRENT=2',
    'TZ=America/Sao_Paulo'
  )
  [System.IO.File]::WriteAllLines($envFile, $lines, [System.Text.UTF8Encoding]::new($false))
  Write-Host 'Configuração local criada em .env. Guarde a senha ADMIN_PASSWORD para o primeiro acesso.'
}

Run-Kiri compose config --quiet
if ($NoBuild) { Run-Kiri compose up -d } else { Run-Kiri compose up -d --build }
Run-Kiri compose ps

# Health check polling on backend
$healthy = $false
for ($i = 0; $i -lt 15; $i++) {
  try {
    $res = Invoke-RestMethod -Uri 'http://localhost:4000/api/health' -TimeoutSec 3
    if ($res.status -eq 'ok') { $healthy = $true; break }
  } catch {}
  Start-Sleep -Seconds 2
}

if ($healthy) {
  Write-Host 'Saúde do backend: OK (http://localhost:4000/api/health)'
} else {
  Write-Warning 'Backend ainda inicializando ou não respondeu em http://localhost:4000/api/health. Verifique logs com: kiri compose logs -f backend'
}

Write-Host 'goState: http://localhost:5173 | Admin: http://localhost:4001'
