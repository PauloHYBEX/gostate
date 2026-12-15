param(
    [Parameter(Mandatory)] [string] $Checkout,
    [Parameter(Mandatory)] [ValidatePattern('^[0-9a-f]{40}$')] [string] $Commit
)

$ErrorActionPreference = 'Stop'
$checkoutPath = (Resolve-Path -LiteralPath $Checkout).Path
$head = & git -C $checkoutPath rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or $head -ne $Commit) { throw 'O checkout não corresponde à revisão solicitada.' }
$changes = & git -C $checkoutPath status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Use um checkout isolado com arquivos rastreados íntegros.' }

$source = Join-Path $checkoutPath 'Now.Services.WebApi.FacilApp'
$site = Join-Path $env:LOCALAPPDATA "GoState/essence-api-2127/$Commit"
$assembly = 'bin/Now.Services.WebApi.FacilApp.dll'
if (!(Test-Path -LiteralPath (Join-Path $source $assembly))) { throw 'Compile a API na revisão solicitada antes de preparar o site.' }
New-Item -ItemType Directory -Force -Path $site | Out-Null
$config = Join-Path $site 'Web.config'
if (Test-Path -LiteralPath $config) {
    $existing = [xml](Get-Content -LiteralPath $config -Raw)
    $existingStamp = $existing.SelectSingleNode("/configuration/system.webServer/httpProtocol/customHeaders/add[@name='X-GoState-Revision']")
    if ($existingStamp.value -eq $Commit -and
        (Get-FileHash -LiteralPath (Join-Path $source $assembly)).Hash -eq
        (Get-FileHash -LiteralPath (Join-Path $site $assembly)).Hash) {
        Write-Output 'Site da revisão já preparado.'
        return
    }
    throw 'A revisão já tem um site preparado com outro conteúdo. Preserve o site em uso antes de reconfigurá-lo.'
}

& robocopy $source $site /E /XD obj .vs /XF *.csproj *.user /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -gt 7) { throw "Falha ao copiar o site compilado (robocopy $LASTEXITCODE)." }
if ((Get-FileHash -LiteralPath (Join-Path $source $assembly)).Hash -ne
    (Get-FileHash -LiteralPath (Join-Path $site $assembly)).Hash) { throw 'A cópia do binário não confere.' }

$settings = [xml](Get-Content -LiteralPath $config -Raw)
$section = $settings.SelectSingleNode('/configuration/system.webServer')
$parent = $section
foreach ($name in @('httpProtocol', 'customHeaders')) {
    $child = $parent.SelectSingleNode($name)
    if (!$child) { $child = $parent.AppendChild($settings.CreateElement($name)) }
    $parent = $child
}
$stamp = $parent.SelectSingleNode("add[@name='X-GoState-Revision']")
if (!$stamp) { $stamp = $parent.AppendChild($settings.CreateElement('add')) }
$stamp.SetAttribute('name', 'X-GoState-Revision')
$stamp.SetAttribute('value', $Commit)
$settings.Save($config)
Write-Output "Site preparado para IIS Express na revisão $Commit."
