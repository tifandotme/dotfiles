# Neovim markdown preview in a Rex pane

Checked 2026-12-10 on the main Mac (macOS 26, arm64). Versions tested: Terminal Browser [`v0.19.0`](https://github.com/zenbu-labs/terminal-browser/tree/c0f05ce27c9f55d7864e91234acb31e5e31e9499) (source read at `c0f05ce2`), Rex server `1.0.2-preview.1` with Rex.app `1.0.1-preview.2`, [Pele `1.13.0`](https://github.com/obsidianmd/pele/tree/3a2f075ee0c3d914f0fad3545fc0f193693975ac), markdown-it `15.0.3`, mdkite.nvim `dded03dc`, and kitehost.nvim (formerly live-server.nvim) [`4cb5c94a`](https://github.com/selimacerbas/kitehost.nvim/tree/4cb5c94a84cc653e0b32e0c9aed95465a36fc94d).

**Recommendation:** use a locally served page (markdown-it plus Pele) in Terminal Browser, opened in a Rex split that the plugin creates itself with `rex split --focus=false`. Terminal Browser ran JavaScript, ES modules, SSE, SVG, CSS variables and images in a Rex pane. Pele rendered a flowchart and a sequence diagram legibly in light and dark. mdkite with `browser = { "terminal-browser", "open", "--split", "right" }` already gives a working preview in a Rex pane, with live reload and scroll sync. Its gaps are focus theft, an ignored split size, and no Pele, so a small plugin is still worth building.

## Terminal Browser is real Chromium drawn with kitty graphics

- **Engine:** Electron offscreen rendering reads Chromium frames from the GPU and sends only changed regions to the terminal through the [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/) ([README, "How does it work?"](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/README.md)). The page reported user agent `terminal-browser/45.5.0 Chrome/156.0.8078.109 Electron/45.5.0` at `devicePixelRatio` 2.
- **Input:** mouse and keys come from the terminal. A small Swift helper reads the cursor and trackpad scroll from macOS for smooth scrolling ([native-scroll-helper.swift](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/pixel/engine/crates/pixel-kitty/native-scroll-helper.swift)). It asked for no permission prompt during the test.
- **Install:** the official script `curl -fsSL https://terminal-browser.sh/install | bash` downloads a checksummed 136 MB tarball to `~/.local/share/terminal-browser/app` (299 MB unpacked) and writes the shim `~/.local/bin/terminal-browser`. A Homebrew cask exists (`brew install --cask terminal-browser`), but it was at `0.16.7` while the script installed `0.19.0`. The tool upgrades itself with `terminal-browser upgrade`.
- **CLI:** `terminal-browser open <url|port|file.html> [--split right|left|down|up] [--size 0.2-0.95] [--transparent]`, plus `ls`, `new-tab`, `shutdown`, `config`, and `action -- <agent-browser command>` for driving the page through CDP (`eval`, `screenshot`, `click`, `set viewport`).
- **Settings worth setting:** `TERMINAL_BROWSER_NO_CHROME=1` hides the toolbar, border and padding ([session.tsx L2257](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/browser/src/session/session.tsx#L2257)). Telemetry and crash reports are on by default; `DO_NOT_TRACK=1` or `terminal-browser config set telemetry.usage off` turns them off.
- **Markdown mode is not usable for live preview:** `terminal-browser open plan.md` renders through remark/rehype with Pele `1.12.0`, but serves the page with CSP `script-src 'none'` and has no file watcher ([markdown.ts](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/browser/src/pages/markdown.ts), [url.ts L42-65](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/browser/src/url.ts#L42-L65)). There is no live reload and no scroll sync.

### Test results inside a Rex pane

A throwaway Rex session ran Neovim on a sample document, with Terminal Browser split to its right showing a Bun static server that sent SSE events.

| Feature                                         | Result                                                      |
| ----------------------------------------------- | ----------------------------------------------------------- |
| JavaScript and `<script type="module">` imports | Worked                                                      |
| SSE (`EventSource`) live reload                 | Worked; an edit re-rendered within about a second           |
| Inline SVG from Pele                            | Worked, two diagrams                                        |
| CSS variables, `light-dark()`, `color-mix()`    | Worked                                                      |
| PNG image                                       | Worked                                                      |
| `prefers-color-scheme`                          | Reported `dark` while macOS was in light mode (see below)   |
| Mouse, keyboard, scrolling                      | Not tested by hand; the session was driven over CLI and CDP |

**Theme follows the terminal background, not macOS.** Terminal Browser emulates `prefers-color-scheme` from the luminance of the terminal's background color ([types.ts `colorSchemeFor`](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/pixel/packages/pixel/src/web/types.ts#L7-L11), [host.ts L451-460](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/pixel/packages/pixel/src/web/host.ts#L451-L460)). That is right whenever the Rex theme tracks macOS, and wrong otherwise. The page should take its scheme from Neovim (the existing `is_macos_dark()` in `dot_config/nvim/init.lua`) and set `color-scheme` on `:root` explicitly.

**The pane viewport was small** (316×178 CSS pixels) because the test session was not shown in the Rex app and kept a default size. A real pane at half of a laptop window should be several times larger; this was not measured.

## Rex exposes everything a plugin needs through its CLI

- **Detection:** Rex sets `REX_BLOCK` (the pane's full block ID), `TERM_PROGRAM=rex`, and `REX_BIN_DIR` in every terminal it starts. Neovim in the test session had all three. **`rex` is not on `PATH` on this Mac**; the binary is `$REX_BIN_DIR/rex`, inside `~/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/`. Terminal Browser resolves it the same way ([rex.ts L38-41](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/pixel/packages/pixel/src/terminal/terminals/rex.ts#L38-L41)).
- **Targeting:** commands act on the session that holds `$REX_BLOCK` unless `-s` names another one, so `-b "$REX_BLOCK"` anchors a split to Neovim's own pane even when the user is viewing another tab (from `rex __internal skill`, the guide bundled with the CLI).
- **Open:** `rex split -b "$REX_BLOCK" --split=right --ratio 45 --label md-preview --focus=false --env DO_NOT_TRACK=1 --env TERMINAL_BROWSER_NO_CHROME=1 --json -- terminal-browser open <url>` returns `.block_ids[0]` for the new pane. `--focus=false` keeps the cursor in Neovim.
- **Reuse and close:** `rex block inspect <id> --json` shows whether the pane still exists; `rex block call -b <id> process` shows whether the browser is still running. `rex block close <id>` closes the pane and ends the browser. Pass `--shell=none` so closing the program closes the pane.
- **Graphics:** Rex renders with libghostty (`swift-ghostty_GhosttyRender.bundle` in Rex.app) and supports the kitty graphics protocol; Terminal Browser lists Rex as supported and drew in the test pane.
- **No web pane:** the server offers only the block types `fs`, `onboarding`, `terminal.shell`, `tunnel.dial` and `tunnel.listen` (`rex block types`). A floating layer (`session.new_layer` with `bounds`) is available if an overlay is preferred to a split.
- **Pitfalls found during testing:** `rex send` delivers text as a bracketed paste, so `:` commands sent to Neovim were inserted into the buffer instead of running; drive Neovim over its RPC socket. Client actions such as `session.select` and `rex open` need Remote Control, which is off in Rex.app settings.

## Terminal Browser's own Rex split has two gaps

mdkite started a preview in a new Rex pane beside Neovim when given `browser = { "terminal-browser", "open", "--split", "right", "--size", "0.45" }`. Scroll sync worked: jumping to line 100 scrolled the page to 2138 of 2762 pixels. A live edit showed up within about a second.

- **Focus moves to the browser.** Terminal Browser's Rex adapter calls `rex split` without `--focus=false` ([rex.ts L95-110](https://github.com/zenbu-labs/terminal-browser/blob/c0f05ce27c9f55d7864e91234acb31e5e31e9499/pixel/packages/pixel/src/terminal/terminals/rex.ts#L95-L110)). After `:MarkdownPreview`, Rex reported the preview pane as focused.
- **`--size` is ignored.** The adapter resizes only when `REX_SESSION` is set, and Rex did not set it in the Neovim pane. The split came out 50/50.
- **The plugin cannot close or find the pane.** mdkite only spawns the command; `terminal-browser ls` reported `no pane` for the browser.

Calling `rex split` from the plugin fixes all three and also lets the plugin pass `--ratio`, `--label` and environment variables.

## Pele with markdown-it renders acceptably

Pele `1.13.0` (MIT, no runtime dependencies) renders Mermaid source to an SVG string synchronously with `pele.render(source, { idPrefix })`, or mounts into an element with `pele.mount(el, text)`, which redraws on resize and font load ([api.md](https://github.com/obsidianmd/pele/blob/3a2f075ee0c3d914f0fad3545fc0f193693975ac/website/src/content/docs/api.md#L93-L211)). It claims every diagram type built into Mermaid 12.1.0, except ZenUML and arbitrary HTML labels ([compatibility.md](https://github.com/obsidianmd/pele/blob/3a2f075ee0c3d914f0fad3545fc0f193693975ac/website/src/content/docs/compatibility.md#L8-L74)). The browser build `dist/pele.global.js` is 734 KB (274 KB gzip) and defines `window.pele`; markdown-it 15 ships `dist/browser/markdown-it.esm.min.mjs` (125 KB). Both loaded from local files with no build step.

**Theme with the full variable set.** Setting only `--pele-bg` and `--pele-fg` left light node fills under white text in dark mode, which was unreadable. Setting all of `--pele-bg`, `-fg`, `-muted`, `-line`, `-surface`, `-surface-alt`, `-border` and `-accent` from `Canvas` and `CanvasText`, as `@mirrordown/mdit-mermaid-pele`'s stylesheet does, made both diagrams legible in both schemes ([theming.md](https://github.com/obsidianmd/pele/blob/3a2f075ee0c3d914f0fad3545fc0f193693975ac/website/src/content/docs/theming.md#L10-L80)). Colors change without a re-render.

- **The table rendered correctly.** Task lists need `markdown-it-task-lists`; plain markdown-it shows `[ ]` as text.
- **`@mirrordown/mdit-mermaid-pele` 0.1.2** renders each fence during `md.render()` and emits finished SVG ([src/index.ts](https://github.com/mirrordown/mirrordown/blob/96b8c69f6603f99e97c7a0dab124a06e09074ad1/packages/mdit-mermaid-pele/src/index.ts#L46-L80)). One bad diagram fails the whole render unless `errorFallback` is passed, and its peer range is `markdown-it ^14`. A ten-line fence override that calls `pele.render` in a `try` does the same job without the dependency, and it was what the test used.
- **Pele is young:** 23 releases in four weeks, with open issues for sequence `alt`/`loop` and autonumber (#166, #147), `sankey-beta` (#157), and CJK wrapping (#145). Pin an exact version.

## Prior art to reuse

| Project                                       | What to take                                                                                                                                                                                                                                                                                                                                                       | What to avoid                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| mdkite.nvim (installed)                       | `data-source-line` from `token.map` and `scrollToSourceLine` interpolation (`assets/index.html` L1111-1397); debounced refresh on `TextChanged`/`InsertLeave`; `hooks.on_start(url)`                                                                                                                                                                               | 1,100-line Lua core, CDN assets, mermaid.js or `mmdr`, browser launch it cannot track |
| kitehost.nvim (installed as live-server.nvim) | `require("kitehost.server").start{ root, port = 0, live = { enabled = true } }` returns `inst.port`; `send_event(inst, name, payload)` pushes SSE on `/__live/events`; loopback bind, `Host` check, optional token ([server.lua](https://github.com/selimacerbas/kitehost.nvim/blob/4cb5c94a84cc653e0b32e0c9aed95465a36fc94d/lua/kitehost/server.lua#L1019-L1100)) | The `live_server` module name, deprecated and removed in 3.0                          |
| peek.nvim                                     | Pixel interpolation between `data-line-begin` blocks ([script.ts L206-262](https://github.com/toppair/peek.nvim/blob/5820d937d5414baea5f586dc2a3d912a74636e5b/client/src/script.ts#L206-L262))                                                                                                                                                                     | Deno and WebSocket server                                                             |
| live-preview.nvim                             | Sending the buffer on change and the cursor on `CursorMoved`, rendering in the browser                                                                                                                                                                                                                                                                             | Its `markdown-it@14/dist/markdown-it.min.js` path, which 404s on 15.x                 |
| nmannaii/terminal-browser.nvim                | Draws Terminal Browser inside a Neovim window (kitty or Ghostty, Neovim 0.12+)                                                                                                                                                                                                                                                                                     | Embedding inside Neovim; a separate Rex pane is simpler                               |

md-peek.nvim (`AmaneKai/md-peek.nvim`) has been deleted or made private; its cached page described a pure-Lua `vim.uv` server pushing renders over SSE, which matches the design here.

## Fallbacks if Terminal Browser falls short

1. **Terminal Browser's markdown mode** for a static look at a file: no setup, but no live reload.
2. **A compact browser window kept on the current AeroSpace workspace.** An `on-window-detected` rule could float a dedicated browser profile or app window instead of letting `open` switch workspaces. Not tested; it depends on telling that window apart from normal browser windows.
3. **A Rex floating layer** (`session.new_layer`) holding the same Terminal Browser command, for an overlay instead of a split.

Rex has no web pane, and `rex open` opens the default browser, so neither avoids the workspace switch.

## Risks

- **Size and weight:** each preview starts an Electron/Chromium process (about 300 MB on disk). The Mac had 5.3 GiB free during testing, below the 10 GiB target; safe cleanup recovered under 0.1 GiB.
- **Theme mismatch** when the Rex theme does not follow macOS, solved by passing the scheme from Neovim.
- **Telemetry** is on until disabled.
- **Preview software:** Rex `1.0.x-preview` and Terminal Browser at `0.19` both change quickly; the Rex adapter in Terminal Browser and the `REX_SESSION` behavior may change.
- **Install path:** the shell hook in this repo blocks hand-run `brew`, so the cask must go through `dot_Brewfile.tmpl`, and the cask lags the install script.
- **Untrusted markdown:** raw HTML runs in the preview page. Keep the server on loopback with a token.
- **Not verified:** hand-driven mouse and keyboard use, trackpad scrolling, performance at a full-size pane, and behavior on `box` over `--ssh`.

## Spec

### Scope

A Neovim plugin, `rex-preview`, that previews the current markdown buffer in a Rex pane beside the editor without moving focus or switching AeroSpace workspaces. macOS with Rex only; outside Rex it falls back to `vim.ui.open(url)`. Out of scope for the first version: math, syntax highlighting, two-way sync, `box`.

### Architecture

```text
Neovim buffer --(TextChanged, debounced)--> kitehost send_event("doc", {text, line, scheme})
kitehost (127.0.0.1, port 0, token) --SSE /__live/events--> index.html
index.html: markdown-it 15 + task lists + Pele 1.13 from esm.sh, renders in place, scrolls to line
rex split --focus=false -- terminal-browser open http://127.0.0.1:<port>/?t=<token>
```

- Send buffer text over SSE instead of writing a file, so unsaved edits show and no workspace directory is needed. If kitehost limits event size, write `content.md` and send `reload` as mdkite does.
- Import markdown-it and Pele from esm.sh at exact versions in the page itself, so there is no build step, package manager or vendored file.
- Mark every block token with a map with `data-source-line`, including Pele SVGs, and reuse mdkite's interpolation for scroll sync.
- Set `:root { color-scheme: light | dark }` from the `scheme` field; define the full `--pele-*` set from `Canvas` and `CanvasText`.

### Plugin API

```lua
require("rex-preview").setup({
  split = "right",        -- right | left | below | above
  ratio = 45,             -- percent of the split
  focus = false,
  scroll_sync = true,
  debounce_ms = 150,
  dark = function() return is_macos_dark() end,
  browser = { "terminal-browser", "open" },
  env = { DO_NOT_TRACK = "1", TERMINAL_BROWSER_NO_CHROME = "1" },
})
```

Commands: `:RexPreview` (toggle), `:RexPreview open`, `:RexPreview close`. The plugin stores the server instance and pane ID per Neovim instance, reuses a live pane on reopen, and closes the pane and stops the server on `close`, on `VimLeavePre`, and when the last previewed buffer is wiped. It updates the scheme on the existing `FocusGained` and appearance-file hooks.

### Phases

1. **Pane control:** spawn, reuse and close the Rex pane with `--focus=false` and `--ratio`; serve a static page through kitehost. Check by toggling twice and confirming a single pane and unchanged focus.
2. **Rendering:** markdown-it, task lists and Pele from esm.sh with error fallback per diagram, SSE updates from the buffer, theme from Neovim.
3. **Scroll sync:** cursor line events and interpolated scrolling.
4. **Dotfiles wiring:** install Terminal Browser through the chosen method, replace mdkite in `dot_config/nvim/init.lua`, update `docs/dotfiles-workflows.html`, run `mise run dotfiles:check`.

## Decisions

1. **Built the plugin** and removed mdkite. A public release was rejected: the audience is small, and the upstream maintainers already declined Pele ([mdkite#41](https://github.com/selimacerbas/mdkite.nvim/pull/41)). The focus problem is reported upstream as [terminal-browser#451](https://github.com/zenbu-labs/terminal-browser/issues/451).
2. **Lives in this repo** at `dot_config/nvim/lua/rex_preview/`, self-contained, configured from `dot_config/nvim/init.lua`. Commands: `:RexPreview [open|close|toggle]`, mapped to `<Leader>mp` (toggle) and `<Leader>ms` (close).
3. **Installed with the curl script** from `run_after_05_install-cli-tools.sh.tmpl` (macOS only, setup skipped), because the cask lags.
4. **Libraries from esm.sh, pinned in the import lines:** `markdown-it@15.0.3`, `pele@1.13.0`, and `github-markdown-css@5.9.0` for styling (its light and dark files, switched by Neovim's scheme), with no build step, package manager or vendored files. An update is a version change in `assets/index.html`. The preview needs network access whenever the browser has no cached copy. Task lists come from a small core rule in the page rather than another dependency.
5. **Local fence override** calls `pele.render` and shows a parse error per diagram instead of failing the page.
6. **Right split at Rex's even ratio**, focus kept in Neovim. Rex.app's Autobalance splits setting overrides any other ratio and shows a notice, so `ratio` is optional and unset.
7. **Telemetry off per launch** through `DO_NOT_TRACK=1` in the pane environment.

The plugin sends buffer text over kitehost's SSE stream, so unsaved edits show, and writes `state.json` (token-protected) for page loads and reconnects. live-server.nvim is now loaded under its new name, `selimacerbas/kitehost.nvim`.
