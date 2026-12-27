# Instalar app-llama sin firma

Los instaladores de app-llama se publican **sin firma de pago** mientras no haya certificados: en macOS llevan firma ad hoc (sin notarizar) y en Windows no llevan firma. Por eso el sistema operativo muestra avisos la primera vez. Esta guía explica cómo superarlos de forma segura.

Antes de nada, [verifica la descarga](#verificar-la-descarga): los avisos del sistema solo tienen sentido si el fichero es el que publicó el proyecto.

## macOS

Descarga el `.dmg` de la release (es universal: sirve para Apple Silicon y para Intel), ábrelo y arrastra `app-llama` a la carpeta Aplicaciones. Requiere macOS 13.3 o posterior.

Al abrir la app por primera vez, Gatekeeper la bloqueará porque no está notarizada. El procedimiento depende de la versión de macOS.

### macOS 14 o anterior

1. En Aplicaciones, haz clic derecho (o Control + clic) sobre `app-llama` y elige **Abrir**.
2. En el aviso, pulsa **Abrir** de nuevo. macOS recordará la excepción y las siguientes veces se abre con doble clic.

### macOS 15 o posterior

Desde macOS 15 el clic derecho > Abrir ya no basta para saltarse el aviso.

1. Intenta abrir `app-llama` con doble clic. macOS lo bloqueará.
2. Abre Ajustes del Sistema > **Privacidad y seguridad** y baja hasta la sección de seguridad. Allí aparecerá un aviso sobre `app-llama` con el botón **Abrir igualmente**.
3. Pulsa **Abrir igualmente** y confirma con tu contraseña o Touch ID.

La ubicación exacta de los ajustes puede variar entre versiones de macOS; si no la encuentras, busca "Privacidad y seguridad" en el buscador de Ajustes del Sistema.

### Alternativa por terminal

Si prefieres quitar la marca de cuarentena que macOS añade a las descargas:

```
xattr -dr com.apple.quarantine "/Applications/app-llama.app"
```

**Advertencia de seguridad:** esta orden desactiva la comprobación de Gatekeeper para esa aplicación. Úsala solo con una descarga cuyo SHA256 hayas [verificado](#verificar-la-descarga) y que provenga de la release oficial del proyecto. Nunca la ejecutes sobre una app de origen dudoso.

### "app-llama está dañada y no puede abrirse"

Este mensaje no significa que el fichero esté corrupto. Es la forma en que Gatekeeper rechaza una app descargada que no está notarizada, sobre todo cuando se copió o descargó de forma que conserva la marca de cuarentena. Primero verifica el SHA256: si coincide, el fichero es el correcto y la única salida es la [orden `xattr`](#alternativa-por-terminal), porque con este aviso Privacidad y seguridad no ofrece **Abrir igualmente**. Si no coincide, descarga de nuevo y no instales ese fichero.

## Windows

Hay dos instaladores en cada release:

- **`app-llama_<versión>_x64-setup.exe`** (NSIS): recomendado. Instala para el usuario actual y no pide permisos de administrador.
- **`app-llama_<versión>_x64_en-US.msi`**: pensado para despliegues gestionados. Requiere permisos de administrador.

Si dudas, usa el `-setup.exe`.

### SmartScreen

Al ejecutar un instalador sin firma, Windows puede mostrar "Windows protegió su PC". Para continuar:

1. Pulsa **Más información**.
2. Pulsa **Ejecutar de todas formas**.

Hacerlo solo con un instalador cuyo SHA256 hayas [verificado](#verificar-la-descarga).

### Smart App Control

En algunos equipos con Windows 11, Smart App Control puede bloquear directamente un instalador sin firma, sin ofrecer ninguna opción para omitir el bloqueo. Si te ocurre:

- Smart App Control se configura en Seguridad de Windows, dentro de Control de aplicaciones y del explorador. No se puede activar y desactivar a voluntad: según la versión de Windows, una vez desactivado puede no ser posible volver a activarlo sin reinstalar o restablecer el sistema.
- **Advertencia de seguridad:** desactivar Smart App Control reduce la protección del equipo frente a programas no reconocidos, y no solo para app-llama. Hazlo solo si entiendes las consecuencias y has verificado la descarga. Si no quieres asumirlo, no instales la app hasta que haya una versión firmada.

## Verificar la descarga

Cada release incluye `SHA256SUMS.txt`, con una línea `<hash>  <fichero>` por instalador. Descárgalo en la misma carpeta que el instalador.

**macOS** (Terminal, en la carpeta de descargas):

```
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
```

`--ignore-missing` evita errores por los instaladores de otras plataformas que no hayas descargado. Debe imprimir `OK` para tu fichero.

**Windows** (PowerShell, en la carpeta de descargas):

```
Get-FileHash .\app-llama_<versión>_x64-setup.exe -Algorithm SHA256
```

Compara el hash mostrado con la línea del mismo fichero en `SHA256SUMS.txt`. Si usas Git Bash, también sirve `sha256sum -c SHA256SUMS.txt --ignore-missing`.

Si el hash no coincide, no instales el fichero: descárgalo de nuevo de la release oficial.
