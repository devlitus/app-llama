# Plan MVP — Gestor de modelos para llama.cpp

Aplicación de escritorio multiplataforma (Windows y macOS), escrita en Rust, para **descargar modelos GGUF desde Hugging Face, configurarlos y ejecutarlos con llama.cpp**.

---

## 1. Stack recomendado

| Capa | Elección | Motivo |
|---|---|---|
| Framework de escritorio | **Tauri 2** | Backend Rust nativo, UI web, instaladores ligeros (~10 MB) para Windows (.msi/.exe) y macOS (.dmg); trae bundler, firma y auto-update |
| Frontend | **Svelte + TypeScript** (o React) | Iteración rápida. Alternativa 100 % Rust: **Leptos** dentro de Tauri (más lento de desarrollar) |
| HTTP / descargas | `reqwest` + `tokio` | Streaming, reanudación con cabecera `Range`, progreso |
| Hugging Face | API REST directa (`/api/models`, `/api/models/{id}/tree/main`) | Más control que el crate `hf-hub` para filtrar GGUF y reanudar descargas |
| Lectura de GGUF | Parser propio mínimo (cabecera + metadatos) | Mostrar arquitectura, contexto, parámetros y cuantización sin cargar el modelo |
| Procesos | `tokio::process` | Lanzar `llama-server` y capturar stdout/stderr en vivo |
| Persistencia | TOML/JSON para ajustes, perfiles, biblioteca y descargas | Suficiente para el MVP |
| Secretos | Crate `keyring` | Token de HF en el llavero del sistema (Credential Manager / Keychain) |

> **Alternativa nativa pura:** `egui` o `Slint`. Más fácil de empaquetar, pero UI menos pulida y más trabajo para tablas y búsqueda. Se recomienda Tauri.

---

## 2. Funcionalidades del MVP

### A. Gestión de llama.cpp
- Detección de hardware: CPU (AVX2/AVX512), GPU NVIDIA (CUDA), Apple Silicon (Metal), Vulkan.
- Descarga automática de la release precompilada adecuada desde GitHub (`ggml-org/llama.cpp/releases`), o selección de un binario ya instalado.
- Mostrar la versión instalada y permitir actualizarla.

