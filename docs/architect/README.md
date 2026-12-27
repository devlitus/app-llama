# Diagrama de arquitectura

Diagrama interactivo de app-llama: secciones de la UI (Explorar, Descargas, Biblioteca, Ejecutar
y Ajustes), comandos Tauri, módulos de `app-llama-core`, llama-server y servicios externos. Es un artefacto **generado**: no se edita a mano.

## Cómo abrirlo

Haz doble clic en [`arquitectura.html`](arquitectura.html) o arrástralo al navegador.
Es un fichero autocontenido (CSS y JS embebidos): no necesita servidor.

## Revisión de origen

Generado a partir de la revisión `42c1b73` del repo. Puede estar desfasado respecto al
código actual de `main`.

## Ficheros

- `arquitectura.html`: el diagrama.
- `arquitectura.architecture.json`: modelo de entrada (componentes, límites, conexiones y tarjetas) del que sale el HTML.
- `arquitectura.delivery.json`: recibo de la entrega; enlaza modelo y HTML con sus huellas SHA-256 y tamaños.
- `arquitectura.browser-check.json`: comprobación en navegador (contención, temas y legibilidad).
- `arquitectura.finalize-summary.json`: resumen del cierre (validar, entregar, comprobar).
- `arquitectura.finalize.json`: el mismo cierre en detalle, con etapas, huellas y marcas de tiempo.

Los cuatro recibos corresponden a una única pasada, la de los ficheros versionados.

Los JSON conservan las rutas absolutas de la máquina donde se generaron.

## Regenerarlo

Con la skill [`archify`](../../.claude/skills/archify) de `.claude/skills/`, pidiendo de nuevo el
diagrama de arquitectura. Eso es otro cambio: aquí se versiona la salida tal cual.
