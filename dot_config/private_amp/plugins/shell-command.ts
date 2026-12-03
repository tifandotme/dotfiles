import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, sep } from "node:path";
import type { PluginAPI } from "@ampcode/plugin";

export const description =
  "Rewrites shell commands with RTK, activates mise for work repositories, and redirects manual brew, npm installs and npx.";

const workRoot = join(homedir(), "projects", "work");

function isWorkDirectory(value: unknown): value is string {
  if (typeof value !== "string" || !isAbsolute(value)) return false;

  try {
    const root = realpathSync(workRoot);
    const directory = realpathSync(value);
    return directory === root || directory.startsWith(`${root}${sep}`);
  } catch {
    return false;
  }
}

// Homebrew packages come from the chezmoi Brewfile; `brew bundle` stays allowed.
export const manualBrew = /(?:^|[;&|(`"']|\$\()\s*(?:\w+=\S*\s+)*brew\s+(?:install|reinstall|upgrade|uninstall|remove|rm|tap)\b/;
const manualBrewMessage =
  "Don't run brew by hand. Add the package to ~/.local/share/chezmoi/dot_Brewfile.tmpl, " +
  "then run `chezmoi apply ~/.Brewfile && brew bundle install --file ~/.Brewfile`.";

// npm installs and npx give way to vp inside a project and to bun outside one.
export const manualNpm = /(?:^|[;&|(`"']|\$\()\s*(?:\w+=\S*\s+)*(?:npm\s+(?:install|i|ci|add)\b|npx\s)/;

// A command without workdir runs in the thread's workspace, not in the plugin's own cwd.
function insideProject(workdir: unknown, workspace: string | null): boolean {
  let directory = typeof workdir === "string" && isAbsolute(workdir) ? workdir : workspace;
  if (!directory) return false;
  for (;;) {
    if (existsSync(join(directory, "package.json"))) return true;
    const parent = dirname(directory);
    if (parent === directory) return false;
    directory = parent;
  }
}

function manualNpmMessage(workdir: unknown, workspace: string | null): string {
  return insideProject(workdir, workspace)
    ? "This is a project: install with `vp install` or `vp add <pkg>`, and run package binaries with `vpx <bin>`."
    : "Outside a project, run package binaries with `bunx <bin>` and install global CLIs with `bun add -g <pkg>`.";
}

function quoteForBash(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export default function (amp: PluginAPI) {
  let hasWarned = false;

  amp.on("tool.call", async (event, ctx) => {
    const shell = amp.helpers.shellCommandFromToolCall(event);
    const command = event.input.command;

    if (shell && manualBrew.test(shell.command)) {
      return { action: "reject-and-continue", message: manualBrewMessage };
    }
    if (shell && manualNpm.test(shell.command)) {
      const root = amp.system.workspaceRoot;
      const workspace = root ? amp.helpers.filePathFromURI(root) : null;
      return {
        action: "reject-and-continue",
        message: manualNpmMessage(event.input.workdir, workspace),
      };
    }

    if (
      !shell ||
      typeof command !== "string" ||
      command !== shell.command
    ) {
      return { action: "allow" };
    }

    const inWorkDirectory = isWorkDirectory(event.input.workdir);
    const alreadyUsesMise =
      inWorkDirectory && /^\s*mise\s+exec(?:\s|$)/.test(command);
    let rewritten = command;
    if (
      process.env.RTK_DISABLED !== "1" &&
      !/^\s*rtk(?:\s|$)/.test(command) &&
      !alreadyUsesMise
    ) {
      try {
        const result = await ctx.$`rtk rewrite ${command}`;
        const candidate = result.stdout.trim();

        if (
          (result.exitCode === 0 || result.exitCode === 3) &&
          candidate &&
          candidate !== command
        ) {
          rewritten = candidate;
        }
      } catch {
        if (!hasWarned) {
          hasWarned = true;
          amp.logger.log("rtk rewrite failed; leaving the command unchanged");
        }
      }
    }

    if (inWorkDirectory && !alreadyUsesMise) {
      rewritten = `mise exec -- bash -c ${quoteForBash(rewritten)}`;
    }

    if (rewritten === command) return { action: "allow" };

    return {
      action: "modify",
      input: { ...event.input, command: rewritten },
    };
  });
}