### B. Explorador de Hugging Face
- Búsqueda de modelos filtrando por `gguf`, ordenados por descargas o likes.
- Filtro de texto (chip informativo «Texto (chat)»): solo modelos de chat. Los multimodales se incluyen con la insignia «Multimodal» y se usan **solo como texto**; se descartan los de voz y los embeddings. La entrada de imágenes sigue pendiente (#60).
- Lista por defecto al abrir Explorar: los modelos de texto más descargados, sin necesidad de buscar. Vaciar el buscador y pulsar Enter vuelve a ella.
- Ocultación por encaje: se ocultan los modelos que no caben en el equipo (estimación con Q4_K_M típica y hasta 8192 tokens de contexto) o que no publican su tamaño. Un contador «N ocultos» con el botón «por qué» explica el criterio; si no se detecta la memoria, se muestran todos sin filtrar. «Cargar más» suma los contadores.
- Franja de hardware con la GPU/VRAM y la RAM del equipo.
- Ficha del modelo: tarjeta «Recomendado para tu equipo» con la mayor cuantización que cabe (encaje, tamaño, uso de memoria y botón «Descargar»), y debajo, desplegable, la lista de archivos `.gguf` con cuantización (Q4_K_M, Q8_0…), tamaño y estimación de RAM/VRAM.
- Ficha técnica con pestañas, cargada aparte del detalle: **Entrenamiento** (para qué se entrenó, extraído de la ficha del proveedor sin LLM y en su idioma original), **Ajustes recomendados** (temperatura, top_p, etc. desde `generation_config.json`; los que admite el perfil se aplican al perfil por defecto cuando el GGUF no trae ninguno: ver la sección D) y **Proveedor** (autor, licencia, acceso, modelo base y enlace a Hugging Face).
- Descarga con barra de progreso, pausa/reanudación y cancelación, incluidos los **modelos divididos** (`-00001-of-0000N.gguf`).
- Token de HF para modelos con acceso restringido (gated).

### C. Biblioteca local
- Lista de modelos descargados con sus metadatos GGUF.
- Borrar modelos, abrir su carpeta y elegir el directorio de modelos.
- Importar un `.gguf` que ya exista en disco.

### D. Ejecución y configuración
- Perfil por modelo con los parámetros principales: `ctx-size`, `n-gpu-layers`, `threads`, `batch-size`, puerto, `flash-attn`, plantilla de chat, temperatura, top-p, top-k, min-p y penalización por repetición.
- El perfil por defecto (modelo sin perfil guardado, o tras «Restablecer») parte de los valores de muestreo del proveedor, por este orden y sin mezclar fuentes: metadatos del GGUF, Hugging Face y valores de la app. Un campo que la fuente no publica, o que queda fuera del rango del perfil, usa el valor de la app.
- Si el GGUF no trae ninguno y el modelo se descargó de un repositorio, la app consulta Hugging Face sola la primera vez y guarda el resultado en local, también si el repositorio no publica ajustes o no existe; los demás errores y los repositorios restringidos no se guardan. Si el proveedor no publica ajustes o no hay acceso al repositorio, se usan los valores de la app, y la nota enlaza al modelo en Hugging Face y avisa si falta el token en Ajustes.
- Un perfil guardado nunca se sobrescribe. «Usar valores del proveedor» copia los que haya al borrador, sin guardar.
- Botones de iniciar y parar `llama-server`, con estado visible (cargando / listo / error).
- Consola de logs en tiempo real.
- URL del endpoint compatible con OpenAI (`http://127.0.0.1:8080/v1`) para usarlo desde otras apps.

### E. Chat mínimo — retirado ([plan 039](plans/039-eliminar-chat.md))
La app no incluye chat. Para probar un modelo se usa el endpoint compatible con OpenAI desde cualquier cliente externo (ver D). Las versiones anteriores guardaban el historial en `history.db` (con `-wal`, `-shm` y copias `.bak`) en el directorio local de datos. La app ya no lo lee ni lo borra, y se puede eliminar a mano.

---

## 3. Arquitectura

```
app-llama/
├─ crates/
│  └─ core/                 # lógica pura, testeable sin UI
│     ├─ hf/                # cliente API Hugging Face
│     ├─ download/          # gestor de descargas (cola, reanudación, progreso)
│     ├─ gguf/              # lector de metadatos
│     ├─ runtime/           # detección HW + instalación de llama.cpp
│     ├─ server/            # ciclo de vida de llama-server
│     └─ config/            # perfiles, ajustes, rutas
├─ src-tauri/               # comandos Tauri + eventos (progreso, logs)
├─ ui/                      # Svelte: Explorar · Descargas · Biblioteca · Ejecutar · Ajustes
└─ docs/
```

- El crate `core` **no depende de Tauri**, así se puede probar de forma aislada.
- La UI llama a ese código mediante `#[tauri::command]`.
- El backend envía el progreso de las descargas y los logs a la UI como **eventos**.

Diagrama interactivo: [architect/arquitectura.html](architect/arquitectura.html) (cómo abrirlo y qué contiene en [architect/README.md](architect/README.md)).

---

## 4. Fases

| Fase | Contenido | Estimación |
|---|---|---|
| **0. Esqueleto** | Proyecto Tauri, workspace Rust, CI en GitHub Actions (build Windows + macOS) | 1–2 días |
| **1. Runtime** | Detección de hardware, descarga y extracción de llama.cpp, verificación con `--version` | 2–3 días |
| **2. Hugging Face** | Búsqueda, ficha del modelo, listado de GGUF, token | 2–3 días |
| **3. Descargas** | Cola, progreso, reanudación, archivos divididos, verificación de tamaño y SHA256 | 3–4 días |
| **4. Biblioteca + GGUF** | Escaneo del directorio, parser de metadatos, borrado e importación | 2 días |
| **5. Ejecución** | Perfiles, lanzar y parar el servidor, logs, health check (`/health`) | 3 días |
| **6. Chat** | Chat — retirada en el plan 039 | — |
| **7. Empaquetado** | Instaladores .msi y .dmg, iconos, firma básica | 2–3 días |

**Total estimado: 3–4 semanas** para una persona.

---

## 5. Riesgos conocidos

- **macOS Gatekeeper:** los binarios de llama.cpp descargados llevan el atributo de cuarentena; hay que quitarlo. Para distribuir la app hay que firmarla y notarizarla (cuenta de Apple Developer, 99 $/año).
- **CUDA en Windows:** las releases de CUDA necesitan los DLL `cudart`, que se publican como un zip aparte en la misma release.
- **Nombres de los assets de llama.cpp:** cambian entre versiones; el detector debe usar patrones, no nombres fijos.
- **Estimación de VRAM:** solo aproximada (tamaño del archivo + KV cache según el contexto); se mostrará como orientativa.
- **Descargas grandes (>50 GB):** obligan a soportar reanudación y a comprobar el espacio en disco antes de empezar.

---

## 6. Fuera del MVP

- Varios servidores a la vez.
- Modelos multimodales (`mmproj`).
- Benchmarks.
- Compilar llama.cpp desde el código fuente.
- Auto-update de la app.
- Linux (Tauri lo soporta casi gratis más adelante).

---

## 7. Decisiones pendientes

1. **Frontend:** Svelte/TS (recomendado), React o 100 % Rust con Leptos.
2. **Chat:** Resuelta (plan 039): basta con lanzar el servidor y mostrar el endpoint.
3. **llama.cpp:** ¿la app lo descarga sola (recomendado) o solo apunta a una instalación existente?
4. **Mac para pruebas:** el build de macOS puede hacerse en GitHub Actions, pero hace falta un Mac para probarlo. Sin runner de macOS disponible, la CI corre solo en Windows desde el plan 041; macOS solo se compila en los tags `v*`.
