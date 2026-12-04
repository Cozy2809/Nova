# Nova

Nova es un asistente de escritorio para Windows con chat, voz opcional y herramientas para trabajar con el PC. Usa Ollama como proveedor de IA predeterminado y guarda la memoria y las preferencias en el equipo. La aplicación incluye una vista de escritorio propia; no sustituye el Explorador ni la barra de tareas de Windows.

## Qué puedes hacer

- **Hablar con Nova:** conversar por texto o voz, elegir el modelo y ajustar la personalidad, la voz y el rendimiento desde **Ajustes**. La configuración inicial permite elegir un perfil y descargar el modelo desde Ollama.
- **Usar Nova Desktop:** abrir **ESCRITORIO** para acceder a su espacio de trabajo, explorador, dock, ventanas y widgets. La integración con Windows se configura desde sus ajustes.
- **Pedir acciones del PC:** Nova ofrece operaciones acotadas con aplicaciones, archivos y funciones del sistema. Algunas acciones requieren confirmación; no es una terminal para ejecutar comandos arbitrarios.
- **Consultar documentos:** la biblioteca puede aportar documentos como contexto cuando haces preguntas relacionadas.
- **Conectar servicios opcionales:** búsqueda web mediante una clave de Brave, avisos móviles mediante ntfy, acceso desde el teléfono mediante el panel **MÓVIL** y envío de archivos con Croc. Cada servicio necesita su propia configuración y conexión.

La app móvil que acompaña al proyecto es una interfaz web para conectarse al Nova que está ejecutándose en el PC; no es una aplicación Android independiente. Para acceder desde el teléfono, configura Tailscale en ambos dispositivos y sigue las instrucciones del panel **MÓVIL**. Para usar el micrófono del teléfono se necesita HTTPS. No expongas el puerto del servicio mediante el router.

## Requisitos

- Windows 10/11 de 64 bits. Para crear el instalador desde el código fuente se necesitan Node.js 20 o posterior, Git y Ollama. **Node.js** es el programa que permite ejecutar las herramientas con las que se prepara Nova; no hace falta aprender a programar para instalarlo. El instalador de Nova incluye la aplicación, pero Ollama y un modelo de IA se instalan por separado.
- Ollama y un modelo disponible. Nova intenta iniciar Ollama al abrirse y puede descargar modelos desde **Ajustes → IA**. `qwen2.5:1.5b` es el modelo inicial ligero; puedes elegir otros perfiles.
- Python 3.10 o posterior y los paquetes de `requirements.txt` si quieres usar las funciones de voz.
- En Windows, Visual Studio Build Tools con herramientas de C++ puede ser necesario para compilar dependencias nativas durante la instalación. En Linux se requieren, entre otras, `build-essential`, `python3-dev`, `libportaudio2` y `libsndfile1`; varias funciones de integración descritas aquí son específicas de Windows y no se han verificado en Linux.

## Instalación y primer inicio

### Preparar el instalador en Windows

