---
schema: memoria-larga/1
tipo: errores
---

# Errores recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **aserto-debil** — rejects.toBeDefined() pasaba con M1 (otro error) y sin mock; corregido (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 011-aserto-rechazo-api)
- **reserva-sin-test** — Usar puerto N no hace nada si no hay modelo elegido (draft null) y solo rellena el campo sin guardar (planes: 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **codigo-muerto** — comentario de shutdown_blocking atribuye a kill_on_drop una red que no actua al salir (el runtime estatico no se destruye) (planes: 003-esqueleto, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **condicion-sin-test** — #127 la condición serverFailure === null descartaba fallos previos al supervisor con un Error antiguo (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **fixture-distinto-del-plan** — T15.1 usó un modelo de 7,4 GB en vez del ≤ 1 GB previsto y CA6 figura en Cubre sin subtarea manual (menor) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **dato-inventado** — remove en Cancelled confía en estados Verified que cancel no reinicia y borra el modelo de una descarga posterior ya quitada de la lista (#87) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas)
