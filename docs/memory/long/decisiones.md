---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — fit_main_window sin test unitario (monitor real); la decisión pura exceeds_work_area tiene 6 tests y T7.9 cubre el resto (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle)
- **refactor-equivalente** — ruleBody quita comentarios /* */ del selector; solo amplía coincidencias, no debilita tests previos (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle)
- **aserto-por-identidad** — ruleBody de theme.test.ts ignora comentarios en el selector, porque el comentario previo al @supports se pegaba a la regla de foco (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle)
- **csp-estricta** — meter con pseudo-elementos webkit en explore.css, sin atributos style (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle)
- **condicion-sin-test** — D2 (selección conservada tras búsqueda nueva) no tiene test propio; se acepta como minor porque no es un CA (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **fuera-de-alcance-respetado** — restaurar desde maximizado en pantalla pequeña puede devolver la ventana de 1600x1000 con la barra fuera; se verifica en T7.9 (planes: 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle)
- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas, 009-chat-streaming)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
