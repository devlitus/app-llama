# 036 — Menores de CI/release: parseo del log, niveles, notas, set-version y argumentos

- **Tipo:** chore
- **Estado:** en curso
- **Rama:** chore/036-menores-ci-release
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–E completas). Resuelve los hallazgos `minor` del dominio CI/release que dejó la revisión del plan 016 (release por merge): #186, #187, #188, #189 y #190.

## Objetivo

Que la release automática falle de forma clara o se recupere sola en vez de publicar datos erróneos: nada de shas truncados, niveles de versión falsos, notas vacías o más largas de lo permitido, menciones que notifican a desconocidos, `Cargo.toml`/`Cargo.lock` a medio modificar ni argumentos mal interpretados. Al terminar, #186, #187, #188, #189 y #190 quedan cerradas.

## Contexto

### Issues revisadas

Comprobadas contra `main` (commit `6434be1`). **Las cinco siguen vigentes**; ninguna se cierra sin cambios.

| Issue | Estado en `main` |
|---|---|
| #186 | `parseGitLog` (`scripts/lib/release-bump.mjs:39-50`) calcula `separator = chunk.indexOf("\x00")` sin comprobar `-1`. `"sinnul\x1e"` da `{ sha: "sinnu", message: "sinnul" }`. Ningún test lo cubre (`git_log_dos_commits` y `git_log_vacio` solo prueban entradas válidas). |
| #187 | `applyBump` (`release-bump.mjs:86`) usa `level in LEVEL_RANK`; `"toString"`, `"constructor"`, `"__proto__"` y `"hasOwnProperty"` pasan el filtro y acaban en la rama `patch` de `bumpedParts`. `bump_nivel_invalido` (`release-bump.test.mjs:191`) solo prueba `null`. |
| #188.1 | `buildReleaseNotes` (`scripts/lib/release-notes.mjs:62-71`) recorre `kept` de `total` a `1`; si ninguno cabe, devuelve `render(header, [], 0)`, sin la línea de omitidos. Tampoco comprueba que el resultado final quepa en `maxLength`. |
| #188.2 | Cada intento del bucle renderiza el texto completo (coste cuadrático en el peor caso). Sigue igual. Fuera de alcance (ver D4). |
| #188.3 | `formatEntry` (`release-notes.mjs:23-26`) copia `parsed.description` tal cual: `@usuario` llega al cuerpo de la release. |
| #189 | `setVersion` (`scripts/set-version.mjs:32-42`) escribe `Cargo.toml` y `Cargo.lock` con dos `writeFileSync` y después comprueba con un segundo `cargo metadata --locked`; si algo falla tras la primera escritura, no se restaura nada. |
| #190.1 | `optionValue` (`scripts/lib/release-plan.mjs:5-8`) toma el token siguiente aunque sea otra opción; solo `sha` se protege contra `-` (línea 15). `["--notes-out", "--sha", "HEAD"]` da `{ sha: "HEAD", notesOut: "--sha" }`. |
| #190.2 | `scripts/release-plan.mjs:60` imprime `error.message` y, si hay `error.stderr`, lo repite. En Node, el `message` del error de `execFileSync` ya es `Command failed: <orden>\n<stderr>` cuando stderr va por `pipe`, que es lo que fija `run()` (línea 27). |
| #190.3 | `readAllTags` (`scripts/check-release-tag.mjs:11-14`) no fija `cwd`; `release-plan.mjs` y `set-version.mjs` usan `cwd: ROOT`. |

### Uso actual en CI (`.github/workflows/release.yml`)

- `check-release-tag.mjs` (líneas 59, 68, 351) y `release-plan.mjs --sha "$GITHUB_SHA" --notes-out "$RUNNER_TEMP/notas/release-notes.md"` (línea 109): ninguna ruta de notas empieza por `-`, así que la validación de #190.1 no rompe el workflow.
- `set-version.mjs "$VERSION"` (línea 175).

### Decisiones del plan

