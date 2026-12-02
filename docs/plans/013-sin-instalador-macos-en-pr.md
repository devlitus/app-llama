# 013 — Sin instalador de macOS en las PR

- **Tipo:** chore
- **Estado:** hecho
- **Rama:** chore/013-sin-instalador-macos-en-pr
- **Fase del roadmap:** 7. Empaquetado ([docs/MVP.md](../MVP.md)), mantenimiento del workflow del plan 010

## Objetivo

Que una PR que toca ficheros de empaquetado no se quede bloqueada esperando un runner de macOS: en las PR solo se genera el instalador de Windows, y los tags `v*` siguen produciendo los instaladores de Windows y de macOS, con la firma y la notarización intactas.

## Contexto

- `.github/workflows/release.yml` (plan 010) se dispara en `pull_request` (filtrado por `paths`, que incluye el propio `release.yml`) y en `push` de tags `v*`. El job `build` («Instaladores (${{ matrix.platform }})») usa una matriz estática `include` con dos entradas: `windows-latest`/`windows`/`""` y `macos-latest`/`macos`/`--target universal-apple-darwin`.
- En las PR, el job de macOS se queda mucho tiempo en cola esperando un runner hospedado y el usuario lo cancela a mano (p. ej. en la PR #175). El usuario no tiene Mac; la verificación manual de macOS sigue pendiente en el issue #144.
- En las PR el job `create-release` y `publish-assets` ya se saltan (`if: startsWith(github.ref, 'refs/tags/v')`), y todos los pasos de firma también. `publish-assets` exige un `.dmg`, pero solo corre en tags, donde la matriz seguirá teniendo macOS.
- `ci.yml` (quality gate en `windows-latest` y `macos-latest`) **no se toca**.
- No hay scripts ni tests que lean o validen los workflows: `scripts/quality-gate.mjs` solo escanea `.yml` en busca de secretos y patrones prohibidos, y ningún `*.test.mjs` lee `.github/`.
- `docs/empaquetado.md` («Workflow de release», líneas 29–33, y el aviso de la línea 76) describe la matriz como si las dos plataformas corrieran en los PR. Se actualiza.
- El plan 010 está cerrado y su CA4 (el ensayo de PR produce también el `.dmg`) queda **sustituido** por este plan; no se reescriben planes cerrados.

### Decisión técnica: matriz construida según el evento con `fromJSON`

Contextos verificados en la documentación de GitHub Actions ([Contexts, «Context availability»](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts)): `jobs.<job_id>.strategy` admite `github, needs, vars, inputs`; `jobs.<job_id>.if` admite los mismos, **sin `matrix`**.

Alternativas descartadas:

1. **`if` a nivel de job con `matrix.platform`**: no es posible, `matrix` no existe en `jobs.<job_id>.if`.
2. **`if` en cada paso con `matrix.platform == 'macos' && github.event_name == 'pull_request'`**: el job de macOS seguiría pidiendo un runner `macos-latest` y quedándose en cola, que es justo el problema. Además ensucia todos los pasos.
3. **`exclude` condicional** (`- platform: ${{ ... && 'macos' || '' }}`): `exclude` solo actúa sobre la matriz base, y las entradas de `include` se procesan después y crean combinaciones nuevas cuando no encajan en ninguna existente ([Running variations of jobs](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/running-variations-of-jobs-in-a-workflow): un objeto de `include` que no se puede añadir sin sobrescribir un valor «is added as an additional matrix combination»). Obligaría a reestructurar la matriz y es fácil que la entrada de macOS vuelva a aparecer.
4. **Job aparte para macOS con `if: github.event_name != 'pull_request'`**: duplica las ~140 líneas de pasos.

Elegida: **`include` calculado con `fromJSON` según `github.event_name`**. Es un único cambio en el bloque `strategy.matrix`, no toca ningún paso, conserva `matrix.os`, `matrix.platform` y `matrix.args` con los mismos valores y el nombre del job sigue siendo «Instaladores (windows)» / «Instaladores (macos)». Forma exacta (una sola línea, sin comillas YAML externas):

```yaml
    strategy:
      fail-fast: false
      # En los PR solo Windows: el runner hospedado de macOS se queda en cola (plan 013).
      # En los tags v* se construyen las dos plataformas.
      matrix:
        include: ${{ fromJSON(github.event_name == 'pull_request' && '[{"os":"windows-latest","platform":"windows","args":""}]' || '[{"os":"windows-latest","platform":"windows","args":""},{"os":"macos-latest","platform":"macos","args":"--target universal-apple-darwin"}]') }}
```

Notas:
- El patrón `cond && A || B` es seguro aquí porque `A` es una cadena no vacía (nunca cae en `B` por falsedad).
- Cualquier evento que no sea `pull_request` (hoy solo `push` de tags `v*`) recibe la matriz completa: si mañana se añade otro disparador, por defecto construye las dos plataformas.
- La entrada de Windows se repite en los dos literales; se acepta a cambio de no tocar `runs-on` ni `args`.

## Criterios de aceptación

- **CA1** — Dado `release.yml` tras el cambio, cuando se extraen y se parsean con `JSON.parse` los dos literales de la matriz (comprobación `literales_matriz_validos` de T1), entonces el literal de `pull_request` es exactamente `[{"os":"windows-latest","platform":"windows","args":""}]` y el otro es exactamente `[{"os":"windows-latest","platform":"windows","args":""},{"os":"macos-latest","platform":"macos","args":"--target universal-apple-darwin"}]`.
- **CA2** — Dado `release.yml`, cuando se busca `rg -n "macos-latest" .github/workflows/release.yml`, entonces devuelve **una** línea, la de `include: ${{ fromJSON(...) }}`, y la condición de esa línea compara `github.event_name == 'pull_request'`.
- **CA3** — Dado el diff de la rama contra `main`, cuando se ejecuta `git diff main -- .github/workflows/release.yml`, entonces solo cambia el bloque `strategy` del job `build` (la matriz y sus comentarios): los disparadores `on:`, los jobs `create-release` y `publish-assets`, los pasos de firma («Resolver firma», «Importar certificado de Windows») y las verificaciones de macOS («Verificar app universal y firma», «Verificar firma Developer ID», «Verificar notarización») quedan idénticos, y `rg -n "secrets\.(APPLE|WINDOWS)" .github/workflows/release.yml` devuelve las mismas 10 líneas que en `main`.
- **CA4** — Dado el diff de la rama contra `main`, cuando se ejecuta `git diff --stat main -- .github/workflows/ci.yml`, entonces no devuelve nada.
- **CA5** — Dado `docs/empaquetado.md`, cuando se lee la sección «Workflow de release», entonces dice que en los PR solo se construye Windows (con el motivo: cola del runner hospedado de macOS) y que en los tags `v*` se construyen Windows y macOS; y el aviso de la sección «Firma» ya no afirma que el ensayo de PR verifique macOS.
- **CA6** — Dada la PR desde `chore/013-sin-instalador-macos-en-pr` (que toca `release.yml` y por tanto dispara el workflow), cuando corre `Release`, entonces en la pestaña Checks aparece un único job de build, «Instaladores (windows)», en verde, con el artefacto `instaladores-windows`; no aparece «Instaladores (macos)» (ni en cola ni cancelado), y «Borrador de release» y «Subir instaladores y SHA256SUMS» salen como `skipped`.
- **CA7** — Dado el plan aplicado, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina en verde.

## Tareas

### T1 — Matriz de `build` según el evento y documentación (developer)
- **Ficheros/módulos:** `.github/workflows/release.yml` (bloque `strategy` del job `build`), `docs/empaquetado.md` (sección «Workflow de release» y aviso de «Firma»)
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4, CA5, CA7
- **Subtareas:**
  - [x] T1.1 Sustituir `strategy.matrix.include` estático por la expresión `fromJSON` exacta de «Decisión técnica», con los dos comentarios encima de `matrix:`. Mantener `fail-fast: false`. No tocar ninguna otra línea del workflow.
  - [x] T1.2 `docs/empaquetado.md`, «Workflow de release»:
    - en **Disparadores**, cambiar «En los PR es un ensayo sin firma» por «En los PR es un ensayo sin firma **solo de Windows**», añadiendo que el runner hospedado de macOS se quedaba en cola y que macOS se construye solo en los tags `v*` (plan 013);
    - en **Job `build`**, indicar que la matriz se calcula con `fromJSON` según `github.event_name`: `pull_request` → solo `windows-latest`; cualquier otro evento (tags `v*`) → `windows-latest` y `macos-latest`. Explicar en una línea por qué no se usa `if` (`matrix` no está disponible en `jobs.<id>.if` y un `if` por paso no evita pedir el runner).
  - [x] T1.3 `docs/empaquetado.md`, aviso de «Firma» (línea 76): sustituir «Solo están verificados el ensayo en PR y los tags sin secretos (T11)» por una frase que distinga: el build de macOS (universal, `lipo`, `codesign` ad hoc) solo se verifica en los tags `v*`; el ensayo de PR cubre solo Windows.
  - [x] T1.4 Ejecutar las comprobaciones estáticas de la tabla y `node scripts/quality-gate.mjs`.
- **Tests unitarios:** no aplica. El cambio es YAML de un workflow y texto de documentación, sin lógica en `scripts/` ni en el código. Un test de `node --test` que leyese `.github/workflows/release.yml` dependería de un fichero fuera de un directorio temporal (R3) y no hay parser YAML en el repo; mismo criterio que el plan 010 T7, que verificó el workflow con comprobaciones estáticas. Ver Preguntas abiertas. En su lugar, comprobaciones estáticas deterministas (sin red, sin reloj), que el developer ejecuta y pega en su informe y el reviewer repite:

  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `literales_matriz_validos` | `node -e "const t=require('fs').readFileSync('.github/workflows/release.yml','utf8');const m=[...t.matchAll(/'(\[\{.*?\}\])'/g)].map(x=>JSON.parse(x[1]));console.log(JSON.stringify(m))"` | Imprime exactamente `[[{"os":"windows-latest","platform":"windows","args":""}],[{"os":"windows-latest","platform":"windows","args":""},{"os":"macos-latest","platform":"macos","args":"--target universal-apple-darwin"}]]` y sale con 0 (un `JSON.parse` fallido sale con 1) |
  | `macos_solo_en_rama_no_pr` | `rg -n "macos-latest" .github/workflows/release.yml` | Una sola línea, que contiene `github.event_name == 'pull_request' &&` antes del primer literal y `macos-latest` solo en el literal posterior a `\|\|` |
  | `include_es_expresion` | `rg -n "^\s+include: \$\{\{ fromJSON\(" .github/workflows/release.yml` | Una sola línea |
  | `sin_entradas_estaticas` | `rg -n "^\s+- os:" .github/workflows/release.yml` | Ninguna línea (la lista estática ha desaparecido) |
  | `secretos_sin_cambios` | `rg -c "secrets\.(APPLE\|WINDOWS)" .github/workflows/release.yml` en la rama y en `main` (`git show main:.github/workflows/release.yml \| rg -c ...`) | El mismo número (10) en ambos |
  | `diff_solo_strategy` | `git diff main -- .github/workflows/release.yml` | Todos los hunks caen dentro del bloque `strategy:` del job `build` |
  | `ci_sin_cambios` | `git diff --stat main -- .github/workflows/ci.yml` | Salida vacía |
  | `doc_pr_solo_windows` | `rg -n "solo de Windows" docs/empaquetado.md` | Al menos una línea, en la sección «Workflow de release» |
  | `gate_verde` | `node scripts/quality-gate.mjs` | Código de salida 0 |

### T2 — Verificación en la PR real (orchestrator, con el usuario)
- **Ficheros/módulos:** — (solo GitHub)
- **Depende de:** T1
- **Cubre:** CA6
- **Subtareas:**
  - [x] T2.1 Con el OK del usuario, push de `chore/013-sin-instalador-macos-en-pr` y apertura de la PR hacia `main`. Como la PR toca `release.yml`, el filtro `paths` dispara `Release`.
  - [x] T2.2 En la pestaña Checks de la PR, comprobar que el workflow `Release` muestra un único job de build, «Instaladores (windows)», en verde; que no aparece «Instaladores (macos)»; y que «Borrador de release» y «Subir instaladores y SHA256SUMS» están `skipped`. Descargar o al menos listar el artefacto `instaladores-windows` (un `.msi` y un `-setup.exe`). Alternativa por terminal: `gh pr checks <n>` no debe listar «Instaladores (macos)».
  - [x] T2.3 Comprobar que `CI` (quality gate) sigue corriendo en `windows-latest` y `macos-latest` sin cambios.
  - [x] T2.4 Anotar en este plan el número de run y el resultado.
- **Tests unitarios:** no aplica (verificación manual en GitHub).
- **Resultado (2026-12-02):** PR #176. Run de `Release` 46967980512: solo «Instaladores (windows)» (pass) con el artefacto `instaladores-windows`; sin «Instaladores (macos)»; «Borrador de release» y «Subir instaladores y SHA256SUMS» `skipped`. Run de `CI` 46967980647: quality gate en verde en `windows-latest` y `macos-latest` (el de macOS se canceló la primera vez sin runner tras 15 min y pasó al relanzarlo).

## Fuera de alcance

- Cambiar `ci.yml` o su matriz (`windows-latest`, `macos-latest`), aunque el runner de macOS de la CI también pueda tardar.
- Cambiar la firma, la notarización, los secretos o las verificaciones de macOS del job `build` en los tags.
- Verificar el camino de tags con un tag real: la rama de la matriz no-PR es idéntica a la matriz actual y se comprueba estáticamente (CA1); el siguiente `vX.Y.Z` la ejercitará.
- Añadir `workflow_dispatch` para lanzar la matriz completa a mano (ver Preguntas abiertas).
- Reescribir el plan 010 cerrado o su CA4: este plan lo sustituye en lo relativo al `.dmg` de las PR.
- La verificación manual en un Mac (issue #144).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un cambio que rompa solo el empaquetado de macOS (p. ej. `tauri.macos.conf.json`, iconos `.icns`, build universal) ya no se detecta en la PR, sino al empujar el tag | `ci.yml` sigue compilando y pasando el gate en `macos-latest`; `check-bundle.mjs` valida `tauri.macos.conf.json` en el gate de ambas plataformas. Si el tag falla, `docs/empaquetado.md` («Relanzar un tag fallido») ya describe cómo reintentar sin publicar nada: el workflow solo crea borradores |
| Error de sintaxis en la expresión `fromJSON` (comillas, `: ` en un escalar YAML) que GitHub solo detecta al ejecutar | Forma exacta fijada en el plan, sin `: ` ni `#` precedido de espacio dentro del escalar; `literales_matriz_validos` parsea los dos literales en local; la propia PR ejecuta el workflow (T2) y un error de expresión aparece como fallo del run antes de mergear |
| La rama de tags (literal largo) no se ejerce en la PR | CA1 compara el literal carácter a carácter con la matriz actual; `diff_solo_strategy` garantiza que ningún paso de firma o verificación ha cambiado |
| Un disparador futuro (p. ej. `workflow_dispatch`) cae en la rama no-PR | Es el comportamiento deseado (construir todo por defecto); queda documentado en `docs/empaquetado.md` |

## Preguntas abiertas

- **Test automático del workflow.** ¿Se quiere un test de `node --test` que lea `release.yml` y compruebe la matriz? Por defecto **no**: R3 pide no depender de ficheros fuera de un directorio temporal, no hay parser YAML en el repo y el plan 010 ya validó el workflow con comprobaciones estáticas. Si el usuario lo quiere, sería una tarea T1b con un test `matriz_pr_solo_windows` que lea el fichero versionado.
- **`workflow_dispatch` para ensayar macOS a mano.** ¿Añadir un disparador manual que construya las dos plataformas sin tag, para probar cambios de empaquetado de macOS antes de un release? Por defecto **no** (fuera de alcance); se haría en otro plan si el usuario lo pide.
