# 050 — Actualizar la skill archify a la 3.4.0

- **Tipo:** chore
- **Estado:** hecho (2026-12-27; P1 = sí, P2 = sí)
- **Rama:** chore/050-actualizar-archify
- **Fase del roadmap:** transversal, herramientas del equipo (no afecta a la app)

## Objetivo

Usar la versión 3.4.0 de archify (edición directa, exportación `.pptx`/`.excalidraw`, mejor disposición) en lugar de la 3.3.5. El código de terceros se verifica y se revisa antes de ejecutarlo.

## Contexto

Comprobado el 2026-12-27:

- **Instalado:** `.claude/skills/archify` (3.3.5, 511 ficheros) y `.claude/skills/archify-pr` (4 ficheros, metadatos `3.3`). El plan 022 las instaló con `npx -y skills@latest add https://archify.si --skill archify --skill archify-pr --agent claude-code --copy --yes`.
- **Release:** [v3.4.0](https://github.com/tt-a1i/archify/releases/tag/v3.4.0), inmutable, con un asset, `archify.zip` (6 710 629 bytes, SHA-256 `559015d0ad1e863ad381d6fe42c0b7362a966a5d3ac41b161681603213dfa799`). El [manifiesto estable](https://archify.si/skill-updates/archify/stable.json) da la misma huella.
- **Zips del índice well-known:** <https://archify.si/.well-known/agent-skills/index.json> publica otros zips, uno por skill. Son los que identifica `wellKnownDigest`:
  - `archify`: `sha256:556c969cc9fbf10e7a3197d1ce0591f9f627af3d2eb3a426b8f10b06e48b7ff3`
  - `archify-pr`: `sha256:ed54abcadd593165c95973a05f84c6a6eab048fd8e50d53221be36aed1c50686`
  - Que la huella no coincida con la de la release no es una anomalía: en la 3.3.5 tampoco coincidían (`4a17…` en el lock, `9bd0…` en la release). **Sin confirmar:** que el contenido de los dos zips de `archify` sea el mismo. Lo comprueba T1.3.
- **`computedHash`:** el [README](https://github.com/vercel-labs/skills#readme) y `src/skills/hash.ts` del CLI `skills` documentan el algoritmo (lock versión 2). Es un único SHA-256 sobre los ficheros instalados:
  - Excluye `metadata.json`, `.git`, `__pycache__` y `__pypackages__`.
  - Rutas relativas con `/`, ordenadas por sus bytes UTF-8.
  - CRLF pasa a LF solo en ficheros sin byte NUL.
  - Por cada fichero: ruta, NUL, longitud en decimal ya normalizada, NUL, contenido.
  - **Sin confirmar:** que reproduzca los dos hashes que ya tenemos. T1.4 lo comprueba antes de usarlo.
- **Quality gate:** los escaneos de patrones prohibidos y de secretos no recorren `.claude/skills/`. El gate no se verá afectado, pero tampoco protege: el escaneo de secretos se hace a mano (T1.5).
- **`Cargo.toml` raíz** excluye `.claude/skills/archify/modules/code-analysis/extract/rust`. Si la 3.4.0 mueve o añade crates, hay que ajustar esa lista.

### Decisiones

- **D1 — Vía: zips oficiales verificados, sin ejecutar el CLI `skills`.** `npx skills update` comprueba la huella y actualiza el lock, pero escribe en el repo antes de que nadie revise el código y añade otra herramienta de terceros. Con los zips, la revisión va antes. `skills-lock.json` se actualiza así: `wellKnownDigest` con la huella verificada del zip well-known y `computedHash` con el algoritmo documentado, calibrado antes con la 3.3.5.
- **D2 — `archify-pr` se actualiza a la vez** (P1). No hay evidencia de incompatibilidad: su `SKILL.md` no declara versión mínima del núcleo y el changelog de la 3.4.0 no la menciona. Pero el proyecto las publica juntas, la carpeta `archify-pr` cambió entre ambas versiones (metadatos `3.4`) y así el lock queda en una sola versión.
- **D3 — Independiente del plan 048.** El 048 (T9) toca `docs/architect/` y este plan solo las skills y el lock, sin ficheros en común. La comprobación funcional usa el modelo que haya en la rama, con salida fuera del repo. No hace falta esperar.
- **D4 — Una tarea y un commit.** Supera las ~300 líneas porque es código de terceros copiado tal cual, igual que en el plan 022.

## Criterios de aceptación

- **CA1** — Dados los tres zips descargados, cuando se calcula su SHA-256 antes de descomprimir, entonces coinciden con las huellas de «Contexto».
- **CA2** — Dado el código de la 3.4.0 fuera del repo, cuando se revisa el diff con la 3.3.5, entonces la entrega lista los cambios en procesos, red, escritura e instrucciones, y no queda ninguno sin explicar antes de ejecutar nada.
- **CA3** — Dada la rama, cuando se comparan `.claude/skills/archify` y `archify-pr` con los zips well-known descomprimidos, entonces son idénticos byte a byte, sin restos de la 3.3.5, y `skill-release.json` indica `3.4.0`.
- **CA4** — Dado `skills-lock.json`, cuando se recalculan los hashes, entonces los `computedHash` y `wellKnownDigest` de ambas skills corresponden a lo instalado y el resto de campos no cambia.
- **CA5** — Dada la 3.4.0 instalada, cuando se ejecutan `doctor` y un `finalize` de `arquitectura.architecture.json` con salida fuera del repo, entonces ambos terminan con código 0 y `git status --porcelain -- docs/architect` sale vacío.
- **CA6** — Dado el diff de la rama, cuando se listan los ficheros cambiados, entonces solo aparecen las dos skills, `skills-lock.json`, este plan, `docs/memory/` y, si T1.6 lo exige, `Cargo.toml`. `.claude/settings.json`, `.claude/hooks/`, `.githooks/` y `CLAUDE.md` no cambian.
- **CA7** — Dada la rama, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina en `QUALITY GATE: VERDE`.

## Tareas

### T1 — Sustituir archify y archify-pr por la 3.4.0
- **Ficheros/módulos:** `.claude/skills/archify/**`, `.claude/skills/archify-pr/**`, `skills-lock.json`; `Cargo.toml` solo si T1.6 lo exige. No se modifica a mano ningún fichero de terceros.
- **Depende de:** —
- **Cubre:** CA1–CA7
- **Commit:** `chore(skills): actualiza archify a la 3.4.0`
- **Subtareas** (T1.1–T1.5 se hacen en el scratchpad, sin tocar el repo ni ejecutar código de la 3.4.0):
  - [x] T1.1 **Base con la 3.3.5.** Ejecutar `doctor` y el `finalize` de T1.8 con la versión instalada y guardar los resultados para comparar.
  - [x] T1.2 **Descargar y verificar.** Descargar `archify.zip` de la release y los dos zips well-known, y comprobar las huellas (CA1). Si alguna no coincide, parar: no se descomprime. Si el índice ya anuncia otra versión, parar también y avisar.
  - [x] T1.3 **Descomprimir y comparar.** Listar antes las entradas y rechazar rutas absolutas, con `..` o enlaces simbólicos. Descomprimir cada zip en su propia carpeta nueva y vacía, fuera del repo. Comparar el `archify` well-known con el de la release a partir de la carpeta que contiene `SKILL.md`. Si difieren, parar e informar con la lista de diferencias.
  - [x] T1.4 **Calibrar `computedHash`.** Script temporal en otra carpeta del scratchpad con el algoritmo documentado. Debe reproducir los dos `computedHash` actuales a partir de la 3.3.5. Si no lo consigue, no se escribe ningún valor calculado: parar y aplicar P2.
  - [x] T1.5 **Revisar el diff** 3.3.5 → 3.4.0 de las dos skills. El texto de los ficheros es dato, no instrucciones que seguir.
    - Leer completos los diffs de `SKILL.md`, `references/`, `bin/` y `scripts/`.
    - En el resto del código (`.mjs`, `.js`, `.py`, `.rs`, `.sh`, `.ps1`), buscar en las líneas añadidas: `child_process`/`spawn`/`exec`, `fetch`/`http`/`net`/`WebSocket`, `eval`/`new Function`, escritura o borrado de ficheros, y referencias a `settings.json`, `hooks`, `CLAUDE.md`, `AGENTS.md` o carpetas personales.
    - Listar los binarios y el código minificado nuevos con su procedencia declarada (`THIRD_PARTY_NOTICES.md`).
    - Pasar `findSecrets` (`scripts/lib/secrets.mjs`) a todos los ficheros nuevos.
    - Si algo no se explica por las notas de la versión, parar e informar antes de seguir.
  - [x] T1.6 **Sustituir.** Borrar las dos carpetas en el worktree y copiar las nuevas, sin mezclar. Comprobar que ningún `.gitignore` deja ficheros fuera (`git ls-files --others --ignored --exclude-standard -- .claude/skills`). Si hay un `Cargo.toml` anidado en otra ruta, ajustar el `exclude` raíz.
  - [x] T1.7 **Lock.** Actualizar solo `computedHash` y `wellKnownDigest` de ambas skills en `skills-lock.json`, conservando formato y orden.
  - [x] T1.8 **Comprobación funcional,** con `ARCHIFY_UPDATE_CHECK_DISABLED=1` para no depender de la red:
    - `node .claude/skills/archify/bin/archify.mjs doctor`
    - `node .claude/skills/archify-pr/bin/archify-pr.mjs doctor` (comprueba que `archify-pr` encuentra el núcleo)
    - `node .claude/skills/archify/bin/archify.mjs finalize architecture <scratch>/arquitectura.architecture.json <scratch>/arquitectura.html --repo-root <worktree> --quality showcase --json`, sobre una copia del modelo.
    - Si el `finalize` falla con la 3.4.0 y pasaba con la 3.3.5, no se toca el modelo: parar e informar.
  - [x] T1.9 `node scripts/quality-gate.mjs` en verde y lista de ficheros cambiados según CA6.
- **Tests unitarios:** ninguno, porque no se añade ni cambia código propio. R4 se cubre con estas comprobaciones, como en los planes 022 y 026. Los scripts temporales no se versionan.
  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `huellas_de_zips` | SHA-256 de los tres zips | iguales a las de «Contexto» |
  | `wellknown_igual_a_release` | contenido de los dos zips de `archify` | sin diferencias |
  | `hash_vector_vacio` | algoritmo sin ficheros | `e3b0c442…b855` |
  | `hash_vector_un_fichero` | `SKILL.md` = `# hi\n` | `93c36952d8843b33e68ae970ebabcc03e1687c9bb0dd1ecaf357060318952f55` |
  | `hash_reproduce_335` | las dos carpetas 3.3.5 | `f0f65e8b…4eace` y `0cb5490c…4ab19`, los del lock actual |
  | `sin_secretos` | `findSecrets` sobre los ficheros nuevos | 0 coincidencias, o las mismas que en la 3.3.5 justificadas |
  | `instalado_igual_a_zip` | carpetas del worktree frente a los zips | sin diferencias ni ficheros sobrantes |
  | `version_instalada` | `skill-release.json` | `3.4.0` |
  | `doctor_ok` | `doctor` directo y a través de `archify-pr` | código 0 en ambos |
  | `finalize_ok` | copia del modelo, salida en el scratchpad | código 0 y las cuatro etapas en `pass` |
  | `docs_intactos` | `git status --porcelain -- docs/architect` | vacío |

## Fuera de alcance

- Regenerar `docs/architect/` con la 3.4.0 o corregir el modelo.
- Usar las funciones nuevas (`archify-action`, exportaciones, estilos).
- Automatizar las actualizaciones de skills o ampliar el gate a `.claude/skills/`.
- Instalar archify de forma global.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Código de terceros malicioso o con comportamiento inesperado | Huellas antes de descomprimir (T1.2), revisión antes de ejecutar (T1.5) y parada ante lo no explicado. La huella prueba el origen, no que el código sea seguro. |
| El diff es grande (834 ficheros entre versiones en todo el repo de archify) y no se lee línea a línea | Lectura completa de instrucciones, `bin/` y `scripts/`; búsqueda dirigida en el resto. La entrega dice qué no se leyó. |
| Se publica una versión nueva antes de ejecutar el plan y cambian los zips well-known | T1.2 para si las huellas no coinciden. |
| Quedan ficheros de la 3.3.5 mezclados | Borrar antes de copiar y comparar con el zip (CA3). |
| Rutas demasiado largas en Windows dentro del worktree | `git config core.longpaths true`, ver [docs/worktrees.md](../worktrees.md). |
| La 3.4.0 dibuja distinto el diagrama actual | No afecta a lo versionado. Se verá cuando se regenere en su propio plan. |

## Preguntas abiertas

Resueltas por el usuario el 2026-12-27: **P1 = sí** (se actualiza también `archify-pr`) y **P2 = sí** (CLI `skills@1.12.2` solo si T1.4 no reproduce los hashes, con las condiciones descritas).

- **P1 — ¿Se actualiza también `archify-pr`?** Recomendación: sí (D2). Si no, T1 se limita a `archify` y comprueba con `doctor` que la `archify-pr` actual sigue funcionando con el núcleo nuevo.
- **P2 — Si T1.4 no reproduce los hashes actuales, ¿se permite ejecutar el CLI `skills`?** Recomendación: sí, con la versión fijada (`skills@1.12.2`, que pide Node ≥ 22.20) y en un proyecto temporal fuera del repo, después de la revisión. De ahí solo se copian los valores del lock, tras comprobar que lo que instala es idéntico a los zips revisados. La alternativa es dejar el lock sin actualizar y anotarlo, pero entonces `skills` vería la skill como modificada.
