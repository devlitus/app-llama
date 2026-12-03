---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — CA12 (parte CSP en runtime) y CA13 se aceptan por comprobacion manual del usuario registrada en el plan, sin test automatico posible (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola)
- **refactor-equivalente** — Sin config de prettier en el repo: no se ejecuta; formato a mano sin cambiar tests ni asertos (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola)
- **aserto-por-identidad** — terminadas_detalle ordena los nombres de botón antes de comparar; el conjunto exacto sigue verificado. (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 014-descargas-foco-cola)
- **csp-estricta** — barras progress con pseudo-elementos webkit y sin atributos style, verificado por foco_sin_style y barras_con_pseudo_elementos (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola)
- **condicion-sin-test** — limpiar_no_duplica_peticiones fallaría con 2 llamadas tras el segundo clic si se duplicara el bucle; la unidad Paused mantiene la vista montada. (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola)
- **fuera-de-alcance-respetado** — onNavigate sin declarar en T8 es aceptable (App.svelte lo pasa por cast a todas las vistas); se declara en T9 con su uso (planes: 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas, 009-chat-streaming)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
