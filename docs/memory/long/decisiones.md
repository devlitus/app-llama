---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — CA10 y CA11 (parte manual), incluido el retorno del foco al cerrar el panel, se aceptan por comprobación manual del usuario anotada en el plan (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **refactor-equivalente** — Library.svelte solo reordena el marcado (cabecera, directorio, scroll); load/reveal/remove y oyentes intactos (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **aserto-por-identidad** — aserto sobre la propiedad .inert aceptado: Svelte asigna inert como propiedad (DOM_BOOLEAN_ATTRIBUTES) y en WebView2/WKWebView se refleja como atributo (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **csp-estricta** — Panel sin style= y CSS solo con tokens y color-mix; panel_sin_style lo cubre (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **fuera-de-alcance-respetado** — la corrección de sangría del import (#181) se acepta por trivial; el orden alfabético sigue en #181 (planes: 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **condicion-sin-test** — limpiar_no_duplica_peticiones fallaría con 2 llamadas tras el segundo clic si se duplicara el bucle; la unidad Paused mantiene la vista montada. (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **analizador-null-ante-duda** — isSafeLink rechaza si decodeURIComponent falla (fail-closed); %FF legitimo queda como texto, aceptable (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas, 009-chat-streaming)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
