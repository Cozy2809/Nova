$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

function Refresh-ToolPath {
  $candidates = @(
    (Join-Path $env:ProgramFiles 'nodejs'),
    (Join-Path $env:ProgramFiles 'Git\cmd'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Ollama')
  )
  foreach ($candidate in $candidates) {
    if ((Test-Path $candidate) -and (($env:Path -split ';') -notcontains $candidate)) {
      $env:Path = "$candidate;$env:Path"
    }
  }
}

function Install-WingetPackage([string]$Command, [string]$PackageId) {
  Refresh-ToolPath
  if (Get-Command $Command -ErrorAction SilentlyContinue) { return }
  if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
    throw @"
No se encontró $Command ni winget (la herramienta de Windows para instalar programas automáticamente).
Para continuar, instala App Installer desde Microsoft Store y vuelve a ejecutar setup.ps1.
Si no puedes usar Microsoft Store, instala manualmente estos programas desde sus páginas oficiales:
  Node.js LTS (Windows x64): https://nodejs.org/en/download
  Git para Windows: https://git-scm.com/download/win
  Ollama para Windows: https://ollama.com/download/windows
Después de instalarlos, cierra y vuelve a abrir PowerShell antes de ejecutar setup.ps1 otra vez.
"@
  }
  Write-Host "Instalando $PackageId mediante winget..." -ForegroundColor Cyan
  & winget.exe install --id $PackageId --exact --silent --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { throw "winget no pudo instalar $PackageId (código $LASTEXITCODE)." }
  Refresh-ToolPath
  if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) {
    throw "$PackageId se instaló, pero no se encontró $Command. Cierra y vuelve a abrir PowerShell."
  }
}

function Get-OllamaModels {
  try { return Invoke-RestMethod -Uri 'http://localhost:11434/api/tags' -TimeoutSec 4 } catch { return $null }
}

function Wait-Ollama {
  for ($i = 0; $i -lt 60; $i++) {
    $models = Get-OllamaModels
    if ($null -ne $models) { return $models }
    Start-Sleep -Seconds 1
  }
  throw 'Ollama no respondió en http://localhost:11434 después de 60 segundos.'
}

function Pull-DefaultModel {
  $model = 'qwen2.5:1.5b'
  $client = [System.Net.Http.HttpClient]::new()
  $client.Timeout = [TimeSpan]::FromHours(2)
  $request = [System.Net.Http.HttpRequestMessage]::new(
    [System.Net.Http.HttpMethod]::Post,
    'http://localhost:11434/api/pull'
  )
  $request.Content = [System.Net.Http.StringContent]::new(
    ('{"name":"' + $model + '","stream":true}'),
    [System.Text.Encoding]::UTF8,
    'application/json'
  )
  try {
    $response = $client.SendAsync($request, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
    if (-not $response.IsSuccessStatusCode) {
      throw "Ollama respondió HTTP $([int]$response.StatusCode) al descargar $model."
    }
    $reader = [System.IO.StreamReader]::new($response.Content.ReadAsStreamAsync().GetAwaiter().GetResult())
    try {
      while (-not $reader.EndOfStream) {
        $line = $reader.ReadLine()
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        $entry = $line | ConvertFrom-Json
        if ($entry.error) { throw "Ollama no pudo descargar $model`: $($entry.error)" }
        if ($entry.total -gt 0) {
          $percent = [Math]::Min(100, [Math]::Round(($entry.completed / $entry.total) * 100))
          Write-Progress -Activity "Descargando $model" -Status "$percent% · $($entry.status)" -PercentComplete $percent
        } else {
          Write-Progress -Activity "Descargando $model" -Status $entry.status
        }
      }
    } finally { $reader.Dispose() }
  } finally {
    $request.Dispose()
    $client.Dispose()
  }
  Write-Progress -Activity "Descargando $model" -Completed
}

try {
  if ($env:OS -ne 'Windows_NT') { throw 'Este instalador solo es compatible con Windows.' }
  Install-WingetPackage 'node.exe' 'OpenJS.NodeJS.LTS'
  $nodeVersion = [version]((& node.exe -p 'process.versions.node').Trim())
  if ($nodeVersion -lt [version]'20.0') {
    Write-Host "Node.js $nodeVersion es anterior a la versión 20; actualizando..." -ForegroundColor Yellow
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
      throw "La versión instalada de Node.js ($nodeVersion) es demasiado antigua. Instala Node.js LTS 20 o posterior desde https://nodejs.org/en/download y vuelve a ejecutar setup.ps1."
    }
    & winget.exe install --id OpenJS.NodeJS.LTS --exact --silent --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "winget no pudo actualizar Node.js (código $LASTEXITCODE)." }
    Refresh-ToolPath
    $nodeVersion = [version]((& node.exe -p 'process.versions.node').Trim())
    if ($nodeVersion -lt [version]'20.0') { throw 'Actualiza Node.js a la versión 20 o posterior y vuelve a ejecutar el instalador.' }
  }
  Install-WingetPackage 'git.exe' 'Git.Git'
  Install-WingetPackage 'ollama.exe' 'Ollama.Ollama'

  Write-Host 'Instalando dependencias de Nova y recompilando SQLite para Electron...' -ForegroundColor Cyan
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { throw "npm install falló (código $LASTEXITCODE). Revisa el error anterior." }

  $models = Get-OllamaModels
  if ($null -eq $models) {
    if (Get-Process -Name 'ollama' -ErrorAction SilentlyContinue) {
      Write-Host 'Ollama ya está iniciado; esperando a que responda...' -ForegroundColor Cyan
    } else {
      Write-Host 'Iniciando Ollama en segundo plano...' -ForegroundColor Cyan
      Start-Process -FilePath 'ollama.exe' -ArgumentList @('serve') -WindowStyle Hidden
    }
    $models = Wait-Ollama
  }
  if (-not $models.models -or $models.models.Count -eq 0) {
    Pull-DefaultModel
  } else {
    Write-Host "Ollama ya tiene $($models.models.Count) modelo(s); no se descargará otro automáticamente." -ForegroundColor Green
  }

  Write-Host 'Creando el instalador NSIS de Nova...' -ForegroundColor Cyan
  & npm.cmd run dist
  if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el instalador (código $LASTEXITCODE)." }
  $installer = Get-ChildItem (Join-Path $Root 'release') -Filter '*Setup*.exe' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $installer) { throw 'La compilación terminó, pero no se encontró el instalador NSIS en release.' }
  Write-Host "Abriendo $($installer.Name)..." -ForegroundColor Green
  Start-Process -FilePath $installer.FullName -Wait
} catch {
  Write-Error "No se pudo completar la instalación de Nova: $($_.Exception.Message)"
  exit 1
}
