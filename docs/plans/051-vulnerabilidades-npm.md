# 051 — Vulnerabilidades de npm en `ui/`

- **Tipo:** chore
- **Estado:** hecho (2026-12-27)
- **Rama:** chore/051-vulnerabilidades-npm
- **Fase del roadmap:** mantenimiento posterior al MVP ([docs/MVP.md](../MVP.md)). No toca la app distribuida.

## Objetivo

Dejar `npm audit` de `ui/` sin vulnerabilidades, para que quien desarrolla o compila la app no use versiones afectadas de `cross-spawn` y `minimatch`.

## Contexto

`npm --prefix ui audit` (2026-12-27) da 2 vulnerabilidades, 1 crítica y 1 baja. Con `--omit=dev` da 0: son dependencias transitivas de desarrollo y no van en el instalador.

| Paquete | Instalada | Avisos | Primera versión corregida | Rangos de los dependientes (`ui/package-lock.json`) | Versión objetivo |
|---|---|---|---|---|---|
| `cross-spawn` | 7.0.6 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) (crítica) y [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) (alta), corregidas en 7.1.0; [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) (alta), en 7.1.1 | **7.1.1** para los tres | `eslint`: `^7.0.6` | 7.1.2 |
| `minimatch` | 11.0.9 | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) (baja) | **11.0.10** | `eslint` y `@eslint/config-array`: `^11.0.5`; `@typescript-eslint/typescript-estree`: `^11.0.1` | 11.0.28 |

Todas las versiones corregidas caben en los rangos. Basta con cambiar `ui/package-lock.json`, sin tocar `ui/package.json` ni usar `overrides`. `cross-spawn` 8.0.0 es la `latest`, pero queda fuera de `^7.0.6` y no hace falta.

**Arrastre imprescindible.** `minimatch` 11.0.28 exige `brace-expansion ^5.1.6` (instalada 5.1.0) y `@isaacs/nonrecursive-glob-match ^1.1.13` (instalada 1.1.0), así que las dos suben también. `cross-spawn` 7.1.2 declara las mismas dependencias que 7.0.6 y no arrastra nada. El diff esperado son **cuatro entradas**, con estos valores del registro oficial consultados el 2026-12-27:

| Entrada `node_modules/…` | Antes | Después | `integrity` esperada |
|---|---|---|---|
| `cross-spawn` | 7.0.6 | 7.1.2 | `sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==` |
| `minimatch` | 11.0.9 | 11.0.28 | `sha512-jtXG/cRrI1RoEbBqbbMYLA/+rXk52vFbsbo5wW4+YnBnUwhQHbVT0/mPgdfwTlKq2m2MGRrWKELY/UomAaL0VQ==` |
| `brace-expansion` | 5.1.0 | 5.1.6 | `sha512-5lEFQ+l0ycwynRkc7f9Cny32Pe2tmBvE2G7qtlXR+bFo270j9N0v5pUDuJQDzbzFPwVjEEijs70FMeAnv4bsSw==` |
| `@isaacs/nonrecursive-glob-match` | 1.1.0 | 1.1.13 | `sha512-ap2HdFYRGVOtvlEWco4U6rroKG8eFIjVCZPggbCBzctGQ/b/U6AFpfYiQazEkpo7aHxf6e7rJjjuRttbcgCylQ==` |

**Otros lockfiles.** `ui/package-lock.json` es el único `package-lock.json` del repositorio, aparte de sus copias en los worktrees.

**Ramas abiertas.** Los planes 046, 048 y 050 no mencionan `package-lock.json` ni `package.json`. Las entradas afectadas de sus tres worktrees tienen las mismas versiones que `main`, así que no se esperan conflictos. Tras fusionar este plan, cada rama recibe el cambio al integrar `main` y necesita `npm --prefix ui ci`.

## Criterios de aceptación

