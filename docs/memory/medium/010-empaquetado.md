---
schema: memoria-plan/2
plan: 010-empaquetado
estado: cerrado
---

# Memoria del plan 010-empaquetado

## Patrones del plan

### Decisiones

- **aserto-por-identidad** — el thumbprint se valida por argv real de node con objetos simulados (cadena, único, cero) (T1, T5, T7, T8, T9)
- **condicion-sin-test** — paso 8 de la checklist usa Obtener información en Finder, porque el título de la ventana no lleva versión (T10)
- **fuera-de-alcance-respetado** — gh release upload por tag encontró el borrador; no hizo falta la alternativa por release_id (T1, T2, T3, T4, T5, T7, T8, T9, T11)
- **limitacion-documentada** — macOS verificado solo por CI (lipo universal, codesign adhoc); checklist-prueba-mac.md pendiente por decisión del usuario (T3, T5, T6, T7, T8, T9, T10, T11)
- **refactor-equivalente** — Thumbprint pasado como escalar desde $signing[0] tras filtrar HasPrivateKey; el error solo incluye el recuento (#158) (T1, T9)
- **tdd-verificado-por-mutacion** — parsePaginatedReleases: 9 de 10 mutantes muertos; el superviviente (inString final) es casi equivalente (T4, T5, T6, T8)
- **validacion-hex-estricta** — Hash validado con /^[0-9a-fA-F]{64}$/ y errores que nombran el fichero. (T6)

### Errores

- **accion-sin-token** — tauri-action@v1 exige env GITHUB_TOKEN para subir con releaseId; sin él el build falla en todos los tags (#156) (T8 · #156)
- **always-impide-cancelar** — build usa always() en vez de !cancelled(): cancelar el run no detiene los builds en curso (T8)
- **array-a-argumentos-nativos** — $certificate.Thumbprint de Import-PfxCertificate con cadena se expande en varios argumentos y desplaza la ruta de salida #158 (T9 · #158)
- **aserto-debil** — docs/empaquetado.md:43 resume el if de build como pseudoexpresion (result == 'success' || 'skipped'), minor sin issue (T4, T5, T6, T7, T8 · #155, #156)
- **cli-depende-de-cwd** — check-release-tag.mjs no fija cwd a la raíz con node:path (minor) (T4)
- **condicion-sin-test** — sin test que rompa al quitar la validación de versión en checkTag (CA6: v256.0.0, prerelease) (major); tampoco para el límite minor 255 ni el cero inicial en minor (minor) (T1, T3, T4 · #146)
- **diagnostico-perdido** — codesign/spctl capturados en $() con set -e salen sin imprimir la salida cuando fallan (T9)
- **doc-inexacta** — "está dañada" remite a los pasos de Ajustes, que macOS no ofrece en ese caso, y la lista del directorio de datos omite library.json (T10)
- **reserva-sin-test** — CLI select/merge y parseSumsLine sin test automatico; --paths no array da "paths.filter is not a function" (minor) (T5, T6)
- **tauriscript-doble-separador** — tauri-action añade su propio -- con npm; el -- de tauriScript envia --target a cargo #155 (T7 · #155)
- **token-escritura-en-pr** — build con contents write y checkout con credenciales persistidas expone un token de escritura a npm ci y build.rs, también en los PR (T8)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae5ba54fd439b1398 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a0c02902d9005e652 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a84e20113a383c358 | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a73dec33f361a60d2 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | af7d976dca2e2cfb5 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | afa8aaf73ab74cfe8 | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | accb0dfe14230efac | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a99996c43754c3a64 | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a2b7074dc03e66018 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a52b67bc45723ed55 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a5747626b722e6c66 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | aa92b4eb47bb08dfb | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | ae36648f7ee128d62 | verde | CHANGES_REQUESTED |
| 2 | 2026-11-29 | 1 | a1c30034eebb44307 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-11-29 | 1 | a8f316bdf857705c6 | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-14 | 0 | ade8e1641bdfc2b6c | rojo | APPROVED |
