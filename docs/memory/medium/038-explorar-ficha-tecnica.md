---
schema: memoria-plan/2
plan: 038-explorar-ficha-tecnica
estado: cerrado
---

# Memoria del plan 038-explorar-ficha-tecnica

## Patrones del plan

### Decisiones

- **analizador-null-ante-duda** — formatParams devuelve null si redondea a 0M (T4, T7, T13)
- **aritmetica-u128-sin-desborde** — Búsqueda de cierres con posición cacheada (NextChar): lineal sin cambiar el comportamiento de enlaces. (T5)
- **aserto-por-identidad** — asertos de ausencia sobre container.textContent para incluir paneles ocultos (T2, T3, T4, T16, T18)
- **condicion-sin-test** — los minor del C1 (aserción de Temperatura, Sin dato en Min P/penalización/máx. salida, restringido en el mismo p) quedan cubiertos (T1, T2, T3, T4, T7, T11, T12, T13, T15, T18)
- **fixture-ampliado** — App.test amplia info con los campos nuevos de ModelInfo porque detailTitle necesita base_model null (T6, T16)
- **formato-serializacion-snake-case** — tipos TS de TechSheet/HiddenCounts/GgufInfo verificados contra los Serialize de Rust y json_tech_sheet_para_la_ui (T7, T10, T12, T13)
- **fuente-unica-por-bloque** — license_name se toma de la misma fuente que license para no mezclar base y GGUF (T10, T11, T13, T14, T15, T17, T18)
- **fuera-de-alcance-respetado** — El MVP no promete aplicar ajustes recomendados ni entrada de imágenes (#60), coherente con el fuera de alcance del plan (T4, T15, T16, T17, T18, T19)
- **limitacion-documentada** — T19.2 (comprobación manual con HF real) se apunta como pendiente en el PR por decisión del usuario; no es código y no bloquea (T3, T4, T5, T6, T7, T8, T9, T11, T17, T18, T19)
- **limite-incluye-elipsis** — truncated solo si se supera max_bytes; cuerpo igual al límite lee hasta el fin y da false (T8)
- **origen-estricto-link** — model_page_for parte de la constante HF_BASE_URL y RepoId::parse (ASCII, sin '..', un solo '/'), sin vía para URLs ajenas (T8, T12)
- **primera-coincidencia-estricta** — se toma el primer título por categoría; si queda vacío se omite la categoría (T6)
- **refactor-equivalente** — $state proxifica solo objetos planos y arrays; los HTMLElement se guardan sin proxy, así que focus() actúa sobre el nodo real y $state.raw seguiría avisando (T1, T3, T4, T5, T6, T9, T11, T12, T14, T15, T16, T17)
- **tdd-verificado-por-mutacion** — El aviso es de runtime (console.warn), no de compilador; test espía console.warn, visto en rojo antes del arreglo. (T2, T5, T6, T10, T11, T16, T17)

### Errores

- **acoplamiento-library-error** — hf_open_model_page usa run_blocking de library, que obliga a envolver el error del opener en LibraryError (minor) (T12)
- **cache-ficha-restringida** — ficha Restricted cacheada tras cambiar token; corregido en replace_token y model_sheet (#306). (T11 · #306)
- **cache-sin-invalidar-por-token** — la caché de fichas no se invalidaba al cambiar el token, resuelto y cerrado #306 (T11 · #306)
- **clave-each-duplicada** — each con texto como clave rompe con datos repetidos; corregido con indice (#308) (T18 · #308)
- **codigo-muerto** — minor: VariantRow conserva la rama recommended (clase, aria-label, badge, button-primary) y explore.css tr.recommended td, inalcanzables tras T16 (R7) (T16)
- **comentario-incompleto** — minor: el comentario de replace_token solo justifica Relaxed por el cerrojo de la cache, no por el RwLock del cliente; infos.clear() redundante en el test info_cargada_con_token_anterior_no_se_cachea (T11)
- **condicion-sin-test** — ajustes_valores_y_fuente no comprueba «1» ni el contexto máximo con su origen (CA10) (T3, T4, T5, T10, T16, T18 · #305)
- **config-vacio-no-missing** — parse_model_config devuelve Some(default) con un objeto sin campos; D11 llama Missing a "fichero sin los campos", conviene None como parse_generation_config (minor) (T7)
- **continuacion-de-subvineta** — la continuación de una subviñeta descartada se pega a la viñeta padre #304 (T6 · #304)
- **disclosure-sin-hidden** — minor: con la tabla plegada aria-controls apunta a un id inexistente; en T15 se exigio elemento siempre en el DOM con hidden (T16)
- **estado-base-no-derivado** — base Restricted con ficheros Missing da settings/training Missing en vez de Restricted (CA10), base 404 no equivale a sin base #305 (T10 · #305)
- **estado-ui-no-reiniciado** — whyOpen no se reinicia al buscar de nuevo y explorar_sin_style_en_linea no renderiza contador ni explicación (minor) (T15)
- **fixture-ampliado** — el fixture de App.test.ts carecía de campos de ModelInfo (base_model undefined rompía detailTitle); se amplió (T16)
- **limitacion-documentada** — sangría comparada con 0 en vez de con la viñeta abierta; continuación de subviñeta pegada al padre (#304) (T6 · #304)
- **opener-en-hilo-async** — minor: open_url (ShellExecuteW en Windows) se llama en el worker async sin run_blocking, a diferencia de library_reveal (T12)
- **parser-cuadratico** — link_at recorre el resto del texto por cada [; 262144 [ tardan 7 s release / 57 s debug (#302) (T5 · #302)
- **refactor-equivalente** — minor: raw_url duplica la condición de resolve_url (url.rs:130 y 137); conviene un helper común. (T1)
- **reformateo-ajeno** — minor: reformateo a 80 columnas de withoutRepeated, FailedOperation y tests previos sin relación con T14 (T14)
- **subvineta-por-sangria-absoluta** — una sangría absoluta, en vez de relativa a la viñeta abierta, se come las viñetas 2..n de una lista con sangría #304 (T6 · #304)
- **test-del-plan-ausente** — falta titulo_dentro_de_codigo_no_cuenta (## Training dentro de ``` -> []) de la tabla de T6 (T6)
- **texto-plan-ignorado** — chatTemplateLabel(true) devuelve «Incluida en el modelo» pero T18 proveedor_datos fija «Incluida en el GGUF» (T13)
- **texto-restringido-sin-ajustes** — RESTRICTED_MESSAGE no remite a Ajustes, exigido por T18 ajustes_restringidos (T13)
- **texto-singular** — minor: con N=1 el boton dice Ver otras 1 cuantizaciones (T16)
- **vineta-con-continuacion** — una viñeta partida en dos líneas se corta a media frase y se pierden las siguientes, #303 (T6 · #303)

## T1

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a1f22629cb4ebd165 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a8725b1c7aae37198 | verde | APPROVED |

## T2

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | aa46a0bf18e5102db | verde | APPROVED |

## T3

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a084ca62a47f44545 | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a6f3d0203cf897f77 | verde | APPROVED |

## T4

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-15 | 1 | a8a31ba1ea7c1cfbe | verde | APPROVED |
| 2 | 2026-12-15 | 1 | a1ce3a375f726044a | verde | APPROVED |
| 3 | 2026-12-15 | 1 | ac242dce4a8dfcb2f | verde | APPROVED |

## T5

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a2be0cb65a9e64bb4 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a7723698d94106ce7 | verde | APPROVED |

## T6

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a7a6229e5de98811d | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a6806ea17504b1878 | verde | CHANGES_REQUESTED |
| 3 | 2026-12-16 | 1 | a4ef775dc4c47860d | verde | APPROVED |

## T7

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ac5508d5087fc3cfe | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a179872bf386e6e15 | verde | APPROVED |

## T8

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a939ba6bf5e194a16 | verde | APPROVED |

## T9

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | aab3e87be04ccf043 | verde | APPROVED |

## T10

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a95fc3a67621dad13 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a2d794d88baee31d9 | verde | APPROVED |
| 3 | 2026-12-16 | 1 | a27d5a1b491275e6e | verde | APPROVED |

## T11

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a75f961945f575af7 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a0362357349e5877d | verde | APPROVED |
| 3 | 2026-12-16 | 1 | ad48880da1ef30b7f | verde | APPROVED |
| 4 | 2026-12-16 | 1 | a0203e9f5659d450a | verde | APPROVED |

## T12

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ab5168bf287aab8b3 | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ac02ff650897fb8f4 | verde | APPROVED |

## T13

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | ac072839df5264260 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | ab505d3c3f2c95d27 | verde | APPROVED |

## T14

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a229d1728ba2b9eed | verde | APPROVED |
| 2 | 2026-12-16 | 1 | ac0e95d818ecfa76a | verde | APPROVED |

## T15

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a4adc42c721a18500 | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a864958bed2900e1d | verde | APPROVED |

## T16

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a6e01e4f15768d3f7 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a7d17a23530b57f8d | verde | APPROVED |

## T17

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a1355f7ffa6f302ae | verde | APPROVED |
| 2 | 2026-12-16 | 1 | a666e8541684e8303 | verde | APPROVED |

## T18

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | a507e7e9998b32e08 | verde | CHANGES_REQUESTED |
| 2 | 2026-12-16 | 1 | a4526d5838e39342b | verde | APPROVED |

## T19

### Ciclos

| Ciclo | Fecha | Developer | Reviewer | Gate | Veredicto |
|---|---|---|---|---|---|
| 1 | 2026-12-16 | 1 | af6f6b96143f9d458 | verde | APPROVED |
