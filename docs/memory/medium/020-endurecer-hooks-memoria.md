---
schema: memoria-plan/2
plan: 020-endurecer-hooks-memoria
estado: cerrado
---

# Memoria del plan 020-endurecer-hooks-memoria

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — la lista blanca de heredocs de datos en shell-heredoc (cat desnudo, gh body-file, commit con cat entre comillas) es correcta y no deja pasar consumidores que ejecutan (T1)
- **condicion-sin-test** — el test e2e exige status 2, lo que prueba que la rama temporal se detecta como plan activo y no pasa en abierto (T2)
- **deuda-aceptada-usuario** — 236 y 237 quedan como limite documentado en R11 por decision del usuario; 11 cerrada y 236 y 237 abiertas como seguimiento (T1)
- **fuera-de-alcance-respetado** — Resultado añadido al final del plan sin marcar casillas ni Estado (T4)
- **limitacion-documentada** — R11 recoge la politica textual, la autoridad de memory.mjs check en gate y CI y los huecos #234 y #235 abiertos en #11 (T1, T3, T4)
- **refactor-equivalente** — El guard length>=2+MIN excluye "--" (fin de opciones) sin caso especial (T1, T2, T3)
- **tdd-verificado-por-mutacion** — con MIN_ABBREVIATION=3 --o y --ex pasan; politica_git_abreviatura_minima lo detecta (T1, T2, T3)

### Errores

- **aserto-debil** — El probe de powershell -Command se deniega por código en línea, no por forma de CLI: se movió a assertAllDenied (#231 #232 #233). (T1 · #228, #231, #232, #233)
- **comentario-impreciso** — el ejemplo del comentario de isForbiddenLongOption (--o por --output) no lo acepta git real; minor (T3)
- **evasion-comillas-invertidas** — la sustitucion con comillas invertidas esquiva M7 porque variantsOf las quita antes #226 (T1 · #226)
- **evasion-continuacion-linea** — la continuacion de linea se sustituye por espacio y no por nada, asi que partir el nombre del interprete o de la CLI llega a la CLI, incluso close como developer #234 (T1 · #231, #234)
- **evasion-division-de-palabras** — una sola variable con espacios o parametros especiales con sufijo arma interprete y ruta y esquiva M7 #237 (T1 · #237)
- **evasion-heredoc-ejecutado** — heredoc entrecomillado canalizado a bash, evaluado con eval o leido con source esquiva M7, comprobado con el hook real #229 (T1 · #229)
- **evasion-interprete-en-variable** — redireccion previa, function f con llave, f con espacio antes de parentesis, case, coproc, find -exec o envoltorio fuera de lista esquivan M7 #236 (T1 · #227, #230, #233, #235, #236)
- **evasion-subexpresion-powershell** — la subexpresion con parentesis de PowerShell tras node esquiva M7, tambien via powershell -Command desde Bash #232 (T1 · #232)
- **falso-positivo-comillas-invertidas** — convertir toda comilla invertida en sustitucion bloquea commits e issues con Markdown #228 (T1 · #228)
- **resultado-impreciso** — el comodin previo a T1 no se comprobo fuera de Claude Code como pedia T4.2 y la memoria no registra esa confirmacion; minor (T1, T4)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | adb268e14cde1172a | rojo | CHANGES_REQUESTED |
| 2 | 2026-12-09 | 1 | acc5ad309c659f95f | verde | CHANGES_REQUESTED |
| 3 | 2026-12-09 | 1 | a9c6252e1db24b5e7 | verde | CHANGES_REQUESTED |
| 4 | 2026-12-09 | 1 | a63efb19e95deb036 | verde | CHANGES_REQUESTED |
| 5 | 2026-12-09 | 1 | a692cb45c33095310 | verde | CHANGES_REQUESTED |
| 6 | 2026-12-09 | 1 | a06c6570f10736728 | verde | CHANGES_REQUESTED |
| 7 | 2026-12-09 | 0 | ab6e6d53d12568d4d | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a8a294d02d8162ea0 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a841323ac4d47364f | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a5bf220070964b0bf | verde | APPROVED |
