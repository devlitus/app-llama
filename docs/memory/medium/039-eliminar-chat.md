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
