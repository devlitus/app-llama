---
schema: memoria-plan/2
plan: 047-menores-empaquetado-ci
estado: abierto
---

# Memoria del plan 047-menores-empaquetado-ci

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a02cfd6be3f41fc9a | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 del plan 047: bundle-config tolera plataformas ausentes, mensajes explícitos de identifier/productName, parseConfigJson y tests de categoría.
- C1 · reviewer · T2 del 047 aprobada: plataformas ausentes como {}, mensajes exactos de identifier/productName, parseConfigJson y tests de categoria; gate verde y check-bundle OK.

### Decisiones

- **aserto-por-identidad** — los tests nuevos comparan mensajes exactos y prefijos completos, como exige la tabla del plan. (C1)
- **refactor-equivalente** — readJson de check-bundle delega en parseConfigJson (parseo puro y testeable) sin cambiar la interfaz del CLI. (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-17 | 1 | a5078f9b2163fd6ce | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 del plan 047: tests de release-version (minor, ceros iniciales, mensajes, prefijo de tag) y stdio con stderr capturado en readAllTags.
- C1 · reviewer · T3 aprobada; 7 tests de release-version verificados por mutacion en copia y stdio pipe en readAllTags

### Decisiones

- **aserto-por-identidad** — los tests de metadata pasan de Error a regex del mensaje exacto (C1)
- **tdd-verificado-por-mutacion** — cada test nuevo o ajustado falla con su mutacion de la tabla (MAX_MINOR, grupos minor/patch, includes, mensajes de metadata) (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | abdeca4151bb30c7c | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 del plan 047: cinco tests de signing-env (3 nuevos de regex, 1 nuevo mac, 1 ampliado) sin tocar el código; gate en verde
- C1 · reviewer · T4 aprobada sin hallazgos: CA8 cubierto, 5 mutaciones detectadas sobre copia temporal, signing-env.mjs sin cambios y gate en verde

### Decisiones

- **tdd-verificado-por-mutacion** — cada mutación de la tabla de T4 hace fallar el test previsto; sin mutar pasan los 24 tests de signing-env (C1)

### Errores

- (ninguno)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ac9fc8e0d32786161 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 implementada: installerFileName, parsePathsArg, parseSha256SumsLine, selectArtifacts y mergeSums en la lib; CLI solo delega; gate verde
- C1 · reviewer · T5 aprobada en el ciclo 1; CA9 y CA10 cubiertos, gate verde y sin hallazgos dentro del alcance

### Decisiones

- **limitacion-documentada** — el select del CLI con array valido queda sin ejecutar de punta a punta por el hook R11; cableado revisado por lectura (#335) (C1)
- **refactor-equivalente** — merge da salida identica a HEAD por CLI; en select, mismo orden seleccion, mkdir, copia y sumas (C1)
- **tdd-verificado-por-mutacion** — 14 mutaciones sobre una copia temporal, todas detectadas por los tests (C1)

### Errores

- (ninguno)

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | ae057d7f236ef80de | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | adc38f45bd129ecec | verde | APPROVED |

### Resúmenes

- C1 · developer · escapeMentions escapa las comillas sin pareja y respeta tramos de varias comillas; helper missingNulError
- C1 · reviewer · escapeMentions cumple D6 y CA11/CA12; faltan dos tests que fijen el cierre exacto y el tramo más corto
- C2 · developer · T6 ciclo 2, dos tests de tramos de código en release-notes sin cambiar la implementación; gate verde
- C2 · reviewer · T6 ciclo 2 aprobada; los dos tests nuevos detectan las tres mutaciones del ciclo 1 y la implementación no cambia

### Decisiones

- **condicion-sin-test** — cubiertos el *? perezoso y los (?<!`) y (?!`) de cierre de CODE_SPAN_OR_LONE_RUN (C2)
- **refactor-equivalente** — sinSeparador pasa a missingNulError sin otros cambios (#296) (C1)
- **tdd-verificado-por-mutacion** — codicioso y ambos lookaround de cierre hacen fallar el test previsto; el lookbehind de apertura es una mutación equivalente (C1, C2)

### Errores

- **condicion-sin-test** — sobreviven el emparejamiento codicioso (mención entre dos tramos) y el cierre dentro de una racha más larga (#297) (C1 · #297)
- **menciones-comilla-suelta** — una comilla invertida sin pareja dejaba menciones sin escapar o mal emparejadas (#297) (C1 · #297)
