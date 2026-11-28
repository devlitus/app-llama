---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — no se registraron pasos individuales ni el tiempo de escaneo por modelo; macOS solo cubierto por CI (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **refactor-equivalente** — cambio limitado al test, api.ts intacto; la identidad del error es el contrato de propagación (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 011-aserto-rechazo-api)
- **aserto-por-identidad** — rejects.toBe(ipcError) en vez de toThrow, que compara por subcadena (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 011-aserto-rechazo-api)
- **csp-estricta** — dialog:allow-message basta para ask (plugin-dialog 2.8.4 invoca plugin:dialog|message) (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **aritmetica-u128-sin-desborde** — producto y suma con checked_* cubiertos por producto_desbordado y suma_desbordada; TYPE_AND_OFFSET_BYTES fijado por el truncado que exige fin == len (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **deuda-aceptada-usuario** — hallazgos de T1 atendidos: builder con magic/version/contadores falsos, metodos del lector ya usados y test de longitud u64::MAX sin reserva (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **analizador-null-ante-duda** — 206 con total * o cabecera inválida da UnexpectedContentRange; aceptado porque T6 reinicia desde 0 una vez (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas)
