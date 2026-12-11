---
schema: memoria-plan/2
plan: 024-menores-ui
estado: abierto
---

# Memoria del plan 024-menores-ui

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | aa7b6335f80d191c0 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 024: formatCount, formatSpeed (métricas), formatParams y formatBytes comparan con el valor ya redondeado antes de subir de unidad.
- C1 · reviewer · T1 aprobada: formatCount, formatSpeed, formatParams y formatBytes suben de unidad según el valor redondeado; los 8 tests de CA1 están presentes y el gate está en verde

### Decisiones

- **fuera-de-alcance-respetado** — Solo se tocaron los 8 ficheros de T1; docs/architect no es de la tarea aunque la sesión del developer lo liste (C1)
- **refactor-equivalente** — Barrido exhaustivo con node de los cuatro umbrales: no queda ningún «1000 mil», «1000 M», «1024,0 KiB/MiB» ni «10,0 tok/s» (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-11 | 1 | a72036e78e7dc2d0d | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 plan 024: panel de perfil con fallo de carga y Reintentar, clase profile-number con grid-column 2, selector Modelo bloqueado durante el guardado.
- C1 · reviewer · T2 plan 024 aprobada: fallo de carga con Reintentar, profile-number en columna 2 y selector bloqueado al guardar; gate verde, tres menores.

### Decisiones

- **condicion-sin-test** — la guarda de selectModel con profileBusy y el error=null de retryProfile no tienen test propio; se aceptan como menores porque el select deshabilitado ya cubre CA5. (C1)
- **limitacion-documentada** — durante el reintento el panel sigue mostrando el fallo sin feedback de carga; el plan no lo fija y se acepta. (C1)
- **refactor-equivalente** — loadProfile unifica el descarte por peticion obsoleta con return temprano al fijar draft y profileLoadFailed. (C1)

### Errores

- **aserto-debil** — perfil_que_falla_ofrece_reintentar usa toHaveTextContent("x") (subcadena) y no comprueba que la alerta desaparece tras reintentar con exito. (C1)