- **D1 — #186: lanzar, no descartar.** Con `git log --format=%H%x00%B%x1e` todo trozo no vacío lleva NUL; uno sin NUL significa que el formato cambió o que un mensaje de commit contiene `\x1e`. En los dos casos descartar el trozo publicaría notas o un nivel de versión calculados con datos incompletos sin que nadie se entere. Lanzar para la release en CI con un mensaje claro: `entrada de git log sin separador NUL: <JSON de los 40 primeros caracteres del trozo sin espacios a los lados>`. Los trozos en blanco se siguen ignorando como hoy (el filtro `trim() !== ""` va antes del guard). Ver Preguntas abiertas.
- **D2 — #187:** `Object.hasOwn(LEVEL_RANK, level)` en `applyBump`. `highestBump` y `bumpLevel` no se tocan: solo reciben niveles salidos de `LEVEL_BY_TYPE` o `"major"`, y `parsed.type` viene de una expresión regular con lista cerrada de tipos.
- **D3 — #188.1: truncado hasta cero entradas y error si ni el mínimo cabe.**
  1. El bucle de `buildReleaseNotes` baja hasta `kept = 0` (incluido).
  2. `render` con `sections` vacías y `omitted > 0` emite la línea `- … y N cambios más` como bloque propio entre cabecera y pie, sin título de sección. Así la release nunca parece vacía si había cambios publicables.
  3. Si ni siquiera el render mínimo (`kept = 0`) cabe, `buildReleaseNotes` lanza `Error` con el mensaje exacto `las notas de release ocupan como mínimo ${L} caracteres y superan el máximo de ${maxLength}`, donde `L` es la longitud de ese render mínimo. Se aplica también con `total = 0` (cabecera + pie). Invariante: o devuelve un texto de longitud ≤ `maxLength`, o lanza. Con el valor por defecto (125 000) el error es inalcanzable: cabecera + línea de omitidos + pie ocupan unos 220 caracteres.
- **D4 — #188.2 fuera de alcance.** El bucle solo itera más de una vez cuando el texto completo supera `maxLength` (125 000 caracteres, unas 1 000 entradas o más), y entonces hace una iteración por entrada omitida. Con el historial actual (cientos de commits en total, muchos menos publicables entre dos tags) nunca pasa de un render. Una búsqueda binaria añadiría una condición de monotonía que probar sin beneficio medible. Se deja #188.2 documentado en la issue al cerrarla (lo comenta el orchestrator) y, si un día crece el historial, se reabre.
- **D5 — #188.3: menciones `@` entre comillas invertidas; `#N` intacto.**
  - Una mención es `@` precedida por inicio de texto o por un carácter que no sea `[A-Za-z0-9_]`, seguida de un nombre `[A-Za-z0-9][A-Za-z0-9-]*` y opcionalmente `/[A-Za-z0-9][A-Za-z0-9_.-]*` (equipos y paquetes con ámbito, como `@tauri-apps/api`). Se reescribe como `` `@nombre` `` o `` `@org/equipo` ``.
  - Lo que ya va entre comillas invertidas en la descripción no se toca: la descripción se parte por los tramos `` `…` `` y solo se transforman los de fuera.
  - Un correo (`soporte@ejemplo.com`) no es mención porque la `@` va tras un carácter de palabra; una `@` sin nombre detrás tampoco.
  - Las referencias `#123` se dejan tal cual: apuntan a issues y PR del propio repositorio, el enlace es útil y no notifica a nadie ajeno.
  - El escapado va en una función pura exportada `escapeMentions(text)` de `release-notes.mjs`, que `formatEntry` aplica a la descripción (no al ámbito, que ya está limitado a `[a-z0-9-]`).
- **D6 — #189: escribir todo o restaurar todo.** En `scripts/lib/set-version.mjs` se añade la función exportada `writeAllOrRestore(files, { write, verify })`, con `files = [{ path, original, updated }]`, `write(path, text)` y `verify()` inyectados (sin `fs`, testeable sin disco):
  1. Escribe `updated` en cada fichero, en orden, y después llama a `verify()`.
  2. Si cualquier `write` o `verify` lanza, escribe `original` en **todos** los ficheros, también el que falló (una escritura fallida puede dejarlo a medias), intentándolos todos aunque alguno falle.
  3. Si la restauración fue completa, relanza **el mismo** objeto de error original. Si alguna restauración falló, lanza `new Error(\`${original.message}; no se pudo restaurar: ${rutas.join(", ")}\`, { cause: original })`.
  4. `scripts/set-version.mjs` lee los dos ficheros, calcula `updated` con `setWorkspaceVersion`/`setLockVersions` (que lanzan antes de escribir nada, como hoy) y llama a `writeAllOrRestore` con `write = writeFileSync` y `verify` = segundo `readCargoMetadata()` + comparación de `appVersionFromMetadata` con la versión pedida.
