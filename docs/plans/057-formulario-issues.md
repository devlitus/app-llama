# 057 — Formulario de issues para usuarios

- **Tipo:** chore
- **Estado:** hecho (aprobado el 2026-12-27; sin tests unitarios, excepción a R4 aceptada por el usuario)
- **Rama:** chore/057-formulario-issues
- **Fase del roadmap:** posterior al MVP ([docs/MVP.md](../MVP.md)). No toca la app.

## Objetivo

Quien use app-llama puede avisar de un problema en GitHub respondiendo cuatro preguntas sencillas, sin saber nada del código.

## Contexto

- **Hoy solo existe `.github/ISSUE_TEMPLATE/bug.yml`**, pensado para el equipo. Obliga a indicar una «Ubicación» del tipo `crates/core/src/download/mod.rs:42`.
- **Nada depende de las plantillas:** ningún script, test, hook ni workflow lee `.github/ISSUE_TEMPLATE/`. El reviewer crea sus issues con `gh issue create --title … --label … --body …`, sin plantilla.
- **Etiquetas:** se usa solo `bug`, que ya figura en la [governance](../GOVERNANCE.md). GitHub no añade etiquetas que no existan. `review` y `severity:*` son del reviewer.
- **Orden:** GitHub muestra las plantillas por orden alfanumérico del fichero ([documentación](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/configuring-issue-templates-for-your-repository)). Con `1-problema.yml`, el formulario nuevo sale antes que `bug.yml` sin renombrarlo.
- **`config.yml` no hace falta:** sirve para ocultar las issues en blanco o añadir enlaces externos, y aquí no se necesita ninguna de las dos cosas.
- **README (plan 052):** enlaza a la página de issues, así que no hay que cambiarlo. Los dos planes son independientes.

## Criterios de aceptación

- **CA1** — Dado el selector de «New issue» en GitHub, cuando lo abre un usuario, entonces «Tengo un problema con la app» aparece antes que «Bug».
- **CA2** — Dado el formulario, cuando se abre, entonces está en español y pide solo versión de la app, sistema, qué hacías y qué ocurrió, más la casilla de privacidad. No pide rutas, código, planes ni tests.
- **CA3** — Dado el formulario, cuando falta un campo o la casilla, entonces GitHub no deja enviarlo.
- **CA4** — Dado el formulario, cuando se lee desde arriba, entonces lo primero es un aviso de que la issue es pública y de que no se peguen tokens, contraseñas ni rutas con el nombre de usuario, tampoco en capturas.
- **CA5** — Dada la rama, cuando se ejecuta `git diff --name-only origin/main...HEAD`, entonces no aparece `.github/ISSUE_TEMPLATE/bug.yml`.

## Tareas

### T1 — Formulario para usuarios
- **Ficheros/módulos:** `.github/ISSUE_TEMPLATE/1-problema.yml` (nuevo).
- **Depende de:** —
- **Cubre:** CA1–CA5
- **Subtareas:**
  - [x] T1.1 Cabecera: `name: Tengo un problema con la app`, `description: Cuéntanos qué ha fallado. No hace falta saber programar.` y `labels: [bug]`.
  - [x] T1.2 Cuerpo, en este orden y todo obligatorio salvo el aviso:

    | Tipo | `id` | Etiqueta | Ayuda u opciones |
    |---|---|---|---|
    | `markdown` | — | — | Aviso de CA4 |
    | `input` | `version` | Versión de la app | «La encuentras en Ajustes > Acerca de. Si la app no se abre, escribe el nombre del instalador que descargaste.» |
    | `dropdown` | `system` | Sistema | Windows 11 · Windows 10 · Otro |
    | `textarea` | `steps` | ¿Qué estabas haciendo? | «Por ejemplo: en Descargas, pausé un modelo y pulsé reanudar.» |
    | `textarea` | `result` | ¿Qué ocurrió? | «Copia el mensaje de error si lo hay. Puedes arrastrar una captura.» |
    | `checkboxes` | `privacy` | Privacidad | «He comprobado que no incluyo tokens, contraseñas ni rutas personales.» |

    En `checkboxes`, `required: true` va dentro de la opción; en los demás, en `validations`.
  - [x] T1.3 Pasar `node scripts/quality-gate.mjs`.
- **Tests unitarios:** ninguno. Es configuración declarativa que solo interpreta GitHub, y un test repetiría el contenido del fichero. Aprobar el plan acepta esta excepción a R4.
- **Comprobaciones:**

  | Quién y cuándo | Cómo | Resultado esperado |
  |---|---|---|
  | Developer y reviewer | Comparar el fichero con T1.1, T1.2 y la [sintaxis de formularios](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms) | Coincide; `id` únicos; están `name`, `description` y `body` |
  | Reviewer | `git diff` de CA5 | No aparece `bug.yml` |
  | Orchestrator, tras el push | Abrir el fichero de la rama en GitHub | Sin avisos de error de formato |
  | Orchestrator, tras fusionar | Abrir `https://github.com/devlitus/app-llama/issues/new/choose` con sesión iniciada, sin enviar nada | CA1–CA4; «Bug» sigue disponible |

- **Commit:** `chore(github): añade el formulario de issues para usuarios`. No publica versión (R9).

## Fuera de alcance

- Cambiar, renombrar u ocultar `bug.yml`, y añadir `config.yml`.
- Formularios para sugerencias o preguntas, y versión en inglés.
- Etiquetas nuevas o respuestas automáticas.
- Un botón en la app para avisar de problemas.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| GitHub solo activa el formulario al llegar a `main`, así que un error de formato se vería tarde | Se revisa la sintaxis antes, se mira el fichero en la rama y se comprueba el selector justo después de fusionar. `bug.yml` no se ve afectado. |
| Un usuario elige «Bug» por error | El nuevo sale primero y su nombre y descripción se dirigen a usuarios. |
| Alguien publica un token pese al aviso | Aviso al principio y casilla obligatoria. Si ocurre, se edita la issue y se le pide que revoque el token. |
| La lista de sistemas se queda corta cuando haya más plataformas | «Otro» lo cubre. El plan que publique cada plataforma añadirá su opción. |

## Preguntas abiertas

Ninguna.
