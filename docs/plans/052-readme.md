# 052 — README para usuarios

- **Tipo:** chore (documentación)
- **Estado:** hecho (aprobado el 2026-12-27)
- **Rama:** chore/052-readme
- **Fase del roadmap:** 7. Empaquetado, posterior al MVP ([docs/MVP.md](../MVP.md)). No toca la app.

## Objetivo

Quien llegue al repositorio entiende en unos segundos qué hace app-llama y descarga la última versión para Windows sin buscarla. El README no necesita cambios en cada release. Además, el proyecto pasa a tener licencia MIT, que permite usarlo, modificarlo y redistribuirlo.

## Contexto

- **No hay `README.md` ni `LICENSE`.** El repo `devlitus/app-llama` es público. Su descripción y sus topics ya están rellenados (P3).
- **Licencia en los manifiestos:** `Cargo.toml:9` tiene `license = ""`, que heredan `crates/core` y `src-tauri` con `license.workspace = true`. `ui/package.json` no tiene el campo. Ningún script ni test del proyecto fija ese valor: `check-bundle` no lo mira y `set-version` solo cambia la línea `version`.
- **Licencia en Tauri:** no se toca `src-tauri/tauri.conf.json`. Según la [referencia de configuración](https://v2.tauri.app/reference/config/), si falta `bundle.license` se usa la de Cargo. El titular ya consta en `bundle.copyright` («© 2026 Llamaforja»). `bundle.licenseFile` no se añade, porque incluiría el fichero en los instaladores y no se ha pedido.
- **Releases:** la última es v0.10.3 (comprobado el 2026-12-27), con `-setup.exe`, `.msi` y `SHA256SUMS.txt`, solo para Windows x64 y sin firma. Se publican versiones a menudo y el nombre de los ficheros incluye la versión, así que el README enlaza a `https://github.com/devlitus/app-llama/releases/latest` y describe los ficheros por su terminación.
- **macOS y Linux:** la última release no tiene `.dmg` y Linux aún no existe. El README no los nombra.
- **Guía de instalación:** [docs/instalacion-sin-firma.md](../instalacion-sin-firma.md) ya explica los instaladores, SmartScreen, Smart App Control y la verificación SHA256. El README resume lo mínimo y enlaza.
- **Secciones de la app** (`ui/src/lib/navigation.ts`): Explorar, Descargas, Biblioteca, Ejecutar y Ajustes. El chat se retiró en el plan 039.
- **Badges** (imágenes con un dato que se actualiza solo). Las cuatro URL respondieron bien el 2026-12-27:

  | Badge | Imagen | Enlaza a |
  |---|---|---|
  | Versión | `https://img.shields.io/github/v/release/devlitus/app-llama?label=versi%C3%B3n` | `releases/latest` |
  | Descargas | `https://img.shields.io/github/downloads/devlitus/app-llama/total?label=descargas` | `releases` |
  | Plataforma (estático) | `https://img.shields.io/badge/plataforma-Windows%20x64-0078D4` | `releases/latest` |
  | CI | `https://github.com/devlitus/app-llama/actions/workflows/ci.yml/badge.svg?branch=main` | `actions/workflows/ci.yml` |

- **Quality gate:** no valida enlaces ni el contenido de Markdown fuera de la memoria. Ningún script lee el README real.

## Criterios de aceptación

- **CA1** — Dado el README, cuando se lee de arriba abajo, entonces aparecen en este orden: icono (`assets/icon/app-icon.svg`), nombre, una frase sobre qué hace la app, los cuatro badges de la tabla y, como primera sección, «Descargar».
- **CA2** — Dada la sección «Descargar», cuando un usuario la lee, entonces encuentra un enlace destacado a `releases/latest`, la recomendación del `-setup.exe` (sin permisos de administrador) frente al `.msi` (despliegues gestionados, con permisos de administrador), los dos pasos de SmartScreen («Más información» y «Ejecutar de todas formas») y enlaces a la guía y a su apartado de verificación.
- **CA3** — Dado que se publica una versión nueva, cuando se abre el README sin editarlo, entonces sigue siendo correcto: `grep -nE '[0-9]+\.[0-9]+\.[0-9]+' README.md` no devuelve nada.
- **CA4** — Dado el README, cuando se ejecuta `grep -niwE 'rust|tauri|svelte|cargo|npm|compilar|arquitectura|contribuir|chat|linux|macos|dmg' README.md`, entonces no devuelve nada.
- **CA5** — Dadas las funciones y los botones que cita el README, cuando se comparan con `ui/src/`, entonces todos existen y los nombres coinciden con los de la app.
- **CA6** — Dado cada enlace e imagen del README, cuando se comprueba, entonces las rutas relativas y las anclas existen en el repo, y las URL externas responden sin error.
- **CA7** — Dada la rama publicada, cuando se abre el README en GitHub en tema claro y oscuro, entonces se ven el icono y los cuatro badges con valor, sin «not found», «invalid» ni imagen rota.
- **CA8** — Dado el repo, cuando se abre `LICENSE`, entonces contiene el texto estándar de MIT sin cambios, con la línea `Copyright (c) 2026 Llamaforja`, y el README acaba con una sección «Licencia» que enlaza a ese fichero.
- **CA9** — Dados los manifiestos, cuando se consulta su licencia, entonces `cargo metadata --no-deps --format-version 1 --locked` da `"license":"MIT"` en los dos crates, y `ui/package.json` y la entrada raíz (`packages[""]`) de `ui/package-lock.json` tienen `"license": "MIT"`.

## Tareas

### T1 — Crear el README
- **Ficheros/módulos:** `README.md` (nuevo, en la raíz). Ningún otro, aparte de este plan y la memoria.
- **Depende de:** —
- **Cubre:** CA1–CA7
- **Subtareas:**
  - [x] T1.1 Cabecera centrada: icono de unos 128 px con texto alternativo, `app-llama`, la frase y los cuatro badges enlazados. Frase de partida, basada en «Acerca de»: «Descarga modelos de inteligencia artificial de Hugging Face y ejecútalos en tu propio equipo».
  - [x] T1.2 «Descargar», según CA2. Aclara que hoy está disponible para Windows de 64 bits (x64) y que el aviso aparece porque el instalador no está firmado. Pide verificar la descarga antes de saltarse el aviso.
  - [x] T1.3 «Qué puedes hacer», una línea por sección:
    - **Explorar:** buscar modelos que quepan en tu equipo y ver qué versión de cada uno se recomienda. (Corregido en la revisión del ciclo 1: la app recomienda una versión de cada modelo, no un modelo.)
    - **Descargas:** seguir el progreso, pausar y reanudar.
    - **Biblioteca:** ver tus modelos, importar uno que ya tengas, abrir su carpeta o borrarlo.
    - **Ejecutar:** ajustar el modelo, iniciarlo y pararlo, y copiar la dirección para usarlo desde otras aplicaciones compatibles con OpenAI.
    - **Ajustes:** instalar el motor llama.cpp, guardar el token de Hugging Face y elegir la carpeta de modelos.
  - [x] T1.4 «Primeros pasos»: (1) instalar y abrir la app; (2) en Ajustes > llama.cpp, pulsar «Instalar»; (3) en Explorar, elegir un modelo y pulsar «Descargar»; (4) en Ejecutar, elegirlo y pulsar «Iniciar»; (5) copiar la dirección en la otra aplicación. Añade que algunos modelos piden un token de Hugging Face.
  - [x] T1.5 «¿Algún problema?»: enlace a `https://github.com/devlitus/app-llama/issues`. Pide la versión de la app (Ajustes > Acerca de), qué se estaba haciendo y qué ocurrió.
  - [x] T1.6 Pasar las comprobaciones de abajo y `node scripts/quality-gate.mjs`.
- **Tests unitarios:** ninguno. No hay lógica que probar: un test que buscara frases del README solo repetiría su texto, y comprobar las URL necesita red, que R3 prohíbe. Al aprobar el plan se acepta esta excepción a R4, como en el plan 043.
- **Comprobaciones del developer, que repite el reviewer:**

  | Comprobación | Cómo | Resultado esperado |
  |---|---|---|
  | Sin versión fija | `grep` de CA3 | Sin salida |
  | Sin parte técnica ni plataformas no disponibles | `grep` de CA4 | Sin salida |
  | Rutas relativas y anclas | Abrir cada destino; cada ancla corresponde a un título de la guía | Todas existen |
  | URL externas e imágenes | `curl -sSL -o /dev/null -w '%{http_code}' <url>` por cada una | 200 |
  | Valor de los badges | `curl -sSL <imagen>` y leer el texto del SVG | Versión, número, «Windows x64» y estado de la CI |
  | Botones y funciones | Buscar cada nombre en `ui/src/` | Coinciden |

- **Comprobación del orchestrator tras el push:** CA7 en la página de la rama en GitHub, antes de fusionar. Desde ahí se pulsa «Descargar» y se confirma que abre la última release con los dos instaladores.
- **Commit:** `docs: añade el README para usuarios`. El tipo `docs` no publica versión (R9).

### T2 — Licencia MIT
- **Ficheros/módulos:** `LICENSE` (nuevo, en la raíz), `Cargo.toml`, `ui/package.json`, `ui/package-lock.json` y `README.md`.
- **Depende de:** T1
- **Cubre:** CA8, CA9 (y mantiene CA3, CA4 y CA6 en el README)
- **Subtareas:**
  - [x] T2.1 `LICENSE` con el texto de [SPDX](https://spdx.org/licenses/MIT.html) (el catálogo de referencia de licencias) y `Copyright (c) 2026 Llamaforja`.
  - [x] T2.2 `license = "MIT"` en `Cargo.toml:9`. Los crates no se tocan: lo heredan.
  - [x] T2.3 `"license": "MIT"` en `ui/package.json` y en `packages[""]` de `ui/package-lock.json`. El diff del lock es solo esa línea: no se actualizan dependencias.
  - [x] T2.4 Al final del README, «Licencia»: «app-llama se distribuye con la [licencia MIT](LICENSE)».
  - [x] T2.5 Pasar las comprobaciones de abajo y `node scripts/quality-gate.mjs`.
- **Tests unitarios:** ninguno. Son datos sin lógica y un test solo repetiría el valor. Es la misma excepción a R4 que en T1.
- **Comprobaciones del developer, que repite el reviewer:**

  | Comprobación | Cómo | Resultado esperado |
  |---|---|---|
  | Texto de la licencia | Comparar `LICENSE` con el de SPDX | Solo cambia la línea de copyright |
  | Crates | `cargo metadata` de CA9 | `MIT` en los dos |
  | Lock de la UI | `git diff ui/package-lock.json` y `npm --prefix ui ci` | Una línea añadida; termina con código 0 |
  | Instaladores de Windows (basta con que lo haga el developer) | `npm --prefix ui run tauri -- build --debug` | Genera el `.msi` y el `-setup.exe` sin errores |
  | README | `grep` de CA3 y CA4, y enlace a `LICENSE` | Sin salida; el enlace existe |

- **Comprobación del orchestrator tras fusionar:** GitHub muestra «MIT license» en la portada del repo.
- **Commit:** `chore(licencia): adopta la licencia MIT`, separado del de T1. El tipo `chore` no publica versión (R9).

## Fuera de alcance

- Documentación técnica o de contribución, y la versión en inglés.
- Cambios en `docs/instalacion-sin-firma.md`, el icono, los workflows o el gate.
- Anunciar macOS o Linux. El plan que publique cada plataforma actualizará el README y su badge.
- Capturas de pantalla (P1) y datos del repo en GitHub (P3, ya hecho).
- Mostrar la licencia en los instaladores o en la app, y añadir cabeceras de licencia en cada fichero de código.
- El formulario de issues para usuarios: [plan 057](057-formulario-issues.md).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| shields.io falla o limita peticiones y un badge no carga | Los badges son un adorno: el enlace de descarga es texto y no depende de ellos. |
| El badge de CI sale en rojo por un fallo puntual de `main` | Refleja el estado real. No afecta a la descarga, que apunta a una release ya publicada. |
| Un cambio en la interfaz deja viejos los nombres del README | Solo se citan las secciones y los botones imprescindibles. |
| El usuario se salta SmartScreen con un fichero que no es el oficial | El README enlaza solo a la release oficial y pide verificar antes la descarga. |
| El cambio de `license` rompe los instaladores y no se ve hasta la siguiente release, porque la CI compila sin empaquetar | El developer genera los instaladores en local en T2. |
| El repo incluye código de terceros con su propia licencia (`.claude/skills/archify`) | No se tocan sus ficheros ni sus avisos: conservan su licencia. |

## Preguntas abiertas

Ninguna. Resueltas por el usuario el 2026-12-27:

- **P1 — Capturas de pantalla:** sin capturas por ahora. Las hará el usuario más adelante.
- **P2 — Licencia:** MIT (T2).
- **P3 — Descripción y topics en GitHub:** ya rellenados por el orchestrator con `gh repo edit` el 2026-12-27.
- **P4 — Formulario de issues:** sí, en el [plan 057](057-formulario-issues.md).
