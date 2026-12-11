---
schema: memoria-larga/1
tipo: errores
---

# Errores recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **aserto-debil** — celdas_con_clases_literales usa <td[^>]*: un => en un atributo previo a class={ escaparia al aserto (minor) (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas, 016-release-por-merge, 017-ejecutar-consola, 018-chat-inspector, 019-ajustes-subnavegacion, 020-endurecer-hooks-memoria, 021-endurecer-push-guard, 024-menores-ui)
- **condicion-sin-test** — minor: la guarda del fallo inicial tardio (TokenSettings.svelte:46) no la ejercita ningun test; solo se prueba la respuesta tardia con exito (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 015-biblioteca-tarjetas, 016-release-por-merge, 017-ejecutar-consola, 018-chat-inspector, 021-endurecer-push-guard, 022-push-guard-seguimiento, 024-menores-ui)
- **reserva-sin-test** — la rama de MAX_NESTING se declaro inalcanzable sin probarla; si se alcanza y carece de test #242 (planes: 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola, 016-release-por-merge, 019-ajustes-subnavegacion, 021-endurecer-push-guard)
- **fixture-distinto-del-plan** — partido_en_cada_posicion usa una referencia solo con LF; no recorre cortes entre CR y LF (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **codigo-muerto** — comentario de shutdown_blocking atribuye a kill_on_drop una red que no actua al salir (el runtime estatico no se destruye) (planes: 003-esqueleto, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **limitacion-documentada** — preexistente: orden no analizable con un slug que contiene la palabra del subcomando y la rama protegida se niega; minor sin issue (planes: 008-ejecucion-servidor, 017-ejecutar-consola, 022-push-guard-seguimiento)
- **dato-inventado** — remove en Cancelled confía en estados Verified que cancel no reinicia y borra el modelo de una descarga posterior ya quitada de la lista (#87) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas)
