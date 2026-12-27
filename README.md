<p align="center">
  <img src="assets/icon/app-icon.svg" alt="Icono de app-llama" width="128" height="128">
</p>

<h1 align="center">app-llama</h1>

<p align="center">Descarga modelos de inteligencia artificial de Hugging Face y ejecútalos en tu propio equipo.</p>

<p align="center">
  <a href="https://github.com/devlitus/app-llama/releases/latest"><img src="https://img.shields.io/github/v/release/devlitus/app-llama?label=versi%C3%B3n" alt="Versión más reciente"></a>
  <a href="https://github.com/devlitus/app-llama/releases"><img src="https://img.shields.io/github/downloads/devlitus/app-llama/total?label=descargas" alt="Número de descargas"></a>
  <a href="https://github.com/devlitus/app-llama/releases/latest"><img src="https://img.shields.io/badge/plataforma-Windows%20x64-0078D4" alt="Plataforma: Windows x64"></a>
  <a href="https://github.com/devlitus/app-llama/actions/workflows/ci.yml"><img src="https://github.com/devlitus/app-llama/actions/workflows/ci.yml/badge.svg?branch=main" alt="Estado de las comprobaciones automáticas"></a>
</p>

## Descargar

**[Descargar la última versión para Windows](https://github.com/devlitus/app-llama/releases/latest)**

Hoy app-llama está disponible para Windows de 64 bits (x64). En esa página encontrarás dos instaladores:

- El que termina en `-setup.exe` es el **recomendado**: no pide permisos de administrador.
- El que termina en `.msi` está pensado para despliegues gestionados (cuando un equipo de informática lo instala en varios ordenadores) y requiere permisos de administrador.

El instalador no está firmado (no lleva un certificado que identifique a quien lo publica), así que Windows puede mostrar un aviso de SmartScreen, su filtro de protección. Antes de saltarte el aviso, [verifica la descarga](docs/instalacion-sin-firma.md#verificar-la-descarga) para asegurarte de que es el fichero original. Después:

1. Pulsa **Más información**.
2. Pulsa **Ejecutar de todas formas**.

Tienes más detalles en la [guía de instalación](docs/instalacion-sin-firma.md#windows).

## Qué puedes hacer

- **Explorar:** buscar modelos que quepan en tu equipo y ver qué versión de cada uno se recomienda.
- **Descargas:** seguir el progreso, pausar y reanudar.
- **Biblioteca:** ver tus modelos, importar uno que ya tengas, abrir su carpeta o borrarlo.
- **Ejecutar:** ajustar el modelo, iniciarlo y pararlo, y copiar la dirección para usarlo desde otras aplicaciones compatibles con OpenAI.
- **Ajustes:** instalar llama.cpp (el motor que hace funcionar los modelos), guardar tu token de Hugging Face y elegir la carpeta de modelos.

## Primeros pasos

1. Instala app-llama y ábrela.
2. En **Ajustes > llama.cpp**, pulsa **Instalar**.
3. En **Explorar**, elige un modelo y pulsa **Descargar**.
4. Cuando termine la descarga, ve a **Ejecutar**, elige el modelo y pulsa **Iniciar**.
5. Copia la dirección que aparece y pégala en la otra aplicación.

Algunos modelos exigen aceptar sus condiciones en su página de Hugging Face y un token (una clave personal que se crea en tu cuenta). Guárdalo en **Ajustes > Hugging Face**.

## ¿Algún problema?

Cuéntalo en la [página de incidencias](https://github.com/devlitus/app-llama/issues). Indica:

- La versión de la app (la verás en **Ajustes > Acerca de**).
- Qué estabas haciendo.
- Qué ocurrió.

## Licencia

app-llama se distribuye con la [licencia MIT](LICENSE).