1. **Descarga el código de Nova.** En [el repositorio de Nova en GitHub](https://github.com/Cozy2809/Nova), pulsa **Code → Download ZIP**. Cuando termine la descarga, haz clic derecho en el ZIP, elige **Extraer todo** y guarda la carpeta en un lugar fácil de encontrar, como `Descargas\Nova`.
2. **Instala los programas necesarios.** Node.js ejecuta las herramientas que preparan Nova; Git ayuda a obtener componentes; Ollama ejecuta el modelo de inteligencia artificial en tu PC, al que Nova se conecta para responder en el chat.

   **Opción sencilla: winget.** Abre PowerShell desde el menú **Inicio** de Windows y ejecuta estos comandos:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS --exact
   winget install --id Git.Git --exact
   winget install --id Ollama.Ollama --exact
   ```

   Si PowerShell dice que no reconoce `winget`, instala **App Installer** desde Microsoft Store y vuelve a abrir PowerShell. Si no puedes usar Microsoft Store, sigue la instalación manual de abajo.

   **Instalación manual con PowerShell (sin winget).** Abre PowerShell desde el menú **Inicio** y ejecuta cada bloque por separado. Los archivos se descargan desde los sitios oficiales y se guardan en la carpeta temporal de Windows.

   Para instalar la versión LTS actual de Node.js (Windows de 64 bits), consulta primero la lista oficial y descarga su instalador MSI:

   ```powershell
   try {
     $nodeRelease = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -TimeoutSec 30 -UseBasicParsing -ErrorAction Stop |
       Where-Object { $_.lts -and $_.files -contains 'win-x64-msi' } |
       Select-Object -First 1
   } catch {
     throw "No se pudo consultar la lista oficial de versiones de Node.js. Comprueba tu conexión a Internet e inténtalo de nuevo. Detalle: $($_.Exception.Message)"
   }
   if (-not $nodeRelease) {
     throw 'La lista de Node.js no contiene una versión LTS con instalador MSI para Windows de 64 bits.'
   }
   $nodeVersion = $nodeRelease.version
   $nodeMsi = Join-Path $env:TEMP "node-$nodeVersion-x64.msi"
   $nodeUrl = "https://nodejs.org/dist/$nodeVersion/node-$nodeVersion-x64.msi"
   Write-Host "URL oficial del instalador de Node.js: $nodeUrl"
   try {
     Invoke-WebRequest -Uri $nodeUrl -OutFile $nodeMsi -TimeoutSec 300 -UseBasicParsing -ErrorAction Stop
   } catch {
     throw "Falló la descarga de Node.js. No ejecutes msiexec. Prueba la URL mostrada en un navegador; si también devuelve HTTP 400, usa la página oficial https://nodejs.org/en/download y selecciona LTS para Windows x64 (MSI). Detalle: $($_.Exception.Message)"
   }
   if (-not (Test-Path -LiteralPath $nodeMsi -PathType Leaf)) {
     throw "No se creó el instalador $nodeMsi. No ejecutes msiexec; descarga el MSI desde https://nodejs.org/en/download."
   }
   $nodeFile = Get-Item -LiteralPath $nodeMsi
   if ($nodeFile.Length -eq 0) {
     throw "El instalador descargado está vacío. No ejecutes msiexec; descarga el MSI desde https://nodejs.org/en/download."
   }
   $stream = [System.IO.File]::OpenRead($nodeMsi)
   try {
     $header = New-Object byte[] 8
     $bytesRead = $stream.Read($header, 0, $header.Length)
   } finally {
     $stream.Dispose()
   }
   $msiSignature = [byte[]](0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1)
   if ($bytesRead -ne 8 -or [BitConverter]::ToString($header) -ne [BitConverter]::ToString($msiSignature)) {
     throw "El archivo descargado no parece un MSI válido o está incompleto. No ejecutes msiexec; descarga el MSI desde https://nodejs.org/en/download."
   }
   Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$nodeMsi`"" -Verb RunAs -Wait
   ```

   Si la descarga da error (por ejemplo, HTTP 400), el bloque se detiene y no inicia el instalador. Prueba primero la URL impresa en el navegador; si también falla, puede ser un problema temporal o de la red. Como alternativa, abre la página oficial [nodejs.org/en/download](https://nodejs.org/en/download), elige la versión **LTS para Windows x64 (MSI)**, espera a que la descarga finalice y abre ese archivo desde el Explorador de archivos. No ejecutes un archivo vacío, incompleto o descargado desde otro sitio.

   Para Git, descarga el instalador de 64 bits del último lanzamiento oficial de Git for Windows:

   ```powershell
   $gitRelease = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' -TimeoutSec 30 -UseBasicParsing -ErrorAction Stop
   $gitAsset = $gitRelease.assets | Where-Object { $_.name -match '^Git-[0-9][0-9A-Za-z._-]*-64-bit\.exe$' } | Select-Object -First 1
   if (-not $gitAsset) { throw 'No se encontró el instalador de 64 bits en el último lanzamiento oficial de Git for Windows.' }
   if ($gitAsset.browser_download_url -notlike 'https://github.com/git-for-windows/git/releases/download/*') {
     throw 'La dirección del instalador de Git no pertenece al repositorio oficial; se canceló la descarga.'
   }
   $gitInstaller = Join-Path $env:TEMP 'Git-64-bit.exe'
   Invoke-WebRequest -Uri $gitAsset.browser_download_url -OutFile $gitInstaller -TimeoutSec 300 -UseBasicParsing -ErrorAction Stop
   Start-Process -FilePath $gitInstaller -Verb RunAs -Wait
   ```

   Para Ollama, descarga y ejecuta su instalador oficial:

   ```powershell
   $ollamaInstaller = Join-Path $env:TEMP 'OllamaSetup.exe'
   Invoke-WebRequest -Uri 'https://ollama.com/download/OllamaSetup.exe' -OutFile $ollamaInstaller -TimeoutSec 300 -UseBasicParsing -ErrorAction Stop
   Start-Process -FilePath $ollamaInstaller -Verb RunAs -Wait
   ```

   Windows puede mostrar una ventana de **Control de cuentas de usuario** para permitir la instalación. Comprueba que has descargado los instaladores de las direcciones oficiales anteriores y confirma el aviso. Sigue las opciones predeterminadas. Al terminar las instalaciones, cierra PowerShell y abre una ventana nueva para que Windows actualice las rutas de los programas.
3. **Comprueba que se instalaron.** En la nueva ventana de PowerShell, ejecuta:

   ```powershell
   node --version
   npm --version
   git --version
   ollama --version
   ```

   Cada comando debe mostrar una versión. Node.js debe ser la versión 20 o posterior. Si alguno no se reconoce, vuelve a abrir PowerShell; si sigue sin funcionar, repite la instalación de ese programa.
4. **Abre PowerShell en la carpeta de Nova.** En el Explorador de archivos, abre la carpeta extraída en el paso 1. Haz clic derecho en un espacio vacío y selecciona **Abrir en Terminal**. La ruta que muestra la ventana debe terminar en la carpeta que contiene `setup.ps1`. Los siguientes comandos se escriben en esa ventana, no en el navegador.
5. **Prepara e instala Nova.** Ejecuta cada línea en PowerShell:

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\setup.ps1
   ```

   La primera orden solo permite ejecutar el script en esta ventana de PowerShell; no cambia la política de forma permanente. Si winget está disponible, `setup.ps1` puede instalar los programas que falten. El script instala las dependencias de Nova, descarga `qwen2.5:1.5b` solo si Ollama no tiene modelos, genera el instalador y lo abre. El instalador crea accesos directos en el escritorio y el menú Inicio. Las descargas pueden tardar; mantén el PC conectado a Internet. Para instalar una versión ya preparada, usa el archivo `Nova Setup.exe` que te haya proporcionado quien distribuye Nova; no necesitas Node.js, Git ni el código fuente para usar esa versión. También puedes generar el instalador manualmente con `npm install` y `npm run dist`; el archivo `.exe` queda en `release`.

Para desarrollo, crea `.env` desde `.env.example` y ejecuta `npm run dev`. La instalación de npm recompila `better-sqlite3` para la versión interna de Electron. Si quieres que Nova escuche y hable, instala las dependencias de voz en un entorno virtual:

```powershell
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Si no necesitas voz, puedes omitir la creación del entorno virtual y la instalación de `requirements.txt`.

En el primer inicio, completa **Configuración inicial**. Si el modelo configurado no está instalado, Nova usa temporalmente el primer modelo compatible que encuentre; **Ajustes → IA** muestra el modelo efectivo y permite descargar o cambiar modelos sin reiniciar. Los controles para la voz están en **Ajustes → VOZ**.

## Configuración opcional

Normalmente puedes cambiar las preferencias desde la interfaz; `.env` se reserva para ajustes de integración:

- `BRAVE_SEARCH_API_KEY`: habilita la búsqueda web; las consultas usan el servicio de Brave.
- `NTFY_TOPIC`: tema propio para avisos móviles. ntfy.sh es público: el nombre del tema no cifra los mensajes; no envíes información sensible.
- `PIPER_BIN` y `PIPER_MODEL`: ubicación del motor y del modelo de voz si necesitas configurarlos manualmente.
- `PC_CONTROL=off`: desactiva las funciones de control del PC documentadas por esta opción.

No publiques `.env`, claves ni archivos personales. La memoria y las preferencias se guardan en el almacenamiento local de la aplicación. Algunas funciones opcionales sí se conectan a servicios externos: por ejemplo, Brave para búsqueda, ntfy para avisos y Croc para transferencias.

## Ayuda y límites

- Si el chat no responde, comprueba el estado del modelo efectivo en **Ajustes → IA** y descarga un modelo si no hay ninguno instalado.
- Si falla la voz, comprueba la instalación de `requirements.txt`, el micrófono seleccionado y las opciones de **Ajustes → VOZ**.
- Si el teléfono no conecta, deja Nova abierta, revisa el estado del panel **MÓVIL** y la conexión Tailscale. El micrófono del navegador requiere HTTPS.
- La disponibilidad de algunas integraciones depende de Windows y de servicios externos configurados por cada usuario. Esta guía describe el proyecto y sus controles, pero no certifica esos servicios en cada equipo.

## Documentación técnica

Para desarrollo e implementación, consulta [el contrato del agente](docs/CONTRATO-NOVA-AGENT.md), [la integración de Nova Agent](docs/NOVA_AGENT_INTEGRATION.md), [la preparación para Android](docs/NOVA_ANDROID.md) y [la auditoría técnica](docs/NOVA_AUDITORIA_Y_PLAN.md). Las guías de instalación de versiones anteriores se conservan, claramente marcadas como históricas, en [el archivo de actualizaciones](docs/historico/actualizaciones/ARCHIVO.md); no son instrucciones para instalar la versión actual.
