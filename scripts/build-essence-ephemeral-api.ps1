param(
    [Parameter(Mandatory)] [string] $Checkout,
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-fA-F]{40}$')] [string] $Commit
)

$ErrorActionPreference = 'Stop'
$checkoutPath = (Resolve-Path -LiteralPath $Checkout).Path
$resolvedCommit = & git -C $checkoutPath rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or $resolvedCommit -ne $Commit) {
    throw 'O checkout da API não corresponde ao commit solicitado.'
}
$trackedChanges = & git -C $checkoutPath status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $trackedChanges) { throw 'Use um checkout isolado sem alterações nos arquivos rastreados.' }

$buildRoot = Join-Path $env:LOCALAPPDATA 'GoState/essence-build/net47'
$targetRoot = Join-Path $buildRoot 'refs/build'
$frameworkDir = Join-Path $targetRoot '.NETFramework'
New-Item -ItemType Directory -Force -Path $frameworkDir | Out-Null

function Ensure-ReferenceAssemblies([string] $PackageSuffix, [string] $Framework) {
    $destination = Join-Path $frameworkDir $Framework
    if (Test-Path -LiteralPath (Join-Path $destination 'mscorlib.dll')) { return }
    $package = "microsoft.netframework.referenceassemblies.$PackageSuffix"
    $version = '1.0.3'
    $archive = Join-Path $buildRoot "$package.$version.nupkg"
    $extraction = Join-Path $buildRoot "download-$PackageSuffix"
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/$package/$version/$package.$version.nupkg" -OutFile $archive -TimeoutSec 90
    [System.IO.Compression.ZipFile]::ExtractToDirectory($archive, $extraction, $true)
    Copy-Item -LiteralPath (Join-Path $extraction "build/.NETFramework/$Framework") -Destination $frameworkDir -Recurse -Force
    if (!(Test-Path -LiteralPath (Join-Path $destination 'mscorlib.dll'))) { throw "Assemblies de referência $Framework não encontrados." }
}

Ensure-ReferenceAssemblies 'net47' 'v4.7'
Ensure-ReferenceAssemblies 'net461' 'v4.6.1'

$vsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
if (!(Test-Path -LiteralPath $vsWhere)) { throw 'MSBuild do Visual Studio não encontrado.' }
$msbuild = & $vsWhere -latest -products '*' -requires Microsoft.Component.MSBuild -find 'MSBuild/**/Bin/MSBuild.exe' | Select-Object -First 1
if (!$msbuild) { throw 'MSBuild do Visual Studio não encontrado.' }

$solutionDir = $checkoutPath.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
$fallback = Join-Path ${env:ProgramFiles(x86)} 'Reference Assemblies/Microsoft/Framework'
$apiProject = Join-Path $checkoutPath 'Now.Services.WebApi.FacilApp/Now.Services.WebApi.FacilApp.csproj'
$rankProject = Join-Path $checkoutPath 'Now.Application.Nuvem.Rnk/Now.Application.Nuvem.Rnk.csproj'
$common = @("/p:SolutionDir=$solutionDir", "/p:TargetFrameworkRootPath=$targetRoot", '/nologo', '/nr:false', '/clp:ErrorsOnly')

Push-Location -LiteralPath $checkoutPath
try {
    & $msbuild $apiProject /t:Restore /p:RestorePackagesConfig=true '/p:RestoreSources=https://api.nuget.org/v3/index.json' /m:2 @common
    if ($LASTEXITCODE -ne 0) { throw 'A restauração de pacotes da API falhou.' }

    $compile = @('/t:Build', '/p:Configuration=Debug', "/p:TargetFrameworkFallbackSearchPaths=$fallback", '/m:1') + $common
    foreach ($project in @($rankProject, $apiProject)) {
        & $msbuild $project @compile
        if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar $(Split-Path -Leaf $project)." }
    }

    $binary = Get-Item -LiteralPath (Join-Path $checkoutPath 'Now.Services.WebApi.FacilApp/bin/Now.Services.WebApi.FacilApp.dll')
    [ordered]@{
        commit = $resolvedCommit
        binary = $binary.Name
        sha256 = (Get-FileHash -LiteralPath $binary.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        sizeBytes = $binary.Length
    } | ConvertTo-Json
} finally {
    Pop-Location
}
