# 049 — Ejecución: no guardar ni iniciar mientras se restablece el perfil

- **Tipo:** bug
- **Estado:** hecho (aprobado el 2026-12-27)
- **Rama:** fix/049-guardar-durante-restablecer
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md), funcionalidad D «Ejecución y configuración»). Corrige la issue [#332](https://github.com/devlitus/app-llama/issues/332), detectada en la revisión de T10 del [plan 044](044-perfil-valores-proveedor.md).

## Objetivo

Tras pulsar «Restablecer», el perfil que ve el usuario es el que queda guardado y con el que arranca el servidor. Mientras la operación está en curso, la app no deja guardar el perfil anterior ni iniciar el servidor.

## Contexto

### El fallo

Las líneas son de `main` en `2acfb3e`.

- `reset()` (`ui/src/views/Run.svelte:188-195`) comprueba `profileBusy`, pero no lo activa. `save()` (`:160-181`) sí lo activa.
- `profile_save` y `profile_reset` (`src-tauri/src/commands/profiles.rs:193-211`) son comandos independientes. Cada uno corre en su propio `spawn_blocking` y solo comparten el `Mutex` del almacén, que no fija el orden entre ellos.
- **Reproducido en la issue** (UI con Tauri simulado): con «Restablecer» en vuelo, «Guardar perfil» envía el borrador antiguo y el formulario acaba con los valores por defecto.
- **Deducido del código, sin reproducir:** si Rust guarda después de borrar, el perfil antiguo vuelve a `profiles.json` y `server_start` lo usa.
- La ventana no es despreciable: `reset_profile` llama antes a `find_entry`, que vuelve a listar la biblioteca (`src-tauri/src/commands/library.rs:95-104`).

### Qué está protegido hoy

| Acción | Con «Guardar» en vuelo | Con «Restablecer» en vuelo |
|---|---|---|
| «Guardar perfil» | Sí: `save()` y botón (`ProfileForm.svelte:171`) | **No** (#332) |
| «Restablecer» | Sí: `reset()` y botón (`ProfilePanel.svelte:44`), sin test en `Run.test.ts` | **No**: dos pulsaciones envían dos `profile_reset` |
| «Usar puerto N» | Sí: `useSuggestedPort()` (`Run.svelte:222-226`) y botón (`RunNotices.svelte:21`) | **No**: pasa por `save()`, es el mismo fallo |
| Selector de modelo | Sí: `selectModel()` (`:142`) y `modelLocked` (`:250`) | **No**: además, si el reset falla tras cambiar de modelo, `loadProfile` descarta el error (`:92`) y el usuario no se entera |
| «Iniciar» | **No**: `canStart` (`:70`) solo mira `commandBusy` | **No** |
| Campos y «Usar valores del proveedor» | Editables: solo cambian el borrador | Editables: solo cambian el borrador, que la respuesta sustituye |

`server_start` lee el perfil guardado en Rust (`src-tauri/src/commands/server.rs:189-204`), no el del formulario. Por eso, pulsar «Iniciar» con un guardado o un reset en vuelo puede arrancar con los valores anteriores.

### Orden entre `profileBusy` y la espera al reset

`refreshProvider` hace `await resetting` y después llama a `applyRefreshed`, que no adopta los valores con `profileBusy` activo (`Run.svelte:111-134`). Si `profileBusy` siguiera activo en ese momento, el formulario se quedaría con los valores de la app y la caché tendría ya los del proveedor.

Activarlo en `reset()` y liberarlo tras su propio `await resetting` funcionaría hoy, pero solo porque `reset()` se apunta a la promesa antes que `refreshProvider` y las continuaciones se ejecutan por orden de registro. D1 evita depender de ese detalle.

### Memoria del equipo aplicada

- `condicion-sin-test` y `tdd-verificado-por-mutacion`: cada guarda tiene un test que falla al quitarla. Los tests que ya nacen en verde se marcan y se verifican por mutación.
- `no-adoptar-guardando` y `respuesta-tardia-pisa-estado` (plan 044): sus tests se conservan sin cambios.

## Decisiones del plan

- **D1 — `resetting` incluye la liberación de `profileBusy`.** Una función nueva, `runReset()`, activa `profileBusy`, espera a `loadProfile(profileReset)` y lo libera en `finally`. `reset()` asigna `resetting = runReset()` y la espera. Así, quien espere a `resetting` encuentra siempre `profileBusy` liberado, sin depender del orden de registro. `applyRefreshed`, `refreshProvider` y los contadores no cambian.
- **D2 — Un solo indicador.** Se reutiliza `profileBusy`, que ya llega a todos los controles y manejadores de la tabla. No se crea otro estado «restableciendo».
- **D3 — Selector, «Guardar perfil», «Restablecer» y «Usar puerto N» se bloquean durante el reset**, igual que durante el guardado. Sale de D1, sin más código. El caso inverso («Restablecer» con un guardado en vuelo) ya está protegido y solo gana un test.
- **D4 — «Iniciar» se desactiva con `profileBusy`**, durante el reset y durante el guardado: es la otra vía por la que el servidor arranca con valores distintos de los visibles. «Parar» no depende del perfil y sigue disponible.
- **D5 — Los campos y «Usar valores del proveedor» siguen activos.** No guardan nada. Si el reset termina bien, su respuesta sustituye lo editado mientras tanto, porque «Restablecer» descarta el borrador. Si falla, se conserva todo. Bloquear los campos exigiría cambiar el formulario y quitaría el foco, sin evitar ninguna incoherencia.
- **D6 — Un reset fallido no toca el borrador.** `loadProfile` ya captura el error, lo muestra y no llama a `showProfile`. Con D1 los controles vuelven a estar disponibles. En Rust, un fallo al escribir tampoco cambia el perfil guardado (`crates/core/src/config/profiles.rs:56-71`).
- **D7 — Sin cambios en Rust.** Basta con que la UI no envíe un comando de perfil hasta que termine el anterior.

## Criterios de aceptación

- **CA1 — Guardar durante el reset.** Dado un perfil guardado con puerto 9000 y `profile_reset` en vuelo, cuando se intenta guardar, entonces «Guardar perfil» está desactivado y `profile_save` se llama 0 veces. Al responder el reset, el puerto es 8080 y el botón vuelve a estar activo.
- **CA2 — Puerto sugerido durante el reset.** Dado un error `PortBusy` con sugerencia 8081 y `profile_reset` en vuelo, cuando se pulsa «Usar puerto 8081», entonces `profile_save` se llama 0 veces y el puerto final es el que devuelve el reset.
- **CA3 — Un solo reset y selector bloqueado.** Dado `profile_reset` en vuelo, cuando se vuelve a pulsar «Restablecer» o se intenta cambiar de modelo, entonces hay 1 llamada a `profile_reset`, el selector está desactivado y no hay más llamadas a `profile_get`.
- **CA4 — Reset fallido.** Dado un borrador editado, cuando `profile_reset` falla, entonces se muestra el error, el borrador conserva todos sus valores y «Guardar perfil», «Restablecer», «Iniciar» y el selector vuelven a estar activos.
- **CA5 — La consulta al proveedor no se pierde.** Dada una consulta que responde con el reset en vuelo, cuando el reset termina, bien o mal, y el borrador está intacto y sin guardar, entonces el formulario adopta los valores del proveedor. La consulta no se cancela ni se repite.
- **CA6 — Restablecer durante un guardado.** Dado `profile_save` en vuelo, cuando se pulsa «Restablecer», entonces `profile_reset` se llama 0 veces y el botón vuelve a estar activo al terminar el guardado.
- **CA7 — Iniciar.** Dado un modelo listo y un guardado o un reset en vuelo, cuando se pulsa «Iniciar», entonces está desactivado y `server_start` se llama 0 veces. Al terminar, se activa y al pulsarlo hay 1 llamada. Con el servidor en marcha, «Parar» sigue activo durante el reset.

## Tareas

### T1 — «Restablecer» ocupa el perfil hasta que termina
- **Ficheros/módulos:** `ui/src/views/Run.svelte` (`reset` y `runReset`), `ui/src/views/Run.test.ts`.
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4 (salvo «Iniciar»), CA5, CA6
- **Subtareas:**
  - [x] T1.1 Escribir los tests de la tabla y comprobar que los marcados «rojo» fallan sin el arreglo.
  - [x] T1.2 Añadir `runReset()` y asignar su promesa a `resetting` (D1), con un comentario de una línea que explique por qué la liberación va dentro de la promesa.
  - [x] T1.3 Sustituir `cambiar_de_modelo_durante_la_espera_al_restablecer_descarta_la_consulta` por `selector_bloqueado_durante_el_restablecimiento`: el escenario antiguo deja de ser posible. El descarte de consultas de otro modelo lo siguen cubriendo `respuesta_tardia_de_otro_modelo_que_%s` y `volver_al_mismo_modelo_descarta_su_consulta_anterior`.
  - [x] T1.4 Verificar por mutación los tests marcados «verde» y deshacer cada mutación:
    - quitar la guarda de `reset()` hace fallar `restablecer_durante_un_guardado_no_se_envia`;
    - liberar `profileBusy` después de que se resuelva `resetting` (tres `then` encadenados; con dos sobrevive, según comprobó el developer, porque el modo dev de Svelte añade microtareas a cada `await`) hace fallar `consulta_que_responde_durante_restablecer_no_la_pisa_un_%s_anterior`, que ya existe, y el caso «intacto» de `consulta_durante_un_restablecer_que_falla`.
- **Tests unitarios** (`Run.test.ts`, con respuestas diferidas, sin red ni reloj). «Hoy» es el resultado antes del arreglo:
  | Test | Hoy | Entrada | Resultado esperado |
  |---|---|---|---|
  | `guardar_durante_restablecer_no_envia_el_borrador_antiguo` | rojo | perfil guardado con puerto 9000; «Restablecer» sin responder; `fireEvent.submit` sobre el formulario; después responde con el defecto | en vuelo: «Guardar perfil» desactivado; `profile_save` 0 llamadas. Al final: puerto 8080 y botón activo |
  | `usar_puerto_sugerido_durante_restablecer_no_guarda` | rojo | estado `PortBusy` con 8081; «Restablecer» y «Usar puerto 8081» sin `await` entre ellos; después responde con puerto 8080 | `profile_save` 0 llamadas; botón del puerto desactivado en vuelo; puerto final 8080 |
  | `restablecer_dos_veces_envia_una_peticion` | rojo | dos pulsaciones de «Restablecer» sin `await` entre ellas | `profile_reset` 1 llamada |
  | `selector_bloqueado_durante_el_restablecimiento` | rojo | dos modelos; «Restablecer» sin responder; `change` hacia el otro | selector desactivado y `profile_get` 1 llamada; al responder, selector activo |
  | `restablecer_que_falla_conserva_el_borrador_y_desbloquea` | rojo | puerto 9000 guardado; temperatura editada a 0.3; `profile_reset` diferido que rechaza `{ code: "Io", message: "Error de acceso al disco" }`; después «Guardar perfil» | en vuelo: «Guardar perfil» desactivado. Tras el fallo: alerta con el mensaje, puerto 9000, temperatura 0.3 y «Guardar perfil», «Restablecer» y selector activos; `profile_save` 1 llamada con esos valores |
  | `consulta_durante_un_restablecer_que_falla` (`it.each`: intacto, editado) | verde | estado `pending`; sin editar o con el puerto a 9000; «Restablecer»; la consulta responde con 0.7; el reset falla | intacto: temperatura 0.7. Editado: puerto 9000, temperatura 0.8 y botón «Usar valores del proveedor». En ambos, 1 llamada a `profile_provider_refresh` |
  | `restablecer_durante_un_guardado_no_se_envia` | verde | «Guardar perfil» sin responder y «Restablecer», sin `await` entre ellos | `profile_reset` 0 llamadas; botón desactivado en vuelo y activo al terminar |
  | `edicion_durante_restablecer_se_sustituye_por_el_resultado` | verde | «Restablecer» sin responder; puerto editado a 9500; responde con el defecto | puerto 8080 (fija D5) |

  Todos los demás tests de `Run.test.ts` deben seguir en verde sin cambios.

### T2 — «Iniciar» espera a que termine el cambio de perfil
- **Ficheros/módulos:** `ui/src/views/Run.svelte` (`canStart`), `ui/src/views/Run.test.ts`.
- **Depende de:** T1
- **Cubre:** CA7 y la parte de «Iniciar» de CA4
- **Subtareas:**
  - [x] T2.1 Escribir los tests de la tabla y comprobar los «rojo».
  - [x] T2.2 Añadir `!profileBusy` a `canStart`. `canStop` no cambia.
- **Tests unitarios:**
  | Test | Hoy | Entrada | Resultado esperado |
  |---|---|---|---|
  | `iniciar_desactivado_durante_%s` (`it.each`: restablecer, guardar) | rojo | servidor detenido y runtime listo; la operación sin responder; pulsar «Iniciar»; después responde; pulsar de nuevo | en vuelo: desactivado y `server_start` 0 llamadas. Al terminar: activo y 1 llamada con `{ modelId }` |
  | `iniciar_activo_tras_un_restablecer_fallido` | verde | `profile_reset` rechaza con `Io` | «Iniciar» activo |
  | `parar_disponible_durante_restablecer` | verde | servidor `Ready`; «Restablecer» sin responder | «Parar» activo |

  Mutación: añadir `!profileBusy` a `canStop` hace fallar `parar_disponible_durante_restablecer`.

## Fuera de alcance

- **#330** (vaciar «Número de hilos») y **#333** (repo de la caché de Hugging Face): van en sus propias ramas.
- Serializar los comandos de perfil en Rust (D7).
- Bloquear «Guardar perfil» o «Restablecer» con `server_start` en vuelo. Es el mismo caso que cambiar el perfil con el servidor ya en marcha: los cambios valen para el siguiente arranque.
- El aviso «Los cambios se aplicarán al reiniciar el servidor» solo sale al guardar, no al restablecer con el servidor en marcha. Ya era así y no forma parte de #332.
- Salir de Ejecución con un reset en vuelo y volver: la vista se crea de nuevo y no conoce la operación anterior. Ya ocurre hoy con el guardado.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Con `profileBusy` activo se pierde la respuesta de la consulta al proveedor (D7 y T10 del plan 044). | D1 lo libera dentro de la promesa a la que espera `refreshProvider`. Lo fijan un test que ya existe y el caso «intacto», ambos verificados por mutación (T1.4). |
| Un `profile_reset` que no responde nunca deja bloqueados el perfil, el selector e «Iniciar». | Es lo que ya pasa con `profile_save`. El comando es local y sin red, y «Parar» y la navegación siguen disponibles. |
| Se borra un test del plan 044. | Su escenario exige cambiar de modelo durante el reset, que ahora está bloqueado. Lo sustituye el test del bloqueo (T1.3). |

## Preguntas abiertas

Ninguna.
