# Worktrees por rama

Cada plan se desarrolla en su propio git worktree, `.claude/worktrees/NNN-slug`, con la rama `tipo/NNN-slug`. El flujo está en [CLAUDE.md](../CLAUDE.md) y la regla en R10 de [GOVERNANCE.md](GOVERNANCE.md). Diseño completo: [plan 042](plans/042-worktrees-por-rama.md).

## Comandos

- `node scripts/worktree.mjs create <tipo>/<NNN-slug>`: crea el worktree desde `origin/main`, mueve el plan, copia `.claude/settings.local.json`, lo bloquea con `git worktree lock` y ejecuta `npm ci` en `ui`. Imprime la ruta absoluta en la última línea. Si el worktree ya existe, al relanzarlo completa el plan, los settings y el lock que falten, pero no repite `npm ci`.
- **Salir antes de planificar o crear:** si la sesión está dentro de un worktree, `ExitWorktree` (conservar) antes de llamar al planner, de `git pull` o de `create`. El planner hereda el `cwd`, Claude Code (K3) bloquea el `pull` sobre el principal desde un worktree y `create` busca un plan nuevo sin versionar solo en el principal.
- `node scripts/worktree.mjs remove <NNN-slug>`: borra el worktree y su rama una vez fusionada en `origin/main`. Se niega si hay cambios sin commit, sesiones en `docs/memory/short/` (R11) o si el `cwd` está dentro del worktree (`ExitWorktree` primero). No usa `--force`.

## Costes

- **`target/` de Rust:** uno por worktree. El primer gate compila todo en frío (Tauri incluido) y ocupa unos GB. `remove` libera el espacio.
- **`ui/node_modules`:** `create` ejecuta `npm ci`, que necesita red. Si falla, el worktree se conserva y el mensaje indica la orden a repetir: `npm --prefix ui ci`.

## Riesgos en Windows

- **Rutas largas:** el prefijo `.claude\worktrees\NNN-slug` suma unos 45 caracteres. Si aparece «Filename too long»: `git config core.longpaths true`.
- **Ficheros bloqueados:** `remove` falla si un proceso usa ficheros del worktree (un `.exe` en marcha, VS Code o rust-analyzer abiertos). El script vuelve a bloquear el worktree y explica la causa. Se cierra el proceso y se repite `remove`.

## Recuperación

- **Worktree registrado sin directorio:** `create` lo rechaza. `git worktree unlock <ruta>`, `git worktree prune` y se relanza `create`.
- **Directorio sin registrar o worktree de otra rama:** `create` lo rechaza. Se revisa con `git worktree list`.
- **Borrado a mano de un worktree con cambios o sesiones pendientes:** `git worktree unlock`, `git worktree remove --force` y `git branch -D`. Solo si se descarta el trabajo.

## Limitaciones

- Los hooks se ejecutan desde el código del checkout principal (en `main`): un cambio de hooks solo tiene efecto al fusionarse.
- `guard-shell` lee la rama en el `cwd` del input, no en el destino de un `git -C <otro>` o de `cd <otro> && git commit`. Lo cubre Claude Code, que en una sesión aislada bloquea esas órdenes sobre el principal, y el `pre-commit` sigue ejecutando el gate.
- **Worktrees de ramas anteriores al plan 042:** llevan los tests antiguos, que no limpian las variables `GIT_*` que git exporta al `pre-commit`; en su primer commit pueden corromper la configuración común del repositorio (`core.bare`, HEAD). Se recomienda partir de `origin/main` actualizado, ya con el arreglo.
- Los hooks no obligan a usar un worktree: la reserva clásica (`git switch -c` en el principal) sigue siendo válida.
