---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — IME en macOS sin verificar por falta de Mac; queda en el issue #144 fuera del plan (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **refactor-equivalente** — cambio limitado al test, api.ts intacto; la identidad del error es el contrato de propagación (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api)
- **aserto-por-identidad** — rejects.toBe(ipcError) en vez de toThrow, que compara por subcadena (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api)
- **csp-estricta** — sin style= en línea; {@html} solo con renderMarkdown y la excepción de lint limitada a MessageBubble.svelte (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas, 009-chat-streaming)
- **condicion-sin-test** — cr_final_de_trozo_descarta_el_lf_siguiente y evento_crlf_partido_byte_a_byte fallan si la marca no se activa (traza manual) (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **fuera-de-alcance-respetado** — Enlaces interceptados con addEventListener en MessageList; errores como texto plano. (planes: 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
