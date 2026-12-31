# JavaScript and TypeScript projects

This file holds Tifan's decisions. For commands and options, use `vp <command> --help` and the linked official docs.

New projects run on Vite+ (`vp`) and Node. Bun is the package manager everywhere, and the runtime only for HTTP servers (Hono).

## Steps

1. **Pick the template** from what the project is for:

   | Need                                 | Template                              |
   | ------------------------------------ | ------------------------------------- |
   | Website                              | see [websites.md](websites.md)        |
   | Browser-only app, no server or SEO   | `vite:application`                    |
   | Publishable package                  | `vite:library`                        |
   | Several apps or packages in one repo | `vite:monorepo`                       |
   | A framework the user names           | its shorthand from `vp create --list` |
   | HTTP server                          | `hono` with its Bun template          |

2. **Scaffold** with [`vp create`](https://viteplus.dev/guide/create): non-interactive, Bun as package manager, agent instructions in `AGENTS.md`, no editor files, and a Git repo. Leave the generated `package.json` settings and the Vite+ block in `AGENTS.md` as they are; add project notes outside that block.

3. **Pin Node** to the latest LTS in `.node-version`, with [`vp env pin`](https://viteplus.dev/guide/env).

4. **Copy the format settings** (`fmt`) from `vite.config.ts` in `tifandotme/tifan.me`, with `ignorePatterns` for this project's generated files. Then run `vp check --fix`.

5. **Verify.** Done when a clean `vp install` passes, and so do the project's own check, test, and build scripts.

## Bun install settings

The global `~/.config/.bunfig.toml` sets the isolated linker and the global store. Add a project [`bunfig.toml`](https://bun.com/docs/runtime/bunfig) only when a tool breaks with them. Change only the setting that breaks, under a comment that names the tool and what fails. Known cases:

- **Expo and React Native** need a flat `node_modules`: use the hoisted linker.
- **Turbopack**, tools that patch files in `node_modules`, and `tsc` when it finds conflicting copies of one `@types` package: turn the global store off.

## Running code

Run scripts on Node with `vpx <file>`. Run a Hono server with Bun, as its template sets up.
