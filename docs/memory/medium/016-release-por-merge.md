---
schema: memoria-plan/2
plan: 016-release-por-merge
estado: cerrado
---

# Memoria del plan 016-release-por-merge

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — asuntos no convencionales, tipos en mayúsculas, ámbito vacío o en mayúsculas y pies sin espacio tras los dos puntos devuelven null o no cuentan como breaking, como pide el plan (T1)
- **condicion-sin-test** — condiciones de job verificadas por análisis de escenarios (PR, main con y sin release, tag) y comprobaciones estáticas; validación en vivo queda para CA11/CA12 (T6, T7)
- **formato-version-dual** — versiones y tags se validan con checkReleaseVersion antes de comparar o volcar a GITHUB_OUTPUT; solo baseVersion con release=false sale sin validar (viene de cargo, semver sin saltos de línea) (T2)
- **fuera-de-alcance-respetado** — R9 gana solo una viñeta; commit-msg no depende de su texto y sigue coherente (T2, T4, T5, T6, T7, T8, T9)
- **limitacion-documentada** — CA11 (tag manual) queda verificado solo estáticamente (T7.4, T8) por decisión del usuario; CA12 se verifica tras el merge en comentario de PR #197 (T10.4), compatible con cerrar el plan (T4, T5, T6, T7, T9, T10)
- **limite-incluye-elipsis** — el truncado cuenta la linea "- … y N cambios mas" y el pie; N = entradas omitidas, verificado por test (T3)
- **refactor-equivalente** — Los 5 tests de checkTag eliminados quedan cubiertos por tag_manual_* (prerelease, sin v, excede msi, no mayor) y checkReleaseVersion. (T1, T4, T5)

### Errores

- **aserto-debil** — empaquetado.md, viñeta «La versión vive en el tag»: cita dos veces los tests que fijan 0.1.0 (minor, redacción redundante) (T5, T9)
- **condicion-sin-test** — Los CLI no tienen tests: un literal roto en check-release-tag.mjs pasó el gate y solo lo vio la ejecución manual (T5)
- **doc-inexacta** — empaquetado.md:80 y :87 afirman que main está protegida y que solo se entra por PR con CI; la API dice Branch not protected y rulesets vacíos (T9)
- **reserva-sin-test** — success() implícito saltaba publish-release/publish-assets por ancestros skipped; corregido, ver #193 y #194 (T1, T3, T5, T6, T7 · #191, #193, #194)
- **skip-transitivo-needs** — success() implicito evalua ancestros transitivos: publish-release se salta en main (#193) y publish-assets en tags desde T6 (#194) (T7 · #193, #194)
- **validacion-nivel-por-prototipo** — applyBump usa `level in LEVEL_RANK` y acepta "toString"/"constructor" como patch; minor, no alcanzable desde planRelease (T2)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | ab0ad13121245fabc | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a37e63974f7eca5f2 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-03 | 1 | a76c9c6e2cea07758 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ae6e3ca0859cd8227 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a1bcdec61af4260db | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | a5fbb0df909e2291f | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a1775ea7b16c09270 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ab8d5f80d1aaff752 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a574e6d231cd8c88e | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | aab2be5257afae7d7 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 1 | ae3ee9b2128367ef5 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-04 | 1 | a9426a5afe83c1515 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-04 | 0 | abfda2479d1e3df11 | verde | APPROVED |
