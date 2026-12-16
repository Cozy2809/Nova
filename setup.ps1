$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $Root

try {
  if ($env:OS -ne 'Windows_NT') {
    throw 'Este script solo es compatible con Windows. Consulta el README para preparar Nova manualmente.'
  }

  $node = Get-Command 'node.exe' -ErrorAction SilentlyContinue
  if (-not $node) {
    throw 'No se encontró Node.js. Instala Node.js LTS desde https://nodejs.org/en/download y vuelve a abrir PowerShell.'
  }
  $nodeVersionText = (& $node.Source -p 'process.versions.node')
  if ($LASTEXITCODE -ne 0) {
    throw 'No se pudo comprobar la versión de Node.js.'
  }
  $nodeVersion = [version]$nodeVersionText.Trim()
  if ($nodeVersion.Major -lt 22) {
    throw "Nova requiere Node.js 22 o posterior; se encontró $nodeVersion. Instala Node.js LTS desde https://nodejs.org/en/download."
  }

  $npm = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
  if (-not $npm) {
    throw 'No se encontró npm. Reinstala Node.js LTS desde https://nodejs.org/en/download y vuelve a abrir PowerShell.'
  }

  $manifest = Get-Content -LiteralPath (Join-Path $Root 'package.json') -Raw | ConvertFrom-Json
  $lock = Get-Content -LiteralPath (Join-Path $Root 'package-lock.json') -Raw | ConvertFrom-Json
  $gitDependency = '^(git\+|ssh://|git@|github:)'
  foreach ($section in @('dependencies', 'devDependencies', 'optionalDependencies')) {
    $sectionObject = $manifest.$section
    if ($null -eq $sectionObject) { continue }
    foreach ($dependency in $sectionObject.PSObject.Properties) {
      if ([string]$dependency.Value -match $gitDependency) {
        throw "La dependencia $($dependency.Name) usa Git; se cancela para evitar clones y conexiones SSH."
      }
    }
  }
  foreach ($entry in $lock.packages.PSObject.Properties) {
    if ($entry.Value.resolved -and [string]$entry.Value.resolved -match $gitDependency) {
      throw "El lockfile contiene una dependencia Git en $($entry.Name); se cancela para evitar clones y conexiones SSH."
    }
  }

  Write-Host 'Instalando dependencias desde package-lock.json...' -ForegroundColor Cyan
  & $npm.Source 'ci' '--no-audit' '--no-fund'
  if ($LASTEXITCODE -ne 0) {
    throw "npm ci falló (código $LASTEXITCODE). Revisa el error anterior."
  }

  Write-Host 'Abriendo Nova en modo desarrollo...' -ForegroundColor Green
  & $npm.Source 'run' 'dev'
  if ($LASTEXITCODE -ne 0) {
    throw "npm run dev terminó con código $LASTEXITCODE."
  }
} catch {
  Write-Error "No se pudo preparar Nova: $($_.Exception.Message)"
  exit 1
}
