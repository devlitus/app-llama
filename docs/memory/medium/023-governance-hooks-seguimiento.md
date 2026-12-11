---
schema: memoria-plan/2
plan: 023-governance-hooks-seguimiento
estado: cerrado
---

# Memoria del plan 023-governance-hooks-seguimiento

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — las alternativas de llaves tratan * y ? como comodines, así la variable sustituida por * no se escapa (#256) (T1)
- **aserto-por-identidad** — sondas de 255 y 256 verificadas contra el hook real y su expansion con printf en Git Bash (T1)
- **fuera-de-alcance-respetado** — solo cambian los cinco ficheros de T1 y del test existente solo sale el caso movido por T1.4 (T1)
- **limitacion-documentada** — x con IFS pegado a M y N es una palabra con varias expansiones, alcance de T2 (D3), no de T1 (T1)
- **refactor-equivalente** — se parte por paréntesis siempre (seguro) y node -e "log(2*3)" se evita exigiendo variable en las piezas tras un intérprete literal (T1)
- **tdd-verificado-por-mutacion** — redirecciones pegadas a la ruta verificadas contra el hook real, incluidas clobber y descriptor con nombre; todas se niegan (T1)

### Errores

- **analizador-null-ante-duda** — trimShellDelimiters solo quita el parentesis inicial y time( o if( o f()( pegados ocultan el interprete en variable, 255 sigue abierta (#255) (T1 · #253, #255)
- **aserto-debil** — #255 parentesis pegado al interprete en variable esquivaba M7 (T1 · #253, #254, #255)
- **condicion-sin-test** — braceAlternatives no admite llaves anidadas y templateOf corta por la barra dentro de llaves, 256 sigue abierta (#256) (T1 · #252, #256)
- **limitacion-documentada** — falso positivo de parentesis en codigo en linea tras interprete sin test ni documentar (#257) (T1 · #257)
- **reserva-sin-test** — mayComposeCliPath exige dos variables y deja pasar una ruta con literal y una variable tras interprete en variable fuera de cabecera, clase de #236 sin cubrir ni documentar (#252) (T1 · #236, #252)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-10 | 1 | a22da40f66ffeb07b | verde | CHANGES_REQUESTED |
| 2 | 2026-12-10 | 1 | a9c0037ecf0104792 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-10 | 1 | a6c247e734ee75f12 | verde | CHANGES_REQUESTED |
| 4 | 2026-12-10 | 1 | ae1e170ce20311865 | verde | CHANGES_REQUESTED |
| 5 | 2026-12-10 | 1 | aa86bf21035094ded | verde | CHANGES_REQUESTED |
| 6 | 2026-12-11 | 0 | cierre-usuario | verde | APPROVED |
