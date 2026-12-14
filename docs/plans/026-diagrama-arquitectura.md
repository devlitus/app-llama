# 026 — Diagrama de arquitectura versionado

- **Tipo:** chore
- **Estado:** aprobado (P1: opción por defecto, versionar tal cual)
- **Rama:** chore/026-diagrama-arquitectura
- **Fase del roadmap:** transversal, documentación ([docs/MVP.md](../MVP.md), «3. Arquitectura»)

## Objetivo

Que cualquiera que clone el repo pueda abrir en el navegador un diagrama interactivo de la arquitectura de app-llama (UI, comandos Tauri, módulos de `app-llama-core`, llama-server y servicios externos) sin generarlo de nuevo, y sepa qué es cada fichero que lo acompaña.

## Contexto

- `docs/architect/` existe en local y está **sin seguimiento** (`?? docs/architect/` en `main`, 56e522c). La generó la skill versionada `.claude/skills/archify` (Apache-2.0 / MIT) a partir de la revisión `283b83e` del repo. El usuario pide subir la carpeta tal cual.
- Contenido (9 ficheros):
  - `arquitectura.html` (~960 KB, standalone, título «Arquitectura de app-llama · Diagrama»). Lleva CSS y JS embebidos; la línea 6269 es un JSON minificado muy largo con las referencias al código.
  - `arquitectura.architecture.json` (modelo de la arquitectura: nodos y aristas), `arquitectura.browser-check.json`, `arquitectura.delivery.json`, `arquitectura.finalize-summary.json`, `arquitectura.finalize.json`.
  - `review-2/`: segunda pasada con `arquitectura.browser-check.json`, `arquitectura.finalize-summary.json` y `arquitectura.finalize.json`.
- No hay `README.md` en la raíz del repo. `.gitattributes` ya marca la skill `archify` como `-text`.

### Impacto en el quality gate (verificado leyendo el código)

- **R2, patrones prohibidos** (`scanForbiddenPatterns` en `scripts/quality-gate.mjs`): solo recorre `SOURCE_DIRS = crates, src-tauri/src, ui/src` con extensiones `.rs .ts .tsx .js .mjs .svelte`. **No** escanea `docs/` ni `.html`. El JS minificado del HTML no puede disparar R2. Además, un `rg` sobre la carpeta no encuentra `eslint-disable` ni `@ts-ignore`/`@ts-nocheck`.
- **R6, secretos** (`scanSecrets` + `scripts/lib/secrets.mjs`): recorre `SOURCE_DIRS + scripts + docs/memory` con `.md .json .toml .yml .yaml` y las de código. **No** escanea `docs/architect/` (ni `.html` en ningún sitio). Los patrones (`hf_…`, `gh[pousr]_…`, `github_pat_…`, `sk-ant-…`, `AKIA…`, `BEGIN … PRIVATE KEY`) no aparecen en ninguno de los 9 ficheros (comprobado con `rg`).
- Ni los hooks de `.claude/hooks/` ni `ci.yml` miran `docs/` salvo la existencia de `docs/plans/<slug>.md` (R10).
- Conclusión: el gate sigue en verde sin tocar sus reglas. Como el gate no cubre esta carpeta, la tarea T1 pasa el **mismo** detector `findSecrets` a mano sobre ella antes del commit (CA2). No se amplía el gate (ver «Fuera de alcance»).

### Datos de la máquina (verificado con `rg` en la redacción del plan)

- `arquitectura.html`: **sin rutas absolutas locales**. Solo contiene URLs públicas del repo (`https://github.com/devlitus/app-llama/blob/283b83e…`) y, en el menú de feedback que inyecta la plantilla de Archify, el correo del autor de la herramienta (`…@qq.com`), que no es un dato del usuario.
- JSON (raíz y `review-2/`): **sí contienen rutas absolutas de la máquina**, sin nombre de usuario ni carpeta personal:
  - `W:\app-llama\…` (rutas de salida y del propio `archify.mjs`).
  - `C:\nvm4w\nodejs\node.exe` (intérprete usado).
  - `C:\Program Files\Google\Chrome\Application\chrome.exe` (navegador de la comprobación).
