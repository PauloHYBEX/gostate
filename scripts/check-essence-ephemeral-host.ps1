param(
    [Parameter(Mandatory)] [string] $FrontendRepository,
    [Parameter(Mandatory)] [string] $BackendRepository,
    [Parameter(Mandatory)] [string] $FrontendRef,
    [Parameter(Mandatory)] [string] $BackendRef
)

$ErrorActionPreference = 'Stop'
function Resolve-GitCommit([string] $Repository, [string] $Ref) {
    if ($Ref -notmatch '^refs/(heads|remotes/origin)/[A-Za-z0-9_][A-Za-z0-9_./-]*$') {
        throw 'Informe uma referência local completa, como refs/remotes/origin/master.'
    }
    $resolvedRepository = (Resolve-Path -LiteralPath $Repository).Path
    $commit = & git -C $resolvedRepository rev-parse --verify --end-of-options "$Ref^{commit}"
    if ($LASTEXITCODE -ne 0 -or $commit -notmatch '^[0-9a-f]{40}$') {
        throw "Referência indisponível no repositório local: $Ref"
    }
    return @{ ref = $Ref; commit = $commit }
}

$kiriCli = Join-Path $env:LOCALAPPDATA 'Kiri/bin/docker.exe'
$kiriOS = if (Test-Path -LiteralPath $kiriCli) {
    & $kiriCli --context kiri info --format '{{.OSType}}'
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível consultar o contexto Kiri.' }
} else { 'indisponível' }
$vsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$msbuild = if (Test-Path -LiteralPath $vsWhere) {
    & $vsWhere -latest -products '*' -requires Microsoft.Component.MSBuild -find 'MSBuild/**/Bin/MSBuild.exe' |
        Select-Object -First 1
}
$iis = Join-Path $env:ProgramFiles 'IIS Express/iisexpress.exe'

[ordered]@{
    profile = @{
        recipe = 'essence-windows-kiri-v1'
        frontend = Resolve-GitCommit $FrontendRepository $FrontendRef
        backend = Resolve-GitCommit $BackendRepository $BackendRef
        seedAlias = $null
    }
    host = @{
        kiriEngineOS = $kiriOS
        msbuildAvailable = [bool]$msbuild
        iisExpressAvailable = Test-Path -LiteralPath $iis
        seedVerified = $false
    }
} | ConvertTo-Json -Depth 5
