# Diagrama de arquitectura

Diagrama interactivo de app-llama: UI, comandos Tauri, módulos de `app-llama-core`,
llama-server y servicios externos. Es un artefacto **generado**: no se edita a mano.

## Cómo abrirlo

Haz doble clic en [`arquitectura.html`](arquitectura.html) o arrástralo al navegador.
Es un fichero autocontenido (CSS y JS embebidos): no necesita servidor.

## Revisión de origen

Generado a partir de la revisión `283b83e` del repo. Puede estar desfasado respecto al
código actual de `main`.

## Ficheros

- `arquitectura.html`: el diagrama.
- `arquitectura.architecture.json`: modelo de entrada (componentes, límites, conexiones y tarjetas) del que sale el HTML.
- `arquitectura.delivery.json`: recibo de la entrega; enlaza modelo y HTML con sus huellas SHA-256 y tamaños.
- `review-2/`: pasada final, la que corresponde a los ficheros versionados. Sus tres JSON
  (`arquitectura.browser-check.json`, `arquitectura.finalize-summary.json` y
  `arquitectura.finalize.json`) apuntan a las mismas huellas que `arquitectura.delivery.json`.
  El primero comprueba en navegador (contención, temas, legibilidad, capturas); el segundo resume
  el cierre (validar, entregar, comprobar); el tercero lo detalla con etapas, huellas y marcas de tiempo.
- `arquitectura.browser-check.json`, `arquitectura.finalize-summary.json` y `arquitectura.finalize.json`
  de esta carpeta: primera pasada, con el mismo papel pero sobre una versión anterior del HTML y del
  modelo. Sus huellas no coinciden con los ficheros versionados y su recibo no está en el repo.

Los JSON conservan las rutas absolutas de la máquina donde se generaron.

## Regenerarlo

Con la skill [`archify`](../../.claude/skills/archify) de `.claude/skills/`, pidiendo de nuevo el
diagrama de arquitectura. Eso es otro cambio: aquí se versiona la salida tal cual.
