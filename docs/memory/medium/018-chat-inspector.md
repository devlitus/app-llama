---
schema: memoria-plan/2
plan: 018-chat-inspector
estado: abierto
---

# Memoria del plan 018-chat-inspector

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-05 | 1 | af55ca2346cd426fc | verde | APPROVED |

### Resúmenes

- C1 · developer · T1 plan 018: Chat en div.chat con cabecera, Composer de icono, chat.css propio y reglas del chat fuera de app.css
- C1 · reviewer · T1 aprobada; columna de chat, compositor de icono y chat.css cumplen CA3, CA12 y la parte de CA1, gate verde

### Decisiones

- **aserto-por-identidad** — la cabecera se interpreta como h1 "Chat" mas botón hermano "Nueva conversación"; el h1 con botón dentro no tendría sentido (C1)
- **csp-estricta** — sin style= en burbuja ni compositor; .visually-hidden sin overflow para respetar chat_overflow_acotado de T2 (C1)
- **limitacion-documentada** — .system-prompt textarea pasa a chat.css de forma transitoria; T2 debe borrarla al quitar el details (C1)
- **refactor-equivalente** — .visually-hidden con clip-path sin overflow es válido y no interfiere con chat_overflow_acotado de T2 (C1)

### Errores

- (ninguno)