- Ningún fichero contiene `C:\Users\…`, `/Users/…`, `/home/…`, `AppData` como ruta, el nombre del usuario local, `localhost` ni correos del usuario.
- Tratamiento por defecto (petición del usuario, «tal cual»): se versionan sin modificar, porque esas rutas no identifican a una persona ni exponen secretos. Queda como **pregunta abierta P1** por si el usuario prefiere otra opción; si responde antes de T1, T1 aplica su elección.

### Decisiones

- **D1 — README en `docs/architect/`: sí.** Sin él, los 8 JSON no se entienden y nadie sabe que el HTML se abre con doble clic. Breve (≤ 40 líneas): qué es, cómo abrirlo, de qué revisión sale, qué es cada JSON, que es un artefacto generado (no se edita a mano) y cómo regenerarlo con la skill `archify`.
- **D2 — Enlace desde `docs/MVP.md`, sección «3. Arquitectura»: sí, una línea.** Es el sitio donde ya se describe la arquitectura. No se crea un README raíz (no existe y crearlo es otro alcance).
- **D3 — `.gitattributes`: añadir `/docs/architect/**/*.html` y `/docs/architect/**/*.json` con `-text linguist-generated`.** `-text` conserva los bytes generados (como ya se hace con la skill `archify`) y `linguist-generated` pliega en GitHub el diff de un HTML de ~960 KB con líneas minificadas. El `README.md` queda fuera de esa regla y se revisa como texto normal.
- **D4 — Límite de ~300 líneas por commit:** aplica a contenido escrito a mano. Los 9 ficheros generados superan con mucho ese tamaño (`arquitectura.finalize.json` > 1 200 líneas, el HTML ~7 000) y se suben en un único commit sin revisar línea a línea; la revisión se centra en CA2 y CA3.

## Criterios de aceptación

- **CA1** — Dado el repo en la rama `chore/026-diagrama-arquitectura`, cuando se ejecuta `git ls-files docs/architect`, entonces aparecen los 9 ficheros listados en «Contexto» más `docs/architect/README.md` (10 en total), y `git status --porcelain docs/architect` sale vacío.
- **CA2** — Dados los ficheros de `docs/architect/`, cuando se les pasa `findSecrets` de `scripts/lib/secrets.mjs` (orden de T1.1), entonces el resultado es `0` coincidencias.
- **CA3** — Dados los ficheros de `docs/architect/`, cuando se buscan con `rg -i` los patrones `C:\\Users`, `C:/Users`, `/Users/`, `/home/`, `\\AppData\\` y el nombre del usuario local de la máquina, entonces no hay ninguna coincidencia; y las únicas rutas absolutas presentes son las tres familias documentadas en «Datos de la máquina» (o ninguna, si P1 se resuelve en ese sentido).
- **CA4** — Dado `docs/architect/arquitectura.html` versionado, cuando se compara con el fichero original, entonces es idéntico byte a byte (`git hash-object` del fichero de trabajo igual al blob en `HEAD`, y `git check-attr text linguist-generated -- docs/architect/arquitectura.html` devuelve `text: unset` y `linguist-generated: set`).
- **CA5** — Dado `docs/architect/README.md`, cuando se lee, entonces explica en ≤ 40 líneas: qué muestra el diagrama, cómo abrirlo (doble clic o arrastrar al navegador, sin servidor), la revisión de origen (`283b83e`), una línea por cada JSON (incluida `review-2/`), que no se edita a mano y cómo regenerarlo con la skill `archify`.
- **CA6** — Dado `docs/MVP.md`, cuando se abre la sección «3. Arquitectura», entonces hay una línea con un enlace relativo a `architect/arquitectura.html` y otro a `architect/README.md`, y ambos destinos existen.
- **CA7** — Dada la rama con los dos commits, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina en `QUALITY GATE: VERDE` sin cambios en `scripts/` ni en `.claude/hooks/`.