- **CA1** — Dado el lock actualizado, cuando se ejecuta `npm --prefix ui audit`, entonces informa de 0 vulnerabilidades y sale con código 0.
- **CA2** — Dado el lock actualizado, cuando se ejecuta `npm --prefix ui ci`, entonces sale con código 0 y `git status --short` no muestra cambios nuevos.
- **CA3** — Dado el diff contra `origin/main`, cuando se revisa `ui/package-lock.json`, entonces solo cambian las cuatro entradas de la tabla, con su versión, un `resolved` que empieza por `https://registry.npmjs.org/` y la `integrity` indicada; las cuatro conservan `"dev": true`.
- **CA4** — Dado el diff contra `origin/main`, cuando se listan los ficheros, entonces `ui/package.json` no aparece y la salida de `npm --prefix ui ls --omit=dev --all --package-lock-only` es igual antes y después.
- **CA5** — Dado el árbol instalado con `npm ci`, cuando se ejecuta `node scripts/quality-gate.mjs`, entonces termina en verde.

## Tareas

### T1 — Actualizar las dependencias vulnerables en el lock
- **Ficheros/módulos:** `ui/package-lock.json`
- **Depende de:** —
- **Cubre:** CA1, CA2, CA3, CA4, CA5
- **Subtareas:**
  - [x] T1.1 Guardar el estado previo fuera del repositorio: salida de `npm --prefix ui audit` (debe dar las 2 vulnerabilidades) y de `npm --prefix ui ls --omit=dev --all --package-lock-only`.
  - [x] T1.2 Ejecutar `npm --prefix ui audit fix --package-lock-only`, sin `--force`.
  - [x] T1.3 Revisar `git diff -- ui/package-lock.json` contra la tabla de cuatro entradas. Si cambia algo más, restaurar el fichero con `git restore ui/package-lock.json` y probar `npm --prefix ui update cross-spawn minimatch --package-lock-only`. Si sigue habiendo cambios ajenos, parar e informar al orchestrator. No se edita el lock a mano.
  - [x] T1.4 Ejecutar `npm --prefix ui ci`, las comprobaciones de la tabla y el quality gate.
- **Tests unitarios:** no se añaden. No cambia código propio, y un test que ejecutara `npm audit` dependería de la red (R3). La reproducción del problema es `audit_antes`; los tests y el lint existentes hacen de regresión.

  | Comprobación | Entrada | Resultado esperado |
  |---|---|---|
  | `audit_antes` | `npm --prefix ui audit` con el lock de `main` | 2 vulnerabilidades (1 crítica, 1 baja), código distinto de 0 |
  | `audit_despues` | `npm --prefix ui audit` con el lock nuevo | 0 vulnerabilidades, código 0 |
  | `ci_limpio` | `npm --prefix ui ci` y `git status --short` | código 0; solo los cambios previstos de la tarea |
  | `diff_acotado` | `git diff origin/main -- ui/package-lock.json` | las cuatro entradas de la tabla, con versión, `resolved` e `integrity` correctas |
  | `manifiesto_intacto` | `git diff --exit-code origin/main -- ui/package.json` | código 0, sin salida |
  | `produccion_intacta` | `npm --prefix ui ls --omit=dev --all --package-lock-only` antes y después | salidas idénticas |
  | `gate_verde` | `node scripts/quality-gate.mjs` | código 0 |

## Fuera de alcance

- Actualizar `eslint`, `typescript-eslint` o cualquier otra dependencia, y pasar a `cross-spawn` 8.
- Añadir `npm audit` al quality gate o a la CI: depende de la red y de avisos que cambian sin tocar el código.
- Dependencias de Rust (`Cargo.lock`) y skills de terceros en `.claude/skills/`.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Entre la escritura del plan y su ejecución se publica una versión nueva dentro del rango y no coincide con la tabla | Se acepta si `cross-spawn` es ≥ 7.1.1 y < 8 y `minimatch` ≥ 11.0.10 y < 12, y si `integrity` coincide con la que publica `https://registry.npmjs.org/<paquete>/<versión>`. El developer lo comunica y el orchestrator actualiza la tabla |
| La versión local de npm reescribe otras partes del lock | T1.3 exige las cuatro entradas y define qué hacer si aparece algo más |
| `cross-spawn` 7.1.1 cambia el comportamiento: `spawn('npm install')`, con los argumentos dentro del nombre, falla con `ENOENT` en Windows | No afecta: solo lo usa `eslint` en `--init`, `--mcp`, `--inspect-config` y `--env-info`, no en `eslint .`, y ahí pasa el programa y los argumentos por separado |
| `minimatch` cambia qué ficheros casan con los patrones de ESLint | El lint del gate debe seguir en verde; `ui/eslint.config.js` no se toca |

## Preguntas abiertas

Ninguna.
