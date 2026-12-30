# JavaScript and TypeScript projects

New projects run on Vite+ (`vp`) and Node. Bun is the package manager everywhere, and the runtime only for HTTP servers (Hono).

## Steps

1. **Pick the template** from what the project is for:

   | Need                                 | Template                              |
   | ------------------------------------ | ------------------------------------- |
   | Web app                              | `vite:application`                    |
   | Publishable package                  | `vite:library`                        |
   | Several apps or packages in one repo | `vite:monorepo`                       |
   | A framework the user names           | its shorthand from `vp create --list` |
   | HTTP server                          | `hono` with its Bun template          |

2. **Scaffold** non-interactively:

   ```bash
   # Builtin templates (vite:*) take --directory
   vp create vite:application --directory <dir> --no-interactive --package-manager bun --agent amp --no-editor --git

   # Third-party templates take the directory after --, in the template's own options
   vp create hono --no-interactive --package-manager bun --agent amp --no-editor --git -- <dir> --template bun --pm bun --install
   ```

   `--package-manager bun` writes `devEngines.packageManager` into `package.json`; leave `package.json` as generated. `--agent amp` writes the Vite+ block into `AGENTS.md`; keep that block intact and add project notes outside its `VITE PLUS` markers.

3. **Finish the repo files**, in `<dir>`:

   ```bash
   vp env pin lts --target node-version
   ```

   Bun takes its install settings (isolated linker, global store) from `~/.config/.bunfig.toml`. Add a project `bunfig.toml` only for an incompatibility, holding the changed line under its comment. Copy the pair that matches:

   ```toml
   [install]
   # Expo and React Native need a flat node_modules.
   linker = "hoisted"
   ```

   ```toml
   [install]
   # Turbopack does not follow links into a store outside the project.
   globalStore = false
   ```

   ```toml
   [install]
   # tsc resolves conflicting copies of one @types package from the global store.
   globalStore = false
   ```

   ```toml
   [install]
   # <tool> patches files in node_modules, which would change them for every project.
   globalStore = false
   ```

   For any other incompatibility, write one comment line naming the tool and what fails.

   Replace the generated `fmt: {}` in `vite.config.ts` with the format settings `tifandotme/tifan.me` uses, then run `vp check --fix`. Add `ignorePatterns` for generated files.

   ```ts
   fmt: {
     semi: false,
     useTabs: false,
     tabWidth: 2,
     printWidth: 100,
     sortImports: {
       newlinesBetween: true,
     },
   },
   ```

4. **Verify.** Done when all of these hold in `<dir>`:

   - `vp install` from a clean `node_modules` passes.
   - The project's own checks pass, as its `package.json` scripts define them: `vp run ready` in a monorepo; otherwise `vp check`, `vp test` when the template ships tests, and `vp run build` (a library builds with `vp pack`, an app with `tsc && vp build`).
   - `jq -r .devEngines.packageManager.name package.json` prints `bun`.
   - `.node-version` and `AGENTS.md` exist.

## Running code

Run scripts with `vpx <file>` on Node. Run a Hono server's entry with Bun (`bun run --hot src/index.ts`), as its template sets up.
