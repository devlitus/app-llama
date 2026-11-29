---
schema: memoria-larga/1
tipo: decisiones
---

# Decisiones recurrentes

<!-- Generado por `node scripts/memory.mjs promote`. No editar a mano. -->

- **limitacion-documentada** — T15.7 opcional y condicional sin modelo dividido se acepta sin verificar; CA14 en macOS queda para la CI de la PR (planes: 001-memoria, 002-falsos-positivos-hooks, 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **refactor-equivalente** — cambio limitado al test, api.ts intacto; la identidad del error es el contrato de propagación (planes: 003-esqueleto, 004-runtime-llamacpp, 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 011-aserto-rechazo-api)
- **aserto-por-identidad** — rejects.toBe(ipcError) en vez de toThrow, que compara por subcadena (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor, 011-aserto-rechazo-api)
- **csp-estricta** — sin estilos en linea; stderr diferenciado por clase CSS (planes: 003-esqueleto, 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **aritmetica-u128-sin-desborde** — rango en u32 con map_while y u16::try_from evita desbordar en 65535; cubierto por no_desborda_en_65535 (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **deuda-aceptada-usuario** — los minor previos (numericos, aria-describedby, badge, selector durante guardado) van a la issue de menores (planes: 002-falsos-positivos-hooks, 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **condicion-sin-test** — stop_in_progress se mantiene a través de await, pero solo stop lo toma y el orden es siempre stop_in_progress->inner: sin interbloqueo ni bloqueo de state/logs/running/start (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **renombrado-final-atomico** — persistir antes de tocar la memoria; el test de fallo al guardar caza el orden inverso pese a no haber TDD en rojo (planes: 006-gestor-descargas, 007-biblioteca-gguf, 008-ejecucion-servidor)
- **formato-version-dual** — io::Result es coherente con LibraryError::Io de T9; IndexStore::load hace de constructor en lugar de new+load del plan (menor) (planes: 004-runtime-llamacpp, 006-gestor-descargas, 007-biblioteca-gguf)
- **origen-estricto-link** — Una referencia puede guardar cualquier shard: al borrar un Referenced se quitan del índice todos los ficheros del grupo que figuren en él (planes: 005-explorador-hf, 006-gestor-descargas, 007-biblioteca-gguf)
- **analizador-null-ante-duda** — 206 con total * o cabecera inválida da UnexpectedContentRange; aceptado porque T6 reinicia desde 0 una vez (planes: 002-falsos-positivos-hooks, 004-runtime-llamacpp, 006-gestor-descargas)
