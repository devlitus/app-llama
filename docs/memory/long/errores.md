---
schema: memoria-larga/1
tipo: errores
---

# Errores recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **aserto-debil** — rejects.toBeDefined() pasaba con M1 (otro error) y sin mock; corregido (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 011-aserto-rechazo-api)
- **reserva-sin-test** — el rechazo de confirmDelete (ask) en remove() no se captura: promesa rechazada sin aviso con errorMessage (menor) (planes: 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **codigo-muerto** — scan.rs group_with_siblings: el unwrap_or_else final ya es inalcanzable porque la referencia siempre está entre los candidatos. (planes: 003-esqueleto, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **condicion-sin-test** — remove() en Library.svelte no tiene guarda de reentrada: un segundo Borrar durante el borrado da UnknownModel espurio (menor) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **fixture-distinto-del-plan** — minor: T11.2 del plan sigue describiendo importing: Mutex<bool> en LibraryAppState; el código usa import_gate: ImportGate (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **dato-inventado** — remove en Cancelled confía en estados Verified que cancel no reinicia y borra el modelo de una descarga posterior ya quitada de la lista (#87) (planes: 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas)
