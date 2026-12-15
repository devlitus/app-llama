---
schema: memoria-plan/2
plan: 037-menores-descargas
estado: cerrado
---

# Memoria del plan 037-menores-descargas

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — is_trusted_dest no borra si dest no es base/owner/name/relative absoluta; .. en base solo cambia la base, no la cola estructural (T16)
- **aserto-por-identidad** — las esperas se comparan con la secuencia exacta, comprobada contra Attempts::record y delay_after (T1, T12)
- **condicion-sin-test** — base guardada vigente, anterior, no permitida y distinta; sin base dentro/fuera; allowed vacío; mayúsculas, separador final y verbatim tienen test (T1, T2, T4, T6, T10, T11, T18)
- **fuera-de-alcance-respetado** — solo settings.rs; allowed y base guardada siguen para T18.3 (T3, T5, T15, T17, T18)
- **limitacion-documentada** — La limitación NFC/NFD de dest_key queda descrita en Riesgos del plan 006 con un ejemplo correcto y referencia a T11.5 (T5, T11, T14, T16, T17)
- **refactor-equivalente** — tests existentes solo adaptan firmas (allowed=[T], set_models_dir con la inicial); asertos intactos salvo el refuerzo previsto de library.rs (T3, T4, T5, T6, T7, T8, T9, T11, T13, T14, T18)
- **renombrado-final-atomico** — enqueue lee models_dir una sola vez y lo pasa a build_files y a la unidad; apply_models_dir avisa al gestor dentro del cerrojo de ajustes y tras guardar (T13, T18)
- **tdd-verificado-por-mutacion** — desviaciones de mutación declaradas (safe_join solo detectable en Windows por nombre_que_d1; unidad sin base por cancelar_pausada) aceptadas: cada rama sigue cubierta por al menos un test (T1, T2, T4, T6, T7, T8, T9, T10, T11, T12, T13, T14, T15, T16, T18)

### Errores

- **condicion-sin-test** — settings.rs:96 quitar !previous.contains(&old) no rompe ningun test (minor, sin issue) (T1, T9, T11, T18)
- **limitacion-documentada** — fs4 en Windows resuelve el volumen con GetVolumePathNameW y available() devuelve Ok para una ruta relativa inexistente; el plan asume Err (T13)
- **referencia-tarea-ajena** — la fila de Riesgos remite a dest_key con «(T5)», que en el plan 006 es la transferencia; dest_key está en T11.5 (minor) (T17)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ad67802018f673610 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ab3f7e0055d4588ec | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ab54bd0880de41382 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ae987838c7cc02997 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a56b16b6a347c59c7 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a6741e8909d167eea | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a194b85ffe79c5364 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | ad08d7e48472f21d3 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a1617fa82a0e90d4a | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | aefdf8a2b356acba1 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ab3cbf04560be0b76 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a8cf884b14bd35b76 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a03fd2aedfeb3b443 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-15 | 1 | ad95ee2f8bd8fbda5 | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a63cd77ea18f7b4c7 | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 2 | ad397019f0dacfa25 | verde | APPROVED |

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a03df7e086dac2958 | verde | APPROVED |

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a76e9d2f52438e074 | verde | APPROVED |

## T16

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | acd98a1bf60669b24 | verde | APPROVED |

## T17

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a867c23fda0a3139f | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a25efb5131e73b732 | verde | APPROVED |

## T18

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a5a4e2af4b0419150 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | ae13f774a07397f2c | verde | CHANGES_REQUESTED |
| 3 | 2026-12-15 | 1 | a3d6894c49c782be1 | verde | APPROVED |
| 4 | 2026-12-15 | 1 | a2d8bb244a9ea6b61 | verde | APPROVED |
