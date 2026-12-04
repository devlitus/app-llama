---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — CA11 (tag manual) queda verificado solo estáticamente (T7.4, T8) por decisión del usuario; CA12 se verifica tras el merge en comentario de PR #197 (T10.4), compatible con cerrar el plan (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas, 016-release-por-merge)
- **refactor-equivalente** — Los 5 tests de checkTag eliminados quedan cubiertos por tag_manual_* (prerelease, sin v, excede msi, no mayor) y checkReleaseVersion. (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas, 016-release-por-merge)
- **aserto-por-identidad** — aserto sobre la propiedad .inert aceptado: Svelte asigna inert como propiedad (DOM_BOOLEAN_ATTRIBUTES) y en WebView2/WKWebView se refleja como atributo (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 011-aserto-rechazo-api, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **csp-estricta** — Panel sin style= y CSS solo con tokens y color-mix; panel_sin_style lo cubre (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola, 015-biblioteca-tarjetas)
- **fuera-de-alcance-respetado** — R9 gana solo una viñeta; commit-msg no depende de su texto y sigue coherente (planes: 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 013-sin-instalador-macos-en-pr, 014-descargas-foco-cola, 015-biblioteca-tarjetas, 016-release-por-merge)
- **condicion-sin-test** — condiciones de job verificadas por análisis de escenarios (PR, main con y sin release, tag) y comprobaciones estáticas; validación en vivo queda para CA11/CA12 (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming, 012-explorar-lista-detalle, 014-descargas-foco-cola, 016-release-por-merge)
- **analizador-null-ante-duda** — asuntos no convencionales, tipos en mayúsculas, ámbito vacío o en mayúsculas y pies sin espacio tras los dos puntos devuelven null o no cuentan como breaking, como pide el plan (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas, 009-chat-streaming, 016-release-por-merge)
- **deuda-aceptada-usuario** — historial conservado con el servidor parado, enlaces sin navegar con preventDefault y errores como texto plano (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 009-chat-streaming)
- **formato-version-dual** — versiones y tags se validan con checkReleaseVersion antes de comparar o volcar a GITHUB_OUTPUT; solo baseVersion con release=false sale sin validar (viene de cargo, semver sin saltos de línea) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 016-release-por-merge)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