- **D7 — #190.1:** `parsePlanArgs` rechaza un `notesOut` que empiece por `-` con el mensaje exacto `el fichero de notas "${notesOut}" no puede empezar por "-"`, simétrico al del sha. La comprobación del sha va primero, como hoy. Quien necesite un nombre así puede pasar `./-notas.md`.
- **D8 — #190.2:** el `catch` de `release-plan.mjs` imprime solo `error.message`.
- **D9 — #190.3:** `check-release-tag.mjs` define `ROOT` como los otros dos scripts y `readAllTags` pasa `cwd: ROOT`. No se crea un módulo común para `ROOT`: son tres líneas y unificarlo ampliaría el alcance.

### Restricciones heredadas (memoria larga)

- **aserto-debil:** los tests comparan el resultado completo (`assert.deepEqual`, `assert.equal` del texto entero o del mensaje exacto), no solo un fragmento, salvo cuando el plan dice lo contrario.
- **condicion-sin-test:** cada rama nueva tiene su test: trozo sin NUL, nivel heredado, `kept = 0`, error por mínimo que no cabe (con y sin publicables), mención en código, fallo en escritura, en verificación y en restauración, `notesOut` con `-`.
- **tdd-verificado-por-mutacion:** el developer comprueba y anota en su sesión las mutaciones indicadas en cada tarea.
- **fuera-de-alcance-respetado:** cada tarea toca solo los ficheros que lista.
- **formato-version-dual:** no se cambia la validación de versiones ni de tags (`checkReleaseVersion`).
- **R2/R3/R7:** sin `.only(`/`.skip(`; tests de `node:test` puros (sin git, cargo, red, reloj ni disco real; `writeAllOrRestore` se prueba con un `Map` como disco); funciones pequeñas sin código muerto.

## Criterios de aceptación