## Tareas

### T1 — Versionar `docs/architect/` tras verificar secretos y datos de la máquina
- **Ficheros/módulos:** `docs/architect/**` (los 9 ficheros existentes, sin modificar salvo que P1 diga lo contrario), `.gitattributes`
- **Depende de:** —
- **Cubre:** CA1 (parcial: los 9 ficheros), CA2, CA3, CA4, CA7
- **Subtareas:**
  - [x] T1.1 Pasar el detector R6 sobre la carpeta, sin tocar el gate, con un script temporal en el directorio scratchpad (no en el repo) que importe `scripts/lib/secrets.mjs` por ruta absoluta, recorra `docs/architect/` recursivamente (todos los ficheros, incluido `.html`) e imprima `fichero:línea — tipo` y el total. Resultado esperado: `0`. Si sale algo distinto de 0: **no** se versiona el fichero afectado, se para la tarea y se informa al orchestrator (no se edita a mano el HTML generado).
  - [x] T1.2 Buscar datos de la máquina (CA3) con `rg -i -n` sobre `docs/architect/`: `C:\\Users`, `C:/Users`, `/Users/`, `/home/`, `\\AppData\\`, el nombre del usuario local (`$env:USERNAME`) y `[A-Za-z]:\\\\` para listar todas las rutas absolutas. Comprobar que solo aparecen las tres familias documentadas (`W:\app-llama\…`, `C:\nvm4w\nodejs\node.exe`, `C:\Program Files\Google\Chrome\…`). Si aparece cualquier otra ruta o dato personal: no se versiona ese fichero, se anota en «Preguntas abiertas» y se informa al orchestrator.
  - [x] T1.3 Aplicar la respuesta a P1 si la hay. Sin respuesta, opción por defecto: versionar tal cual.
  - [x] T1.4 Añadir a `.gitattributes` las dos líneas de D3 (`/docs/architect/**/*.html -text linguist-generated` y `/docs/architect/**/*.json -text linguist-generated`) y comprobar con `git check-attr` (CA4).
  - [x] T1.5 Comprobar que el HTML se abre en el navegador sin servidor (doble clic): se ve el diagrama con los nodos «Usuario», «Datos de la app» y los módulos de `app-llama-core`. Comprobación manual, sin automatizar.
  - [x] T1.6 `node scripts/quality-gate.mjs` en verde (CA7).
- **Tests unitarios:** ninguno. La tarea no añade ni cambia código (solo artefactos generados y `.gitattributes`); R4 se cubre con las comprobaciones deterministas de T1.1, T1.2 y T1.4, que no usan red, reloj ni aleatoriedad. El script de T1.1 es efímero y no se versiona.
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `secretos_en_docs_architect` | `findSecrets` sobre los 9 ficheros | 0 coincidencias |
  | `sin_rutas_personales` | `rg -i` de T1.2 (patrones de carpeta personal y usuario) | 0 coincidencias |
  | `rutas_absolutas_solo_las_documentadas` | `rg -o "[A-Za-z]:\\\\[^\"]*"` | solo `W:\app-llama\…`, `C:\nvm4w\…`, `C:\Program Files\Google\Chrome\…` |
  | `html_byte_a_byte` | `git hash-object docs/architect/arquitectura.html` antes y después del commit | mismo hash |
  | `atributos_generado` | `git check-attr text linguist-generated -- docs/architect/arquitectura.html docs/architect/review-2/arquitectura.finalize.json` | `text: unset`, `linguist-generated: set` en ambos |
  | `readme_no_marcado_generado` | `git check-attr linguist-generated -- docs/architect/README.md` (tras T2) | `unspecified` |

