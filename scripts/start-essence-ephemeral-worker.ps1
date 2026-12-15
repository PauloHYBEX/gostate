$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$worker = Join-Path $PSScriptRoot 'essence-ephemeral-worker.cjs'
$node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$runtime = Join-Path $env:LOCALAPPDATA 'GoState/essence-ephemeral-worker'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null

$pidFile = Join-Path $runtime 'worker.pid'
if (Test-Path -LiteralPath $pidFile) {
    $recorded = Get-Content -LiteralPath $pidFile -Raw
    if ($recorded -match '^\d+\s*$') {
        $processId = [int]$recorded
        $existing = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
        if ($existing -and $existing.CommandLine -and $existing.CommandLine.Contains($worker) -and $existing.CommandLine.Contains('--watch')) {
            Write-Output "Trabalhador efêmero já está em execução (PID $processId)."
            return
        }
    }
}

$start = @{
    FilePath = $node
    ArgumentList = ('"{0}" --watch' -f $worker)
    WorkingDirectory = $project
    WindowStyle = 'Hidden'
    PassThru = $true
    RedirectStandardOutput = (Join-Path $runtime 'worker.log')
    RedirectStandardError = (Join-Path $runtime 'worker-errors.log')
}
$process = Start-Process @start
Set-Content -LiteralPath $pidFile -Value $process.Id
Write-Output "Trabalhador efêmero iniciado (PID $($process.Id))."