- **CA1 — Log sin separador (#186).** Dado `parseGitLog("sinnul\x1e")`, entonces lanza `Error` con mensaje `entrada de git log sin separador NUL: "sinnul"`. Dado un log con un trozo válido y otro sin NUL, también lanza (no devuelve un resultado parcial). Las entradas válidas y vacías siguen dando el mismo resultado que hoy.
- **CA2 — Niveles heredados (#187).** Dado `applyBump("0.1.0", nivel)` con `nivel` ∈ {`"toString"`, `"constructor"`, `"__proto__"`, `"hasOwnProperty"`, `""`, `null`}, entonces lanza `Error` con mensaje `nivel de versión desconocido: ${nivel}`. `patch`, `minor` y `major` siguen como hoy.
- **CA3 — Truncado extremo (#188.1).** Dados los commits `feat: ` + 500 `x` y `fix: y`, sin tag previo y `maxLength: 300`, entonces las notas son exactamente `Primera release de app-llama.\n\n- … y 2 cambios más\n\n${RELEASE_NOTES_FOOTER}\n` y su longitud es ≤ 300.
- **CA4 — Mínimo que no cabe (#188.1).** Dado un `maxLength` menor que el render mínimo (con o sin commits publicables), entonces `buildReleaseNotes` lanza `Error` con el mensaje exacto de D3. Dado un `maxLength` igual al render mínimo, devuelve ese texto.
- **CA5 — Menciones (#188.3).** Dada la descripción `avisar a @octocat`, la entrada es ``- avisar a `@octocat` (abcdef1)``. Correos, `@` sueltas, menciones ya entre comillas invertidas y referencias `#123` no cambian.
- **CA6 — set-version atómico (#189).** Dado un fallo en la verificación, en la primera o en la segunda escritura, entonces los dos ficheros quedan con su contenido original y se propaga el mismo error. Si además falla una restauración, el error lo dice y conserva el original en `cause`. Sin fallos, los dos ficheros quedan actualizados y `verify` se llama una vez.
- **CA7 — `--notes-out` como opción (#190.1).** Dado `parsePlanArgs(["--notes-out", "--sha", "HEAD"])`, entonces lanza `Error` con mensaje `el fichero de notas "--sha" no puede empezar por "-"`.
- **CA8 — stderr una sola vez (#190.2).** Por revisión de código: el `catch` de `release-plan.mjs` es `console.error(error.message)`. Comprobación manual: `node scripts/release-plan.mjs --sha noexiste --notes-out <scratch>/n.md` sale con código 1 y el texto de error de git (la línea que empieza por `fatal:` o `error:`) aparece una sola vez en stderr. Si no se puede ejecutar, se anota en la sesión.
- **CA9 — cwd coherente (#190.3).** Por revisión de código: `readAllTags` usa `cwd: ROOT`. Comprobación manual: ejecutado desde un directorio fuera del repositorio, `node W:/app-llama/scripts/check-release-tag.mjs v99.0.0` imprime `version=99.0.0` (hoy falla con «not a git repository»). Si no se puede ejecutar, se anota en la sesión.
- **CA10 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.

## Tareas

Las cuatro tareas son independientes y se agrupan por fichero. Cada una lleva su `Closes #N` para el commit o el PR.

### T1 — `release-bump.mjs`: guard del log y niveles propios
- **Ficheros/módulos:** `scripts/lib/release-bump.mjs`, `scripts/lib/release-bump.test.mjs`.
- **Depende de:** —
- **Cubre:** CA1, CA2, CA10
- **Issues:** Closes #186, Closes #187
- **Subtareas:**
  - [x] T1.1 `parseGitLog`: si `separator === -1`, lanza el error de D1. El comentario de formato existente se mantiene.
  - [x] T1.2 `applyBump`: `Object.hasOwn(LEVEL_RANK, level)` en lugar de `level in LEVEL_RANK` (D2).
- **Tests unitarios** (en `release-bump.test.mjs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `git_log_trozo_sin_nul_error` | `"sinnul\x1e"` | lanza `Error` con mensaje exacto `entrada de git log sin separador NUL: "sinnul"` |
  | `git_log_trozo_sin_nul_entre_validos` | `"aaa\x00feat: x\x1e\nsinnul\n\x1e"` | lanza `Error` con mensaje exacto `entrada de git log sin separador NUL: "sinnul"` (sin resultado parcial) |
  | `git_log_trozo_sin_nul_largo_recortado` | `"x".repeat(100) + "\x1e"` | lanza `Error` con mensaje exacto `` `entrada de git log sin separador NUL: "${"x".repeat(40)}"` `` |
  | `bump_nivel_invalido` (ampliado) | `applyBump("0.1.0", nivel)` para `null`, `""`, `"toString"`, `"constructor"`, `"__proto__"`, `"hasOwnProperty"` | cada uno lanza `Error` con mensaje exacto `nivel de versión desconocido: ${nivel}` |
  | `git_log_dos_commits`, `git_log_vacio`, `bump_*` existentes | — | siguen en verde sin cambios |
- **TDD por mutación:** quitar el guard hace fallar `git_log_trozo_sin_nul_error`; volver a `in` hace fallar `bump_nivel_invalido` en `"toString"`. El developer lo anota en su sesión.

### T2 — `release-notes.mjs`: truncado extremo y menciones
- **Ficheros/módulos:** `scripts/lib/release-notes.mjs`, `scripts/lib/release-notes.test.mjs`, `docs/empaquetado.md` (solo la viñeta «Notas de release», línea 81).
- **Depende de:** —
- **Cubre:** CA3, CA4, CA5, CA10
- **Issues:** Closes #188 (el punto 2 queda fuera de alcance por D4; el orchestrator lo indica al cerrar)
- **Subtareas:**
  - [x] T2.1 `render`: con `sections` vacías y `omitted > 0`, añade el bloque `- … y ${omitted} cambios más` entre cabecera y pie (D3.2).
  - [x] T2.2 `buildReleaseNotes`: el bucle llega a `kept = 0`; si nada cabe, lanza el error de D3.3. Se elimina el `return render(header, [], 0)` final.
  - [x] T2.3 `escapeMentions(text)` exportada y aplicada en `formatEntry` a la descripción (D5).
  - [x] T2.4 `docs/empaquetado.md`: añadir a la viñeta «Notas de release» que, si ni una entrada cabe, se publica solo la línea de cambios omitidos, y que las menciones `@usuario` se muestran como código para no notificar a nadie.
- **Tests unitarios** (en `release-notes.test.mjs`; `FOOTER` = `RELEASE_NOTES_FOOTER`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `notas_truncado_extremo_solo_omitidos` | commits `feat: ` + `"x".repeat(500)` y `fix: y`, `previousTag: null`, `maxLength: 300` | `assert.equal` con `` `Primera release de app-llama.\n\n- … y 2 cambios más\n\n${FOOTER}\n` `` y longitud ≤ 300 |
  | `notas_truncado_extremo_con_previo` | commit `feat: ` + `"x".repeat(500)`, `previousTag: "v0.1.0"`, `maxLength: 300` | `` `Cambios desde v0.1.0.\n\n- … y 1 cambios más\n\n${FOOTER}\n` `` |
  | `notas_minimas_justo_en_el_maximo` | commit `feat: ` + `"x".repeat(500)`, `previousTag: null`, `maxLength` = longitud de `` `Primera release de app-llama.\n\n- … y 1 cambios más\n\n${FOOTER}\n` `` | devuelve exactamente ese texto (límite inclusivo) |
  | `notas_minimas_no_caben_error` | commit `feat: a`, `previousTag: null`, `maxLength: 50` | lanza `Error` con mensaje exacto `las notas de release ocupan como mínimo ${L} caracteres y superan el máximo de 50`, con `L` = longitud de `` `Primera release de app-llama.\n\n- … y 1 cambios más\n\n${FOOTER}\n` `` |
  | `notas_sin_publicables_no_caben_error` | commit `docs: d`, `previousTag: "v0.1.0"`, `maxLength: 10` | lanza `Error` con el mismo mensaje, `L` = longitud de `` `Cambios desde v0.1.0.\n\n${FOOTER}\n` `` y máximo `10` |
  | `mencion_entre_comillas_invertidas` | `escapeMentions("avisar a @octocat")` | `` "avisar a `@octocat`" `` |
  | `mencion_al_inicio` | `escapeMentions("@octocat revisa")` | `` "`@octocat` revisa" `` |
  | `mencion_varias` | `escapeMentions("@a y @b-c")` | `` "`@a` y `@b-c`" `` |
  | `mencion_de_paquete_con_ambito` | `escapeMentions("subir @tauri-apps/api")` | `` "subir `@tauri-apps/api`" `` |
  | `mencion_tras_parentesis` | `escapeMentions("(@octocat)")` | `` "(`@octocat`)" `` |
  | `correo_no_es_mencion` | `escapeMentions("escribir a soporte@ejemplo.com")` | sin cambios |
  | `arroba_suelta_no_es_mencion` | `escapeMentions("a @ b")` y `escapeMentions("@-x")` | sin cambios en los dos |
  | `mencion_en_codigo_intacta` | `` escapeMentions("usar `npm i @scope/pkg` y @otro") `` | `` "usar `npm i @scope/pkg` y `@otro`" `` |
  | `referencia_issue_intacta` | `escapeMentions("cierra #123")` | sin cambios |
  | `notas_escapan_menciones` | `buildReleaseNotes` con `fix(ui): avisar a @octocat` | una línea igual a `` "- **ui:** avisar a `@octocat` (abcdef1)" `` |
  | Tests existentes (`notas_truncadas`, `notas_truncado_elimina_secciones_vacias`, `notas_sin_publicables`…) | — | siguen en verde sin cambios |
- **TDD por mutación:** dejar el bucle en `kept > 0` hace fallar `notas_truncado_extremo_solo_omitidos`; quitar el `throw` hace fallar los dos `*_no_caben_error`; no partir por tramos de código hace fallar `mencion_en_codigo_intacta`; quitar la condición del carácter previo hace fallar `correo_no_es_mencion`. El developer lo anota en su sesión.

### T3 — `set-version`: restaurar si falla a medias
- **Ficheros/módulos:** `scripts/lib/set-version.mjs`, `scripts/lib/set-version.test.mjs`, `scripts/set-version.mjs`.
- **Depende de:** —
- **Cubre:** CA6, CA10
- **Issues:** Closes #189
- **Subtareas:**
  - [x] T3.1 `writeAllOrRestore(files, { write, verify })` en `scripts/lib/set-version.mjs` (D6.1–D6.3).
  - [x] T3.2 `scripts/set-version.mjs`: `rewriteManifests` construye `files` con `original` y `updated` y llama a `writeAllOrRestore`; la comprobación de versión pasa a ser el `verify` (D6.4). El mensaje de error de versión distinta no cambia.
- **Tests unitarios** (en `set-version.test.mjs`; disco falso = `Map` `{ "Cargo.toml" → "t0", "Cargo.lock" → "l0" }`; `files` = `[{ path: "Cargo.toml", original: "t0", updated: "t1" }, { path: "Cargo.lock", original: "l0", updated: "l1" }]`; `write` registra cada llamada `[path, text]` en orden):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `escritura_completa_sin_restaurar` | `write` y `verify` sin fallos | disco `{ toml: "t1", lock: "l1" }`; llamadas a `write` exactamente `[["Cargo.toml","t1"],["Cargo.lock","l1"]]`; `verify` llamado 1 vez |
  | `fallo_en_verificacion_restaura_todo` | `verify` lanza `const e = new Error("versión distinta")` | lanza un error que es `e` (identidad); disco `{ toml: "t0", lock: "l0" }`; llamadas a `write` `[toml t1, lock l1, toml t0, lock l0]` |
  | `fallo_en_segunda_escritura_restaura_las_dos` | el primer `write` de `Cargo.lock` pone `"parcial"` en el disco y lanza `e` | lanza `e`; disco `{ toml: "t0", lock: "l0" }`; `verify` no se llama |
  | `fallo_en_primera_escritura_no_verifica` | el primer `write` de `Cargo.toml` pone `"parcial"` y lanza `e` | lanza `e`; disco `{ toml: "t0", lock: "l0" }`; no se escribe `l1`; `verify` no se llama |
  | `fallo_al_restaurar_lo_informa` | `verify` lanza `e` (`"versión distinta"`); el `write` de `"t0"` en `Cargo.toml` (el primero) lanza | lanza `Error` con mensaje exacto `versión distinta; no se pudo restaurar: Cargo.toml` y `cause === e`; `Cargo.lock` sí queda en `"l0"` (se intentan todos) |
  | Tests existentes (`workspace_*`, `lock_*`) | — | siguen en verde sin cambios |
- **Nota:** `scripts/set-version.mjs` sigue sin test propio (llama a `cargo`); su cambio es solo cableado y se comprueba en revisión. Toda la lógica de restauración está en `writeAllOrRestore`.
- **TDD por mutación:** restaurar solo los ficheros escritos con éxito hace fallar `fallo_en_segunda_escritura_restaura_las_dos`; parar la restauración al primer fallo hace fallar `fallo_al_restaurar_lo_informa`; envolver el error siempre en uno nuevo hace fallar el aserto de identidad de `fallo_en_verificacion_restaura_todo`. El developer lo anota en su sesión.

### T4 — `release-plan` y `check-release-tag`: argumentos, stderr y cwd
- **Ficheros/módulos:** `scripts/lib/release-plan.mjs`, `scripts/lib/release-plan.test.mjs`, `scripts/release-plan.mjs`, `scripts/check-release-tag.mjs`.
- **Depende de:** —
- **Cubre:** CA7, CA8, CA9, CA10
- **Issues:** Closes #190
- **Subtareas:**
  - [x] T4.1 `parsePlanArgs`: rechazo de `notesOut` que empieza por `-` (D7).
  - [x] T4.2 `release-plan.mjs`: `console.error(error.message)` en el `catch` (D8).
  - [x] T4.3 `check-release-tag.mjs`: `ROOT` y `cwd: ROOT` en `readAllTags` (D9).
  - [x] T4.4 Comprobaciones manuales de CA8 y CA9; el resultado se anota en la sesión del developer (o «no verificado» con el motivo).
- **Tests unitarios** (en `release-plan.test.mjs`):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `args_notes_out_como_opcion_error` | `["--notes-out", "--sha", "HEAD"]` | lanza `Error` con mensaje exacto `el fichero de notas "--sha" no puede empezar por "-"` |
  | `args_notes_out_guion_error` | `["--sha", "abc", "--notes-out", "-"]` | lanza `Error` con mensaje exacto `el fichero de notas "-" no puede empezar por "-"` |
  | `args_notes_out_sin_valor_error` | `["--sha", "abc", "--notes-out"]` | lanza `Error` con el mensaje de uso exacto |
  | `args_notes_out_relativo_con_punto` | `["--sha", "abc", "--notes-out", "./-n.md"]` | `{ sha: "abc", notesOut: "./-n.md" }` |
  | Tests existentes (`args_*`, `rango_*`) | — | siguen en verde sin cambios |
- **Nota:** `release-plan.mjs` y `check-release-tag.mjs` no tienen tests propios (llaman a git y cargo); T4.2 y T4.3 se comprueban en revisión y con CA8/CA9.
- **TDD por mutación:** quitar la comprobación de T4.1 hace fallar `args_notes_out_como_opcion_error`. El developer lo anota en su sesión.

## Fuera de alcance

- #188.2 (búsqueda binaria en el truncado): ver D4.
- Corregir el plural de `- … y 1 cambios más`: es el formato fijado en el plan 016 y los tests existentes lo usan.
- Escapar referencias `#123`, `GH-123` o URLs en las notas (D5).
- Validar que el sha de cada entrada de `git log` tenga 40 caracteres hexadecimales.
- Unificar `ROOT` o el envoltorio de `execFileSync` en un módulo común de scripts.
- Cambiar el workflow `.github/workflows/release.yml`, `checkReleaseVersion` o `highestBump`.
- Tests de integración de los CLI con git o cargo reales.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un mensaje de commit con `\x1e` haría fallar la release por D1. | Es un carácter de control que no se escribe a mano; el error dice qué trozo falló y se arregla a mano. Alternativa de descartar en Preguntas abiertas. |
| El escapado de menciones convierte en código texto que no era mención (por ejemplo, `@` dentro de una ruta precedida de espacio). | Solo cambia el aspecto (código en vez de texto); no se pierde información. Tests de correo, `@` suelta y tramos de código. |
| `writeAllOrRestore` restaura un fichero que otro proceso cambió entre lectura y fallo. | En CI el paso corre solo sobre un checkout limpio; el script ya asume que nadie más toca esos ficheros. |
| El mensaje de `execFileSync` no incluyera stderr en algún caso, y D8 lo ocultara. | `run()` fija stderr a `pipe`, que es la condición para que Node lo añada al mensaje. CA8 lo comprueba en manual. |
| Rechazar `notesOut` con `-` rompiera una llamada existente. | La única llamada (`release.yml:109`) usa `$RUNNER_TEMP/...`, ruta absoluta. |

## Preguntas abiertas

1. **#186: ¿lanzar o descartar?** Propuesta por defecto (D1): lanzar, porque un trozo sin NUL indica datos corruptos y es preferible parar la release a publicarla con datos incompletos. Alternativa: descartar el trozo en silencio (la release sigue, pero podría perder un commit o parte de su mensaje).
2. **#188.3: ¿escapar menciones y referencias?** Propuesta por defecto (D5): escapar solo `@menciones` (también `@org/equipo` y paquetes con ámbito) con comillas invertidas y dejar `#123` porque enlaza al propio repositorio sin notificar a terceros. Alternativas: no escapar nada (aceptar las notificaciones) o escapar también `#N`.
3. **#188.1: ¿qué pasa si ni la primera entrada cabe?** Propuesta por defecto (D3): publicar solo la línea `- … y N cambios más` y lanzar si ni cabecera + esa línea + pie caben. Alternativa: lanzar siempre que no quepa ninguna entrada.
4. **#188.2: ¿se acepta dejar fuera la búsqueda binaria?** Propuesta por defecto (D4): sí, cerrando #188 con un comentario que lo justifique. Alternativa: dejar #188 abierta solo con el punto 2 (entonces T2 usaría `Refs #188` en lugar de `Closes`).
5. **#190.1:** ¿se acepta que un `--notes-out` que empiece por `-` sea siempre un error (con `./-n.md` como forma de pasarlo)? Propuesta por defecto (D7): sí.
