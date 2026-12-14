# 035 — Menores varios: tabla de tests del plan 005 y ventana restaurada

- **Tipo:** chore
- **Estado:** hecho
- **Rama:** chore/035-menores-varios
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidades A–E). Resuelve dos hallazgos `minor` sueltos que la regla de menores aplazaba hasta completar el MVP: #39 (documentación del plan 005) y #174 (`src-tauri/src/window.rs`, plan 012).

## Objetivo

Que el plan 005 diga qué tests protegen el almacén del token, y que al pulsar «Restaurar» en una pantalla pequeña la ventana quede dentro del área útil con la barra de título visible, en vez de volver a 1600×1000 con la barra fuera de la pantalla. Al terminar, #39 y #174 quedan cerradas.

## Contexto

### Issues revisadas

Comprobadas contra `main` (commit `4b9bbd0`). **Las dos siguen vigentes**; ninguna se cierra sin cambios.

| Issue | Estado en `main` |
|---|---|
| #39 | La tabla de T8 de `docs/plans/005-explorador-hf.md` (líneas 456-469) acaba en `memory_store_delete_then_get`. `crates/core/src/hf/token.rs` tiene además `failing_store_always_returns_secret_error` (línea 402) y `memory_store_with_token_starts_filled` (línea 410), que no figuran en ninguna tabla del plan 005. El plan 025 (T1.4) ajustó el aserto del segundo, pero su tabla solo recoge el ajuste, no el test como parte de T8. Los demás tests de `token.rs` que no están en la tabla de T8 (`token_parse_trims_bom`, `token_parse_trims_nel`, `token_parse_bom_inside_is_invalid`) son del plan 025 y ya figuran en su tabla de T3. |
| #174 | `fit_main_window` (`window.rs:9-19`) solo llama a `maximize()` si `exceeds_work_area` da `true`. No toca el tamaño ni la posición normales. La ventana nace con `width: 1600`, `height: 1000`, `center: true` (`tauri.conf.json:22-24`), así que el rectángulo «restaurado» que recuerda el sistema es 1600×1000 centrado en el monitor. En 1366×768 queda con la parte superior por encima de la pantalla: la barra de título no se ve y no se puede arrastrar. El plan 012 (D13) lo aceptó como riesgo; no hay test que lo cubra. |

### API de Tauri verificada (tauri 2.12.7, `Cargo.lock`)

Comprobado en docs.rs:

- `Monitor::work_area(&self) -> &PhysicalRect<i32, u32>`; `PhysicalRect` tiene los campos públicos `position: PhysicalPosition<i32>` y `size: PhysicalSize<u32>`. Se exporta como `tauri::PhysicalRect`.
- `WebviewWindow::outer_size()` es el tamaño físico de la ventana entera; `inner_size()` es el del área de cliente.
- `WebviewWindow::set_size<S: Into<Size>>(&self, S) -> Result<()>` cambia el tamaño **interior** (el `setSize` de la API JS lo documenta como «new inner size»; `set_min_size` también es interior). Por eso hay que restar el marco (D2).
- `WebviewWindow::set_position<P: Into<Position>>(&self, P) -> Result<()>`.

### Decisiones del plan

