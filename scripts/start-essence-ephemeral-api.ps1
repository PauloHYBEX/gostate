param(
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-f]{40}$')] [string] $Commit
)

$ErrorActionPreference = 'Stop'
$runtime = Join-Path $env:LOCALAPPDATA 'GoState/essence-api-2127'
$site = Join-Path $runtime $Commit
$endpoint = 'http://localhost:51515/api/Account/Login'
$iis = Join-Path ${env:ProgramFiles(x86)} 'IIS Express/iisexpress.exe'
$relay = Join-Path $PSScriptRoot 'essence-kiri-relay.cjs'
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source

function Test-EssenceRevision {
    $headers = & curl.exe --noproxy '*' -s -o NUL -D - --max-time 4 $endpoint
    return ($LASTEXITCODE -eq 0 -and
        ($headers -match '^HTTP/1\.[01] (200|405)\b') -and
        ($headers -match "^X-GoState-Revision:\s*$Commit\s*$"))
}

if (!(Test-EssenceRevision)) {
    if (Get-NetTCPConnection -State Listen -LocalPort 51515 -ErrorAction SilentlyContinue) {
        throw 'A porta 51515 está ocupada e não respondeu com a revisão esperada do Essence.'
    }
    $config = Join-Path $site 'Web.config'
    if (!(Test-Path -LiteralPath (Join-Path $site 'bin/Now.Services.WebApi.FacilApp.dll')) -or
        !(Test-Path -LiteralPath $config) -or !(Test-Path -LiteralPath $iis)) {
        throw 'Prepare o site da revisão compilada e o IIS Express antes de iniciar a API.'
    }
    $settings = [xml](Get-Content -LiteralPath $config -Raw)
    $stamp = $settings.SelectSingleNode("/configuration/system.webServer/httpProtocol/customHeaders/add[@name='X-GoState-Revision']")
    if ($stamp.value -ne $Commit) { throw 'O site preparado não atesta a revisão solicitada.' }

    Start-Process -FilePath $iis -ArgumentList @("/path:`"$site`"", '/port:51515', '/systray:false') -WindowStyle Hidden |
        Out-Null
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if (Test-EssenceRevision) { break }
        Start-Sleep -Milliseconds 600
    }
    if (!(Test-EssenceRevision)) { throw 'O IIS Express não respondeu com a revisão esperada do Essence.' }
}

$hostAddress = & $node -e 'console.log(require(process.argv[1]).windowsWslAddress())' $relay
if ($LASTEXITCODE -ne 0) { throw 'Endereço do adaptador Windows do WSL indisponível.' }
$interfaceAddress = & wsl.exe -d kiri -- ip -4 -o addr show dev eth0
if ($LASTEXITCODE -ne 0 -or $interfaceAddress -notmatch 'inet ([0-9.]+)/') {
    throw 'Endereço da distribuição Kiri indisponível.'
}
$kiriAddress = $Matches[1]

$listener = Get-NetTCPConnection -State Listen -LocalAddress $hostAddress -LocalPort 51516 -ErrorAction SilentlyContinue
if ($listener) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
    if (!$process.CommandLine.Contains($relay)) { throw 'A porta 51516 está ocupada por outro processo.' }
    if (!$process.CommandLine.EndsWith(" $kiriAddress")) {
        Stop-Process -Id $listener.OwningProcess
        $listener = $null
    }
}
if (!$listener) {
    Start-Process -FilePath $node -ArgumentList @("`"$relay`"", $kiriAddress) -WindowStyle Hidden |
        Out-Null
    for ($attempt = 0; $attempt -lt 10; $attempt++) {
        $listener = Get-NetTCPConnection -State Listen -LocalAddress $hostAddress -LocalPort 51516 -ErrorAction SilentlyContinue
        if ($listener) { break }
        Start-Sleep -Milliseconds 300
    }
    if (!$listener) { throw 'A ponte Windows–Kiri não iniciou.' }
}

Write-Output 'API Essence em localhost:51515 e ponte Kiri prontas.'
