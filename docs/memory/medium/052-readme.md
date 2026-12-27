---
schema: memoria-plan/2
plan: 052-readme
estado: abierto
---

# Memoria del plan 052-readme

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | 1 | afb33273f967f7edd | verde | CHANGES_REQUESTED |
| 2 | 2026-12-27 | 1 | acd6a74c4bc9207ce | verde | APPROVED |

### Resúmenes

- C1 · developer · README para usuarios creado; gate en verde; badges de versión y descargas sin verificar por fallo de shields.io
- C1 · reviewer · README correcto en enlaces, badges y greps; dos imprecisiones menores frente a la app
- C2 · developer · Ciclo 2 de T1: README corrige Explorar (versión recomendada por modelo) y avisa de las condiciones de acceso.
- C2 · reviewer · Los dos menores del ciclo 1 están corregidos y coinciden con la app; greps, enlaces, badges y gate correctos

### Decisiones

- **fuera-de-alcance-respetado** — Solo cambian las líneas 34 y 48 del README; T2 (licencia) no se adelanta. (C2)
- **limitacion-documentada** — CA7 queda para el orchestrator tras el push; sin tests por la excepción a R4 del plan (C1, C2)

### Errores

- **readme-impreciso** — README.md:34 promete recomendar un modelo; la app recomienda una versión dentro de cada modelo (C1)
- **requisito-omitido** — README.md:48 omite que los modelos restringidos exigen aceptar sus condiciones en la web además del token (C1)