- **D1 — Quién edita el plan 005 (#39).** Es solo documentación de un plan cerrado. La issue propone que lo haga el planner. El developer tiene prohibido «cambiar el plan», pero esa regla se refiere al plan que está ejecutando (este, el 035), no a un plan cerrado que es el entregable de la tarea. Propuesta por defecto: T1 la ejecuta el **developer** como cualquier otra tarea y la revisa el reviewer. Ver Preguntas abiertas.
- **D2 — Rectángulo normal antes de maximizar (#174).** Cuando la ventana no cabe, `fit_main_window`, **antes** de `maximize()`:
  1. Calcula el marco: `frame = outer_size − inner_size` (resta con saturación en cada eje).
  2. Calcula el rectángulo exterior objetivo: el 90 % del área útil en cada eje, con aritmética entera sin desborde (`w − w / 10`), centrado dentro del área útil: `x = work.x + (work.w − outer.w) / 2`, igual en `y`, con `saturating_add`.
  3. Llama a `set_size(inner)`, con `inner = outer − frame`, y después a `set_position(posición)`.
  4. Llama a `maximize()` como hoy.

  Así, al pulsar «Restaurar», el sistema vuelve a un rectángulo que cabe en el área útil. Como el objetivo es siempre ≤ que el área útil, la posición nunca queda por encima ni a la izquierda de `work_area.position`: la barra de título siempre es visible, aunque el mínimo de la ventana (1024×600 lógicos) haga que el sistema la agrande por abajo o por la derecha.
- **D3 — Función pura.** El cálculo vive en `pub(crate) fn restore_bounds(work_area: &PhysicalRect<i32, u32>, frame: PhysicalSize<u32>) -> Option<RestoreBounds>`, con `RestoreBounds { inner: PhysicalSize<u32>, position: PhysicalPosition<i32> }` (`Debug`, `PartialEq`). Devuelve `None` si el área útil es 0 en algún eje o si el exterior objetivo no es mayor que el marco en algún eje (no quedaría área de cliente). Con `None`, `fit_main_window` solo maximiza, como hoy. La conversión del desplazamiento de `u32` a `i32` usa `i32::try_from(..).unwrap_or(i32::MAX)` (sin `unwrap`, R7); como el desplazamiento es como mucho `u32::MAX / 2 == i32::MAX`, la conversión nunca falla y la rama de respaldo no necesita test (se justifica en un comentario de una línea). El marco se calcula con `pub(crate) fn window_frame(outer: PhysicalSize<u32>, inner: PhysicalSize<u32>) -> PhysicalSize<u32>`.
- **D4 — Fallos ignorados, como hoy.** Si `inner_size()`, `set_size` o `set_position` fallan, se ignora el error y se sigue hasta `maximize()`: el ajuste no puede hacer fallar `setup` (plan 012, D13). `exceeds_work_area` no cambia.

### Restricciones heredadas (memoria larga)

- **aserto-debil:** los tests de `restore_bounds` comparan el `RestoreBounds` completo con `assert_eq!`, no solo un campo.
- **condicion-sin-test:** cada rama de `restore_bounds` (`None` por área vacía, `None` por marco, saturación de la posición) tiene su test.
- **fuera-de-alcance-respetado:** T2 solo toca `window.rs`; `lib.rs` y los `tauri*.conf.json` no cambian.
- **R2/R3/R7:** sin `#[allow]` ni `#[ignore]`; los tests son puros (sin ventana, monitor ni reloj); sin `unwrap()` fuera de tests.

## Criterios de aceptación

- **CA1 — Tabla del plan 005 completa (#39).** Dado `docs/plans/005-explorador-hf.md`, cuando se lee la tabla de tests de T8, entonces contiene una fila para `failing_store_always_returns_secret_error` y otra para `memory_store_with_token_starts_filled`, con entrada y resultado esperado que coinciden con el código actual de `token.rs`. `grep -c "failing_store_always_returns_secret_error\|memory_store_with_token_starts_filled" docs/plans/005-explorador-hf.md` devuelve 2. No cambia ninguna otra línea del plan 005 ni su `Estado: hecho`.
- **CA2 — Rectángulo restaurado dentro del área útil (#174).** Dada un área útil de 1366×728 en (0, 0) y un marco de 16×39, cuando se calcula `restore_bounds`, entonces devuelve `inner == 1214×617` y `position == (68, 36)`; el exterior resultante (1230×656) cabe en el área útil y su esquina superior está dentro de ella.
- **CA3 — Monitor secundario o barra de tareas desplazada.** Dada un área útil de 1920×1032 en (−1920, 40) y el mismo marco, entonces `restore_bounds` devuelve `inner == 1712×890` y `position == (−1824, 91)`.
- **CA4 — Casos degenerados.** Dada un área útil con 0 en algún eje, o un marco igual o mayor que el exterior objetivo, entonces `restore_bounds` devuelve `None` y `fit_main_window` solo maximiza. Dada una posición cerca de `i32::MAX`, la posición satura en `i32::MAX` sin pánico.
- **CA5 — Orden en `fit_main_window`.** Por revisión de código: cuando `exceeds_work_area` es `true`, `set_size` y `set_position` se llaman antes que `maximize()`; cuando es `false`, no se llama a ninguna de las tres. Ningún error de la API de ventana se propaga.
- **CA6 — Verificación manual en Windows.** Con la resolución a 1366×768 (o escala 125 % en 1920×1080), la app arranca maximizada; al pulsar «Restaurar», la ventana queda dentro de la pantalla con la barra de título visible y se puede arrastrar. Si no se puede simular la pantalla, se anota como no verificado en la sesión.
- **CA7 — Gate en verde.** Al final de cada tarea, `node scripts/quality-gate.mjs` termina con código 0.

## Tareas

Las dos tareas son independientes. Cada una lleva `Closes #N` para el commit o el PR.

### T1 — Tabla de tests de T8 del plan 005
- **Ficheros/módulos:** `docs/plans/005-explorador-hf.md` (solo la tabla de T8).
- **Depende de:** —
- **Cubre:** CA1, CA7
- **Issues:** Closes #39
- **Subtareas:**
  - [x] T1.1 Añadir al final de la tabla de T8, después de `memory_store_delete_then_get`, estas dos filas (texto literal):
    - `| \`failing_store_always_returns_secret_error\` | \`get\`, \`set(&token)\` y \`delete\` sobre \`FailingStore\` | Las tres devuelven \`Err(Secret(_))\` |`
    - `| \`memory_store_with_token_starts_filled\` | \`MemoryStore::with_token(token)\` y después \`get\` | \`Some(token)\` con \`expose() == raw_token()\` |`
- **Tests unitarios:** no aplica (solo documentación). La comprobación es la de CA1: el `grep` devuelve 2 y `git diff --stat` muestra solo `docs/plans/005-explorador-hf.md` con 2 líneas añadidas y 0 borradas. El reviewer contrasta cada fila con `token.rs:401-414`.

### T2 — Rectángulo normal dentro del área útil antes de maximizar
- **Ficheros/módulos:** `src-tauri/src/window.rs`.
- **Depende de:** —
- **Cubre:** CA2, CA3, CA4, CA5, CA6, CA7
- **Issues:** Closes #174
- **Subtareas:**
  - [x] T2.1 `window_frame(outer, inner) -> PhysicalSize<u32>` con `saturating_sub` en cada eje (D3).
  - [x] T2.2 `RestoreBounds` y `restore_bounds(work_area, frame) -> Option<RestoreBounds>` (D2, D3).
  - [x] T2.3 `fit_main_window`: si `exceeds_work_area`, lee `inner_size()`; si hay `RestoreBounds`, llama a `set_size(bounds.inner)` y `set_position(bounds.position)` ignorando sus errores; después `maximize()` (D4). Si `inner_size()` falla, solo maximiza. El doc comment explica por qué se fija el rectángulo normal antes de maximizar (#174).
  - [x] T2.4 Verificación manual de CA6 en Windows; el resultado se anota en la sesión del developer (o «no verificado» si no se puede simular la pantalla). Cierre autorizado por el usuario el 2026-12-14; la sesión del developer no recoge el resultado de CA6.
- **Tests unitarios** (en `window.rs`, puros):
  | Test | Entrada | Resultado esperado |
  |---|---|---|
  | `marco_es_exterior_menos_interior` | outer 1616×1039, inner 1600×1000 | `16×39` |
  | `marco_satura_si_interior_mayor` | outer 100×100, inner 120×90 | `0×10` |
  | `restaurar_en_pantalla_pequena` | área (0, 0) 1366×728; marco 16×39 | `Some(RestoreBounds { inner: 1214×617, position: (68, 36) })` |
  | `restaurar_en_monitor_desplazado` | área (−1920, 40) 1920×1032; marco 16×39 | `Some(RestoreBounds { inner: 1712×890, position: (−1824, 91) })` |
  | `restaurar_con_tamano_impar` | área (0, 0) 1001×701; marco 0×0 | `Some(RestoreBounds { inner: 901×631, position: (50, 35) })` (redondeo hacia abajo en el 90 % y en el centrado) |
  | `restaurar_sin_area_util` | área (0, 0) 0×728 y, aparte, 1366×0; marco 16×39 | `None` en los dos |
  | `restaurar_marco_mayor_que_objetivo` | área (0, 0) 10×10 (objetivo 9×9); marco 16×39 | `None` |
  | `restaurar_marco_igual_al_objetivo` | área (0, 0) 100×100 (objetivo 90×90); marco 90×10 | `None` (límite: sin área de cliente en ancho) |
  | `restaurar_posicion_satura` | área (`i32::MAX` − 10, 0) 1000×1000; marco 0×0 | `position.x == i32::MAX`, `position.y == 50`, `inner == 900×900` |
  | `restaurar_area_enorme_sin_desborde` | área (0, 0) `u32::MAX`×`u32::MAX`; marco 0×0 | `Some(RestoreBounds { inner: 3_865_470_566×3_865_470_566, position: (214_748_364, 214_748_364) })` (sin pánico por desborde en `u32` ni en `i32`) |
  | Tests existentes de `exceeds_work_area` | — | Siguen en verde sin cambios |
- **Nota:** `fit_main_window` sigue sin test unitario por la misma razón que en el plan 012 (T9): `mock_runtime` no expone un monitor con área útil configurable. Toda la aritmética está en `window_frame` y `restore_bounds`; el orden de llamadas (CA5) se comprueba en revisión y en CA6.
- **TDD por mutación:** el developer comprueba que `restaurar_en_monitor_desplazado` falla si se ignora `work_area.position`, y que `restaurar_posicion_satura` falla (o entra en pánico) si se usa `+` en vez de `saturating_add`. Lo anota en su sesión.

## Fuera de alcance

- Cambiar el tamaño por defecto (1600×1000), los mínimos (1024×600) o `center` en `tauri.conf.json`.
- Arrancar con `visible: false` para evitar el parpadeo al maximizar (descartado en el plan 012, D13).
- Reajustar la ventana cuando se mueve a otro monitor o cambia la resolución con la app abierta.
- Recordar el tamaño y la posición de la ventana entre sesiones.
- Verificar en macOS (no hay Mac disponible; el código es común y la aritmética está probada).
- Revisar otras tablas de tests de planes cerrados que pudieran estar desalineadas: solo se toca la fila que pide #39.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Windows podría no tomar como rectángulo «restaurado» el fijado con `set_size`/`set_position` justo antes de `maximize()` si las órdenes se aplican en otro orden. | Las tres llamadas van en `setup`, en el hilo principal y en orden. CA6 lo comprueba en una pantalla pequeña real o simulada; si falla, el developer lo anota y el orchestrator abre issue. |
| En 1366×768 al 125 %, el mínimo de 600 lógicos (750 físicos) supera el área útil: el sistema agranda la ventana restaurada por encima del 90 %. | La posición calculada nunca queda por encima de `work_area.position` (D2), así que la barra de título sigue visible y solo sobresale el borde inferior, como ya aceptó el plan 012. Test `restaurar_en_pantalla_pequena`. |
| `set_size` fuera interior en una plataforma y exterior en otra. | Documentado como interior en la API de Tauri; en el peor caso la ventana restaurada sería un marco más pequeña o más grande, pero seguiría dentro del 100 % del área útil porque se deja un 10 % de margen. |
| Editar un plan cerrado podría romper `memory.mjs check`. | `check` mira `Estado: hecho` y la memoria cerrada; T1 no toca ni el estado ni la memoria. El gate lo comprueba (CA7). |

## Preguntas abiertas

1. **¿Quién ejecuta T1 (#39)?** La issue dice «lo hace el planner». Propuesta por defecto (D1): el developer, como tarea normal con revisión, porque es el entregable de este plan y no un cambio de su propio plan. Alternativa: el orchestrator lanza al planner en la rama `chore/035-menores-varios` para que edite la tabla, y el reviewer la revisa. Decide el usuario.
2. **Margen del 90 %.** Se toma la cifra que propone la issue. Si el usuario prefiere otro margen (por ejemplo, 85 %), cambian los valores de los tests de T2, no el diseño.
