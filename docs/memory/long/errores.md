---
schema: memoria-larga/1
tipo: errores
---

# Errores recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **aserto-debil** — Con estado limpio history_list se llama 2 veces (refresco y apertura por defecto) en nueva_aparece_primera; el 1 anterior dependia de la contaminacion (#289) (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 010-empaquetado, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas, 016-release-por-merge, 017-ejecutar-consola, 018-chat-inspector, 019-ajustes-subnavegacion, 020-endurecer-hooks-memoria, 021-endurecer-push-guard, 023-governance-hooks-seguimiento, 024-menores-ui, 025-menores-hf, 027-historial-conversaciones)
- **condicion-sin-test** — el test del gate ignoraba el status y pasaba vacío si el gate no llegaba a importar (#324) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 010-empaquetado, 015-biblioteca-tarjetas, 016-release-por-merge, 017-ejecutar-consola, 018-chat-inspector, 021-endurecer-push-guard, 022-push-guard-seguimiento, 023-governance-hooks-seguimiento, 024-menores-ui, 027-historial-conversaciones, 035-menores-varios, 036-menores-ci-release, 037-menores-descargas, 038-explorar-ficha-tecnica, 042-worktrees-por-rama)
- **reserva-sin-test** — mayComposeCliPath exige dos variables y deja pasar una ruta con literal y una variable tras interprete en variable fuera de cabecera, clase de #236 sin cubrir ni documentar (#252) (planes: 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 010-empaquetado, 012-explorar-lista-detalle, 014-descargas-foco-cola, 016-release-por-merge, 019-ajustes-subnavegacion, 021-endurecer-push-guard, 023-governance-hooks-seguimiento)
- **limitacion-documentada** — remove sin await dejaba escapar el rechazo con traza (#320); unlock sobre worktree no bloqueado fallaba (#321) (planes: 008-ejecucion-servidor, 017-ejecutar-consola, 022-push-guard-seguimiento, 023-governance-hooks-seguimiento, 027-historial-conversaciones, 037-menores-descargas, 038-explorar-ficha-tecnica, 042-worktrees-por-rama)
- **codigo-muerto** — minor: VariantRow conserva la rama recommended (clase, aria-label, badge, button-primary) y explore.css tr.recommended td, inalcanzables tras T16 (R7) (planes: 003-esqueleto, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 038-explorar-ficha-tecnica)
- **fixture-distinto-del-plan** — partido_en_cada_posicion usa una referencia solo con LF; no recorre cortes entre CR y LF (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **dato-inventado** — remove en Cancelled confía en estados Verified que cancel no reinicia y borra el modelo de una descarga posterior ya quitada de la lista (#87) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas)
