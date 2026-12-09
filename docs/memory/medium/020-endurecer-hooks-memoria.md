---
schema: memoria-plan/2
plan: 020-endurecer-hooks-memoria
estado: abierto
---

# Memoria del plan 020-endurecer-hooks-memoria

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

### Resúmenes

- C1 · developer · T1 plan 020 (#11): M7 en memory-touch detecta CLI por comodin o variable tras un interprete; INTERPRETER exportado
- C1 · reviewer · T1 plan 020 M7 correcto para los casos del plan, pero quedan dos evasiones textuales de la CLI; gate verde
- C2 · developer · T1 C2: M7 trata comilla invertida como $( y una orden-expansión como posible intérprete (#226, #227).
- C2 · reviewer · T1 plan 020 C2 cierra las sondas de 226 y 227 pero quedan evasion por prefijo sintactico y falso positivo con comillas invertidas; gate verde
- C3 · developer · C3 de T1 (#227, #228): prefijos sintácticos en M7 y comilla invertida solo como sustitución en M7 (fuera de comillas simples y de heredocs de datos)
- C3 · reviewer · T1 plan 020 C3 cierra 226, 227 y 228 con el hook real, pero el descarte de heredocs y los prefijos con opciones abren evasiones; gate verde
- C4 · developer · T1 ciclo 4: heredocs por lista blanca (shell-heredoc) y deteccion general de interprete con expansion por patron (shell-expansion)
- C4 · reviewer · T1 plan 020 C4 cierra 226, 227, 228, 229 y 230 con el hook real y el flujo normal sigue permitido, pero quedan tres evasiones textuales de M7; gate verde
- C5 · developer · T1 C5: continuación de línea, paréntesis de PowerShell y ruta armada por variables tras intérprete en expansión (#231-#233); EXPANSION_CHAR deja de exportarse.
- C5 · reviewer · T1 plan 020 C5 cierra las sondas de 231, 232 y 233 y el flujo normal sigue permitido, pero quedan dos evasiones textuales; gate verde
- C6 · developer · ciclo 6 de T1: continuacion de linea sin espacio (#234) y regla de expansion pura en cualquier posicion tras envoltorios (#235)
- C6 · reviewer · T1 plan 020 C6 cierra 234 y 235 con el hook real, 226-233 siguen cerrados y el flujo normal pasa, pero quedan evasiones textuales por cabecera y division de palabras; gate verde

### Decisiones

- **analizador-null-ante-duda** — la lista blanca de heredocs de datos en shell-heredoc (cat desnudo, gh body-file, commit con cat entre comillas) es correcta y no deja pasar consumidores que ejecutan (C3, C4)
- **limitacion-documentada** — los falsos positivos de envoltorio con orden literal y dos variables (nice cp, xargs echo) caen en la decision 2 (C1, C2, C3, C5, C6)
- **refactor-equivalente** — Orden en expansión pura (tras asignaciones y prefijos como env/then) con argumentos con variable se trata como intérprete+CLI; paréntesis separan palabras al buscar ruta de CLI. (C1, C5)
- **tdd-verificado-por-mutacion** — tests de #234 y #235 confirmados en rojo antes del codigo (C2, C3, C6)

### Errores

- **aserto-debil** — El probe de powershell -Command se deniega por código en línea, no por forma de CLI: se movió a assertAllDenied (#231 #232 #233). (C3, C5 · #228, #231, #232, #233)
- **evasion-comillas-invertidas** — la sustitucion con comillas invertidas esquiva M7 porque variantsOf las quita antes #226 (C1 · #226)
- **evasion-continuacion-linea** — la continuacion de linea se sustituye por espacio y no por nada, asi que partir el nombre del interprete o de la CLI llega a la CLI, incluso close como developer #234 (C4, C5 · #231, #234)
- **evasion-division-de-palabras** — una sola variable con espacios o parametros especiales con sufijo arma interprete y ruta y esquiva M7 #237 (C6 · #237)
- **evasion-heredoc-ejecutado** — heredoc entrecomillado canalizado a bash, evaluado con eval o leido con source esquiva M7, comprobado con el hook real #229 (C3 · #229)
- **evasion-interprete-en-variable** — redireccion previa, function f con llave, f con espacio antes de parentesis, case, coproc, find -exec o envoltorio fuera de lista esquivan M7 #236 (C1, C2, C3, C4, C5, C6 · #227, #230, #233, #235, #236)
- **evasion-subexpresion-powershell** — la subexpresion con parentesis de PowerShell tras node esquiva M7, tambien via powershell -Command desde Bash #232 (C4 · #232)
- **falso-positivo-comillas-invertidas** — convertir toda comilla invertida en sustitucion bloquea commits e issues con Markdown #228 (C2 · #228)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a8a294d02d8162ea0 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 020: toda excepcion en stopDecisionFor bloquea; 4 tests de politica y 1 e2e del hook
- C1 · reviewer · T2 aprobada: stopDecisionFor bloquea ante cualquier excepción de decide; CA4 y CA5 cubiertos por unitarios y por el test de punta a punta del hook

### Decisiones

- **condicion-sin-test** — el test e2e exige status 2, lo que prueba que la rama temporal se detecta como plan activo y no pasa en abierto (C1)
- **refactor-equivalente** — eliminado el import PreconditionError de memory-stop.mjs, ya sin uso (C1)
- **tdd-verificado-por-mutacion** — en rojo solo parada_error_inesperado_bloquea (TypeError); el resto ya estaba en verde por T7 del plan 001 (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a841323ac4d47364f | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 hecha: MIN_ABBREVIATION=1 y 4 tests nuevos; en rojo solo politica_git_abreviatura_minima
- C1 · reviewer · MIN_ABBREVIATION=1 cierra las abreviaturas cortas de opciones git; CA6 y CA7 cubiertos, gate verde

### Decisiones

- **limitacion-documentada** — git diff no acepta --ou ni --ex y git grep rechaza --o por ambiguo; se deniegan igual como defensa (C1)
- **refactor-equivalente** — El guard length>=2+MIN excluye "--" (fin de opciones) sin caso especial (C1)
- **tdd-verificado-por-mutacion** — con MIN_ABBREVIATION=3 --o y --ex pasan; politica_git_abreviatura_minima lo detecta (C1)

### Errores

- **comentario-impreciso** — el ejemplo del comentario de isForbiddenLongOption (--o por --output) no lo acepta git real; minor (C1)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-09 | 1 | a5bf220070964b0bf | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 verificación final: gate verde, --op confirmado en git, Resultado del plan y limitación textual en R11
- C1 · reviewer · T4 plan 020 aprobada: gate verde, limitacion en R11 y Resultado fieles a la memoria y a las issues; T1 bloqueada reflejada

### Decisiones

- **fuera-de-alcance-respetado** — Resultado añadido al final del plan sin marcar casillas ni Estado (C1)
- **limitacion-documentada** — R11 recoge la politica textual, la autoridad de memory.mjs check en gate y CI y los huecos #234 y #235 abiertos en #11 (C1)

### Errores

- **resultado-impreciso** — el comodin previo a T1 no se comprobo fuera de Claude Code como pedia T4.2 y la memoria no registra esa confirmacion; minor (C1)
