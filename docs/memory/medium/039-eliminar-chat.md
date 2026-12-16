---
schema: memoria-plan/2
plan: 039-eliminar-chat
estado: abierto
---

# Memoria del plan 039-eliminar-chat

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a88640f8df08fa1e7 | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 del plan 039: UI sin seccion Chat ni historial; 5 secciones, tests actualizados, gate verde.
- C1 · reviewer · T1 retira la sección Chat, su vista y lib/chat y lib/history de la UI; gate verde y CA1-CA3 cubiertos por tests

### Decisiones

- **fixture-ampliado** — el mock de app_no_invoca_comandos_retirados añade runtime_*, hf_token_status y app_info para que Ajustes no rechace; no debilita la aserción (C1)
- **fuera-de-alcance-respetado** — serverRunning en lib/server y la excepción de eslint quedan para T4 y T2 según el plan (C1)

### Errores

- (ninguno)

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ae8fc1ce2912bf355 | verde | APPROVED |

### Resúmenes

- C1 · developer · T2 del plan 039: quitadas markdown-it, excepcion ESLint de MessageBubble y clases .align-* con su test; gate verde.
- C1 · reviewer · T2 quita markdown-it (package.json y lock con sus 6 transitivas), la excepción ESLint de MessageBubble y .align-* de app.css; test nuevo cubre CA8 UI y gate verde

### Decisiones

- **aserto-por-identidad** — app_css_sin_alineaciones_de_markdown comprueba ausencia por selector exacto con ruleBody y protege .badge y .error-message, que siguen en uso (C1)
- **fuera-de-alcance-respetado** — el diff solo toca los 5 ficheros de T2 más el plan; comandos Tauri, server_running y core quedan para T3-T5 (C1)

### Errores

- (ninguno)

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | acb1d4a403949c950 | verde | APPROVED |

### Resúmenes

- C1 · developer · T3 del plan 039: retirados comandos chat_* e history_*, su estado gestionado, sus ficheros y rusqlite de dev-dependencies de src-tauri.
- C1 · reviewer · T3 retira 10 comandos chat_*/history_*, su estado gestionado, los modulos y rusqlite de dev-deps de src-tauri; gate verde

### Decisiones

- **aserto-por-identidad** — ipc_comandos_retirados_no_existen exige assert_eq con "Command X not found" por comando (C1)
- **fuera-de-alcance-respetado** — server_running (T4) y chat/history/rusqlite del core (T5) intactos (C1)

### Errores

- (ninguno)

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | af67741351733acfa | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ad8e8626dfb648763 | verde | APPROVED |

### Resúmenes

- C1 · developer · T4 hecha: eliminados server_running, RunningServer, running(), Run.profile/model_file y su API en la UI; launch recibe solo el puerto.
- C1 · reviewer · T4 quita server_running, RunningServer, running() y campos de Run; launch recibe solo profile.port y el sondeo de salud sigue en el mismo puerto; gate verde
- C2 · developer · ciclo 2 de T4, partido el comentario de cabecera de types.ts en dos líneas
- C2 · reviewer · ciclo 2 de T4: comentario de cabecera de types.ts partido en dos lineas, sin otros cambios; gate verde

### Decisiones

- **fuera-de-alcance-respetado** — modulos chat/history, history_bench y rusqlite intactos para T5 (C1)
- **refactor-equivalente** — la correccion solo reformatea el comentario y no quedan referencias a RunningServerInfo (C1, C2)

### Errores

- **comentario-sin-reflujo** — minor: cabecera de ui/src/lib/server/types.ts linea 3 queda en 163 caracteres frente a ~98 del resto, sin reflujo tras quitar el nombre del test (C1)

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab6d754992704e2ca | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a3cd34793b1b84735 | verde | APPROVED |

### Resúmenes

- C1 · developer · T5 core: borrados chat, history y history_bench; rusqlite fuera de core, workspace y Cargo.lock; gate verde.
- C1 · reviewer · T5 borra chat/history/history_bench y rusqlite; lock limpio, gate verde, chat_template intacto y nada toca history.db
- C2 · developer · T5 ciclo 2: quitadas las features json y stream de reqwest en el workspace, solo las usaba el chat; Cargo.lock regenerado y gate verde.
- C2 · reviewer · Ciclo 2 de T5: features json/stream de reqwest retiradas; cargo tree confirma solo default (rustls, http2, charset, system-proxy) y el gate queda verde.

### Decisiones

- **fuera-de-alcance-respetado** — Solo se toca la declaración de reqwest en el workspace; descargas y hf siguen con response.chunk() y TLS rustls por defecto. (C1, C2)

### Errores

- **dependencia-huerfana** — Cargo.toml:17 reqwest features json y stream quedan sin uso tras borrar chat (minor, fuera de alcance) (C1)