### T2 — README de `docs/architect/` y enlace desde `docs/MVP.md`
- **Ficheros/módulos:** `docs/architect/README.md` (nuevo), `docs/MVP.md`
- **Depende de:** T1
- **Cubre:** CA1 (README), CA5, CA6, CA7
- **Subtareas:**
  - [ ] T2.1 Escribir `docs/architect/README.md` (≤ 40 líneas, en español) con el contenido de CA5. Para cada JSON, una línea con su papel según su contenido real (leerlos, no suponer): modelo de arquitectura, comprobación en navegador, entrega, resumen y registro de finalización; y que `review-2/` es una segunda pasada de comprobación y finalización.
  - [ ] T2.2 Añadir en `docs/MVP.md`, sección «3. Arquitectura», tras la lista de viñetas, una línea del tipo: «Diagrama interactivo: [architect/arquitectura.html](architect/arquitectura.html) (cómo abrirlo y qué contiene en [architect/README.md](architect/README.md)).»
  - [ ] T2.3 Comprobar que los dos enlaces relativos resuelven a ficheros existentes y que el README no contiene rutas absolutas locales ni secretos (mismo detector de T1.1 sobre el README).
  - [ ] T2.4 `node scripts/quality-gate.mjs` en verde.
- **Tests unitarios:** ninguno, solo documentación.
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `readme_longitud` | número de líneas de `docs/architect/README.md` | ≤ 40 |
  | `readme_menciona_cada_json` | nombres de los 8 JSON (raíz y `review-2/`) | todos aparecen en el README |
  | `enlaces_mvp_resuelven` | rutas de los dos enlaces de `docs/MVP.md` relativas a `docs/` | ambos ficheros existen |
  | `readme_sin_secretos_ni_rutas` | `findSecrets` y `rg "[A-Za-z]:\\\\"` sobre el README | 0 coincidencias |

## Fuera de alcance

- Ampliar el quality gate para escanear `docs/architect/` o ficheros `.html`. El gate no cambia; la verificación de este artefacto es puntual (T1.1). Si se quiere cubrir de forma permanente, irá en su propio plan.
- Regenerar el diagrama con la revisión actual de `main` o automatizar su regeneración en CI.
- Editar a mano el HTML o los JSON generados (salvo lo que decida P1).
- Crear un README raíz del repo.
- Corregir lo que señalan los JSON de finalización (por ejemplo, avisos de cruces de aristas en el diagrama).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El diagrama queda desfasado respecto al código (sale de `283b83e`). | El README indica la revisión de origen y cómo regenerarlo; regenerarlo es otro plan. |
| Un HTML de ~960 KB con líneas minificadas ensucia diffs y revisiones. | `linguist-generated` (D3) pliega el diff en GitHub; la revisión se centra en CA2–CA4, no en el contenido. |
| Conversión de fin de línea al hacer checkout altera el artefacto. | `-text` en `.gitattributes` (D3) y comprobación byte a byte (CA4). |
| Un secreto o dato personal pasa desapercibido porque el gate no escanea `docs/architect/`. | T1.1 pasa el mismo `findSecrets` sobre todos los ficheros (incluido `.html`) y T1.2 busca carpetas personales y el nombre de usuario; ante cualquier hallazgo, no se versiona y se para. |
| Las rutas absolutas de los JSON revelan detalles del entorno (unidad `W:`, `nvm4w`, Chrome). | No identifican a una persona ni son secretos; se documentan y el usuario decide en P1. |
| El HTML incluye el correo de feedback del autor de Archify. | Es de la plantilla de la herramienta (tercero, público), no del usuario; se documenta y no se edita. |

## Preguntas abiertas

- **P1 — Rutas absolutas en los JSON.** Los 8 JSON (no el HTML) contienen `W:\app-llama\…`, `C:\nvm4w\nodejs\node.exe` y `C:\Program Files\Google\Chrome\Application\chrome.exe`; ninguna incluye nombre de usuario ni carpeta personal. Opciones: (a) versionarlos tal cual (**por defecto**, es lo que pidió el usuario); (b) versionar solo el HTML y el README, y no subir los JSON (se añadirían a `.gitignore`); (c) reemplazar esas rutas por relativas o por un marcador, sabiendo que deja de ser la salida original de la herramienta. ¿Cuál prefiere?
