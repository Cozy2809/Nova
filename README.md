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
2. **Instala Node.js.** Node.js es el programa que ejecuta las herramientas necesarias para preparar Nova; no tienes que aprender a programar. Abre PowerShell desde el menú **Inicio** de Windows y ejecuta:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS --exact
   ```

   Si PowerShell dice que no reconoce `winget`, instala **App Installer** desde Microsoft Store y vuelve a abrir PowerShell. También puedes descargar la versión **LTS para Windows de 64 bits** directamente desde [nodejs.org](https://nodejs.org/en/download) y ejecutar el instalador con las opciones predeterminadas. Al terminar, cierra las ventanas de PowerShell o Terminal que tengas abiertas y abre una nueva.
3. **Comprueba Node.js.** En la nueva ventana de PowerShell, escribe estos comandos, uno por uno, y pulsa Enter después de cada uno:

   ```powershell
   node --version
   npm --version
   ```

   Si ambos muestran una versión, están instalados. La versión de Node.js debe ser `v20` o superior; si es menor, instala la versión LTS actual. Si Windows dice que no reconoce `node` o `npm`, cierra y vuelve a abrir PowerShell. Si aún no funciona, instala Node.js desde el enlace oficial anterior.
4. **Instala Ollama.** Ollama es el programa que ejecuta el modelo de inteligencia artificial en tu propio PC; Nova se comunica con él para responder en el chat. En PowerShell ejecuta:

   ```powershell
   winget install --id Ollama.Ollama --exact
   ```

   Si PowerShell dice que no reconoce `winget`, instala **App Installer** desde Microsoft Store o descarga Ollama desde [ollama.com/download/windows](https://ollama.com/download/windows) y ejecuta el instalador. Cuando termine, cierra y vuelve a abrir PowerShell.
5. **Comprueba Ollama.** En la nueva ventana de PowerShell, ejecuta:

   ```powershell
   ollama --version
   ```

   Debe aparecer un número de versión. Si Windows dice que no reconoce `ollama`, vuelve a abrir PowerShell; si aún no funciona, instala Ollama desde el enlace oficial anterior. No es necesario descargar un modelo ahora: `setup.ps1` comprobará si ya hay uno y, si falta, descargará el modelo ligero inicial `qwen2.5:1.5b`.
6. **Comprueba Git.** Git es una herramienta que el proceso de preparación puede necesitar para descargar componentes. Si está instalado, puedes verificarlo con `git --version`. Si no aparece un número de versión, instala [Git para Windows](https://git-scm.com/download/win) con las opciones predeterminadas y vuelve a abrir PowerShell.
7. **Abre PowerShell en la carpeta de Nova.** En el Explorador de archivos, abre la carpeta extraída en el paso 1. Haz clic derecho en un espacio vacío y selecciona **Abrir en Terminal**. La ruta que muestra la ventana debe terminar en la carpeta que contiene `setup.ps1`. Los siguientes comandos se escriben en esa ventana, no en el navegador.
8. **Prepara e instala Nova.** Ejecuta cada línea en PowerShell:

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\setup.ps1
   ```

   Si Windows tiene **winget** (la herramienta integrada para instalar programas automáticamente), el script puede instalar Node.js, Git u Ollama si todavía faltan. Si winget no está disponible, instala manualmente los requisitos siguiendo los pasos anteriores; también puedes obtener **App Installer** desde Microsoft Store para instalar winget. Luego cierra y vuelve a abrir PowerShell y ejecuta de nuevo `.\setup.ps1`.

Después, el script instala las dependencias de Nova, descarga `qwen2.5:1.5b` solo si Ollama no tiene modelos, genera el instalador y lo abre. El instalador crea accesos directos en el escritorio y el menú Inicio. La descarga de las herramientas y del modelo puede tardar; mantén el PC conectado a Internet. Para instalar una versión ya preparada, usa el archivo `Nova Setup.exe` que te haya proporcionado quien distribuye Nova; no necesitas Node.js, Git ni el código fuente para usar esa versión. También puedes generar el instalador manualmente con `npm install` y `npm run dist`; el archivo `.exe` queda en `release`.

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
