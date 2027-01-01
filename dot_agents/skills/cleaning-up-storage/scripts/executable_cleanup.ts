#!/usr/bin/env bun
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statfsSync,
  symlinkSync,
} from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";

const home = realpathSync(homedir());
const cwd = realpathSync(process.cwd());
const projects = resolve(Bun.env.XDG_PROJECTS_DIR || join(home, "projects"));
const args = Bun.argv.slice(2);
const apply = args.includes("--apply");
let selected: string | undefined;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--worktree" && args[i + 1] && !args[i + 1]!.startsWith("-")) {
    selected = realpathSync(args[++i]!);
  } else if (!["--apply", "--audit", "--browsers", "--check", "--help"].includes(arg!)) {
    throw new Error(`Unknown or incomplete argument: ${arg}. Use --help.`);
  }
}
if (args.length === 0 || args.includes("--help")) {
  console.log(`Storage cleanup on the execution host only.
  updater:clean --audit            Audit; remove nothing
  updater:clean --check            Free-space check only (exit 3 when low)
  updater:clean --apply            Clean eligible worktrees and safe caches
  updater:clean --browsers --apply Only old agent-browser Chrome downloads
  updater:clean --apply --worktree PATH
                                  Restrict worktrees, not cache cleanup
XDG_PROJECTS_DIR narrows repository discovery. Current repository is included.
Exit: 0 success/audit, 1 failed operation, 2 busy, 3 insufficient headroom.
No Docker mutation, package removal, Trash emptying, or process stopping.`);
  process.exit(0);
}

function run(command: string, argv: string[], directory = cwd, timeout = 20000) {
  // A child can exit 0 as Bun reaches a limit. Never trust that partial scan.
  const maxBuffer = 32 * 1024 * 1024;
  const started = performance.now();
  try {
    const result = Bun.spawnSync([command, ...argv], {
      cwd: directory,
      stdio: ["ignore", "pipe", "pipe"],
      timeout,
      maxBuffer,
      env: {
        ...Bun.env,
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "never",
        GH_PROMPT_DISABLED: "1",
      },
    });
    if (result.stdout.length > maxBuffer || result.stderr.length > maxBuffer)
      return { ok: false, out: "", error: `${command}: output limit exceeded` };
    if (performance.now() - started >= timeout)
      return { ok: false, out: "", error: `${command}: timed out` };
    return {
      ok: result.success,
      out: result.success ? result.stdout.toString().trim() : "",
      error: result.stderr.toString().trim() || result.signalCode || "",
    };
  } catch (error) {
    return { ok: false, out: "", error: error instanceof Error ? error.message : String(error) };
  }
}
function git(directory: string, ...argv: string[]) {
  return run("git", ["-C", directory, ...argv]);
}
function within(path: string, root: string) {
  return path === root || path.startsWith(root + "/");
}
function overlap(a: string, b: string) {
  return within(a, b) || within(b, a);
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function canonical(path: string) {
  // macOS lsof can name SIP-protected files that realpath cannot inspect.
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
function space() {
  const fs = statfsSync(cwd);
  const free = fs.bavail * fs.bsize;
  const target = 10 * 1024 ** 3;
  const inodesLow = fs.files > 0 && fs.ffree / fs.files < 0.01;
  return {
    free,
    target,
    percent: (free / (fs.blocks * fs.bsize)) * 100,
    low: free < target || inodesLow,
    inodesLow,
  };
}
function gib(bytes: number) {
  return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
}
function reportSpace(label: string) {
  const s = space();
  console.log(
    `${label}: ${hostname()} (${process.platform}), ${cwd}: ${gib(s.free)} free (${s.free} bytes, ${s.percent.toFixed(1)}%); target ${gib(s.target)}${s.inodesLow ? "; low free inodes" : ""}`,
  );
}
// Disks that matter: the one cleanup measures (cwd), plus home and projects when they differ.
function disks() {
  const found: { dev: number; path: string; names: string[]; free: number; total: number }[] = [];
  for (const [name, path] of [
    ["cwd", cwd],
    ["home", home],
    ["projects", projects],
  ] as const) {
    if (!existsSync(path)) continue;
    const dev = lstatSync(path).dev;
    const known = found.find((disk) => disk.dev === dev);
    if (known) {
      known.names.push(name);
      continue;
    }
    const fs = statfsSync(path);
    found.push({
      dev,
      path,
      names: [name],
      free: fs.bavail * fs.bsize,
      total: fs.blocks * fs.bsize,
    });
  }
  return found;
}
function sameDisk(path: string) {
  return (
    statfsSync(path).type === statfsSync(cwd).type && lstatSync(path).dev === lstatSync(cwd).dev
  );
}
function heading(title: string) {
  console.log(`\n=== ${title} ${"=".repeat(Math.max(3, 70 - title.length))}`);
}
// One aligned row: status, size, path, then the reason or action.
function row(status: string, bytes: number | undefined, path: string, note: string) {
  const sized = bytes === undefined ? "" : bytes < 0 ? "size unknown" : gib(bytes);
  console.log(`  ${status.padEnd(10)} ${sized.padStart(11)}  ${path}\n${" ".repeat(25)}${note}`);
}
function diskSummary(label: string) {
  heading(`DISKS (${label})`);
  console.log(
    `${hostname()} (${process.platform}). Target: ${gib(space().target)} free on the measured disk.`,
  );
  for (const disk of disks()) {
    const measured = disk.dev === lstatSync(cwd).dev;
    console.log(
      `  ${gib(disk.free).padStart(11)} free of ${gib(disk.total)}  ${disk.path}  [${disk.names.join(", ")}]${measured ? "  <- measured by this run" : ""}`,
    );
  }
}
const startFree = space().free;
if (args.includes("--check")) {
  if (args.length !== 1) throw new Error("Use --check alone.");
  reportSpace("Before");
  process.exit(space().low ? 3 : 0);
}
diskSummary("Before");
console.log(
  "Only items on the measured disk are removed. Items on another disk are listed as 'other disk'; run from that disk to include them.",
);
const otherDisk = new Map<number, number>();
function noteOtherDisk(path: string, bytes: number) {
  const dev = lstatSync(path).dev;
  otherDisk.set(dev, (otherDisk.get(dev) ?? 0) + Math.max(bytes, 0));
}

// mkdir is atomic on Linux and macOS. Never steal a lock from another invocation.
const state = join(Bun.env.XDG_STATE_HOME || join(home, ".local/state"), "storage-cleanup");
const lock = join(state, "lock");
if (apply) {
  mkdirSync(state, { recursive: true, mode: 0o700 });
  try {
    mkdirSync(lock);
  } catch (error) {
    if (record(error) && error.code === "EEXIST") {
      console.error(
        `Cleanup is busy. If its owner crashed, confirm no cleanup is running before removing ${lock}.`,
      );
      process.exit(2);
    }
    throw error;
  }
  process.on("exit", () => rmdirSync(lock));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(1));
}
let failed = false;

function activity() {
  const files = run("lsof", ["-n", "-P", "-Fpcn"]);
  const processes = run("ps", ["-u", String(userInfo().uid), "-o", "pid=", "-o", "comm="]);
  const argv = run("ps", ["-u", String(userInfo().uid), "-o", "pid=", "-o", "args="]);
  const commands = argv.out
    .split("\n")
    .filter((line) => Number(line.trim().split(/\s+/)[0]) !== process.pid)
    .map((line) => line.trim().replace(/^\d+\s+/, ""));
  const names = processes.out
    .split("\n")
    .filter((line) => Number(line.trim().split(/\s+/)[0]) !== process.pid)
    .map((line) => basename(line.trim().replace(/^\d+\s+/, "")));
  const paths = files.out
    .split("\n")
    .filter((line) => line.startsWith("n/"))
    .map((line) => line.slice(1).replace(/ \(deleted\)$/, ""))
    .map(canonical);
  return { files, processes, argv, names, commands, paths };
}
function processReason(path: string, scan: ReturnType<typeof activity>) {
  if (
    !scan.files.ok ||
    !scan.processes.ok ||
    !scan.argv.ok ||
    !/^p\d+$/m.test(scan.files.out) ||
    !scan.processes.out
  )
    return "process scan failed or timed out";
  // Preserve the prior audit's handling of lsof warnings for unrelated mounts.
  for (const line of scan.files.error.split("\n").filter(Boolean)) {
    if (line.includes("WARNING: can't stat()")) {
      const mount = line.trim().split(/\s+/).at(-1)!.replace(/\/$/, "") || "/";
      if (!overlap(path, mount)) continue;
    }
    if (line.includes("Output information may be incomplete")) continue;
    return "process scan incomplete";
  }
  if (scan.paths.some((open) => within(open, path)))
    return "open files or process working directory";
  return "";
}
function sessions(scan: ReturnType<typeof activity>) {
  const protectedPaths = [cwd];
  let error = "";
  if (scan.names.some((name) => name.startsWith("tmux"))) {
    const panes = run("tmux", ["list-panes", "-a", "-F", "#{pane_current_path}"]);
    if (!panes.ok || !panes.out || panes.out.split("\n").some((path) => !isAbsolute(path)))
      error = "tmux session inventory unavailable";
    else protectedPaths.push(...panes.out.split("\n"));
  }
  if (scan.names.includes("amp")) {
    const runners = run("amp", ["runner", "list", "--json"]);
    try {
      const data: unknown = JSON.parse(runners.out);
      if (!runners.ok || !record(data) || !Array.isArray(data.runners)) throw new Error();
      for (const runner of data.runners) {
        if (!record(runner) || typeof runner.workingDirectory !== "string") throw new Error();
        // Served directories only fill the new-thread picker and outlive archived threads.
        protectedPaths.push(runner.workingDirectory);
      }
      // A runner from another account may not appear in this CLI's response.
      // Keep the working directory of every thread either account's runners serve.
      const root = join(Bun.env.XDG_DATA_HOME || join(home, ".local/share"), "amp");
      const roots = [join(root, "runner")];
      const accounts = join(root, "accounts");
      if (existsSync(accounts))
        for (const entry of readdirSync(accounts)) roots.push(join(accounts, entry, "runner"));
      for (const dir of roots.filter(existsSync))
        for (const file of readdirSync(dir).filter((file) => file.endsWith(".json"))) {
          const state: unknown = JSON.parse(readFileSync(join(dir, file), "utf8"));
          if (
            !record(state) ||
            typeof state.workingDirectory !== "string" ||
            !record(state.servedThreadWorkingDirectories)
          )
            throw new Error();
          for (const path of [
            state.workingDirectory,
            ...Object.values(state.servedThreadWorkingDirectories),
          ]) {
            if (typeof path !== "string" || !isAbsolute(path)) throw new Error();
            protectedPaths.push(path);
          }
        }
    } catch {
      error = "Amp runner/session inventory unavailable";
    }
  }
  // An unarchived thread keeps its checkout even while its runner sleeps it.
  // Each Amp account lists its own threads; the work account is selected by mise.
  const lists = [["amp"]];
  if (existsSync(join(projects, "work")))
    lists.push(["mise", "exec", "-C", join(projects, "work"), "--", "amp"]);
  for (const [command, ...prefix] of lists) {
    const threads = run(command!, [...prefix, "threads", "list", "--json", "--limit", "500"]);
    try {
      const data: unknown = JSON.parse(threads.out);
      // The CLI caps --limit at 500; a full page may hide threads, so fail closed.
      if (!threads.ok || !Array.isArray(data) || data.length >= 500) throw new Error();
      for (const thread of data) {
        if (!record(thread)) throw new Error();
        if (typeof thread.tree === "string" && thread.tree.startsWith("file://"))
          protectedPaths.push(decodeURIComponent(thread.tree.slice(7)));
      }
    } catch {
      error = `Amp thread inventory unavailable: ${threads.error.split("\n")[0] || "unexpected output"}`;
    }
  }
  return {
    protectedPaths: protectedPaths.map(canonical),
    error,
  };
}
function activityReason(path: string, scan: ReturnType<typeof activity>, session = sessions(scan)) {
  if (session.error) return session.error;
  if (session.protectedPaths.some((active) => within(active, path)))
    return "runner-registered directory or terminal session (including idle)";
  return processReason(path, scan);
}

interface Worktree {
  path: string;
  head: string;
  branch: string;
  locked: boolean;
  primary: string;
}
function worktrees(repo: string): Worktree[] {
  const result = git(repo, "worktree", "list", "--porcelain", "-z");
  if (!result.ok) throw new Error(`Cannot list worktrees: ${repo}`);
  const trees = result.out
    .split("\0\0")
    .filter(Boolean)
    .map((block) => {
      const fields = block.split("\0");
      return {
        path: fields.find((line) => line.startsWith("worktree "))?.slice(9) || "",
        head: fields.find((line) => line.startsWith("HEAD "))?.slice(5) || "",
        branch: fields.find((line) => line.startsWith("branch "))?.slice(7) || "",
        locked: fields.some((line) => line === "locked" || line.startsWith("locked ")),
        primary: "",
      };
    });
  for (const tree of trees) tree.primary = trees[0]!.path;
  return trees;
}
const browsers = join(home, ".agent-browser/browsers");
const oldChromes = (existsSync(browsers) ? readdirSync(browsers) : [])
  // A killed download leaves a folder without Chrome; it must not count as the highest version.
  .filter(
    (name) =>
      name.startsWith("chrome-") &&
      ["chrome", "Google Chrome for Testing.app"].some((bin) => existsSync(join(browsers, name, bin))),
  )
  // Numeric: 159.0.8154.112 is newer than .59, although agent-browser itself sorts them as text.
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
  .slice(0, -1)
  .map((name) => join(browsers, name));
function auditChromes(scan: ReturnType<typeof activity>) {
  heading("OLD AGENT-BROWSER CHROME (highest version is kept)");
  for (const path of oldChromes) {
    const reason = processReason(path, scan);
    row(reason ? "keep" : "eligible", size(path), path, reason || "superseded");
  }
}
function removeChromes() {
  for (const path of oldChromes) {
    const reason = processReason(path, activity());
    if (reason) {
      row("keep", undefined, path, reason);
      continue;
    }
    rmSync(path, { recursive: true, force: true });
    row("removed", undefined, path, "superseded Chrome");
    reportSpace("After Chrome");
  }
}
if (args.includes("--browsers")) {
  auditChromes(activity());
  if (apply) removeChromes();
  process.exit(0);
}

const repos = new Map<string, string>();
function addRepo(path: string) {
  const common = git(path, "rev-parse", "--path-format=absolute", "--git-common-dir");
  if (common.ok) repos.set(common.out, path);
}
addRepo(cwd);
if (selected) addRepo(selected);
let visited = 0;
function discover(path: string) {
  if (++visited > 10000)
    throw new Error("Repository discovery exceeded 10000 directories. Narrow XDG_PROJECTS_DIR.");
  if (existsSync(join(path, ".git"))) {
    addRepo(path);
    return;
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (
      entry.isDirectory() &&
      !entry.name.startsWith(".") &&
      !["node_modules", "vendor", "target", "dist", "build"].includes(entry.name)
    )
      discover(join(path, entry.name));
  }
}
if (existsSync(projects)) discover(projects);

function refresh(repo: string) {
  if (!git(repo, "fetch", "--quiet", "origin").ok) return "";
  const remote = git(repo, "ls-remote", "origin", "HEAD");
  const head = remote.out.match(/^([0-9a-f]{40,64})\s+HEAD$/)?.[1];
  return remote.ok && head && git(repo, "cat-file", "-e", `${head}^{commit}`).ok ? head : "";
}
// Each refresh is two SSH round trips, so fetch every repository at once.
async function refreshAll(list: string[]) {
  const env = { ...Bun.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  const out = async (repo: string, ...argv: string[]) => {
    const child = Bun.spawn(["git", "-C", repo, ...argv], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      timeout: 20000,
      env,
    });
    const text = await new Response(child.stdout).text();
    return { ok: (await child.exited) === 0, out: text.trim() };
  };
  const bases = new Map<string, string>();
  await Promise.all(
    list.map(async (repo) => {
      const [fetched, remote] = await Promise.all([
        out(repo, "fetch", "--quiet", "origin"),
        out(repo, "ls-remote", "origin", "HEAD"),
      ]);
      const head = remote.out.match(/^([0-9a-f]{40,64})\s+HEAD$/)?.[1];
      const known =
        fetched.ok && remote.ok && head && git(repo, "cat-file", "-e", `${head}^{commit}`).ok;
      bases.set(repo, known ? head : "");
    }),
  );
  return bases;
}
function eligibility(
  tree: Worktree,
  base: string,
  scan: ReturnType<typeof activity>,
  session = sessions(scan),
) {
  if (!existsSync(tree.path)) return "missing checkout; registration only";
  const path = realpathSync(tree.path);
  if (tree.path === tree.primary) return "primary checkout";
  if (within(cwd, path)) return "current checkout or its parent";
  if (tree.locked) return "locked worktree";
  if (!base) return "remote refresh/default branch failed";
  const process = activityReason(path, scan, session);
  if (process) return process;
  const status = git(
    path,
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--ignore-submodules=none",
  );
  if (!status.ok || status.out) return "dirty/untracked files or status failed";
  const flags = git(path, "ls-files", "-v", "-z");
  if (!flags.ok || flags.out.split("\0").some((file) => /^[a-zS]/.test(file)))
    return "index hides tracked changes; review manually";
  const url = git(path, "remote", "get-url", "origin");
  let mergedPR = false;
  // A detached HEAD has no PR; only ancestry on the remote base counts.
  if (tree.branch && /github\.com[:/]/.test(url.out)) {
    const prs = run(
      "gh",
      [
        "pr",
        "list",
        "--head",
        tree.branch.replace(/^refs\/heads\//, ""),
        "--state",
        "all",
        "--limit",
        "100",
        "--json",
        "state,headRefOid",
      ],
      path,
    );
    try {
      const data: unknown = JSON.parse(prs.out);
      if (
        !prs.ok ||
        !Array.isArray(data) ||
        !data.every(
          (pr) => record(pr) && typeof pr.state === "string" && typeof pr.headRefOid === "string",
        )
      )
        return "PR lookup failed";
      if (data.some((pr) => pr.state === "OPEN")) return "open PR";
      mergedPR = data.some((pr) => pr.state === "MERGED" && pr.headRefOid === tree.head);
    } catch {
      return "PR lookup failed";
    }
  }
  if (!git(path, "merge-base", "--is-ancestor", tree.head, base).ok && !mergedPR)
    return "no merge evidence for this exact HEAD";
  if (
    git(path, "rev-parse", "HEAD").out !== tree.head ||
    git(path, "symbolic-ref", "HEAD").out !== tree.branch
  )
    return "HEAD/branch changed during checks";
  return "";
}
function size(path: string) {
  const result = run("du", ["-skx", path], cwd, 30000);
  const kb = Number(result.out.split(/\s+/)[0]);
  return result.ok && Number.isFinite(kb) ? kb * 1024 : -1;
}
const scan = activity();
const session = sessions(scan);
const candidates: (Worktree & { bytes: number })[] = [];
heading("WORKTREES (size includes discardable ignored files)");
const bases = await refreshAll([...repos.values()]);
for (const repo of repos.values()) {
  const base = bases.get(repo) ?? "";
  for (const tree of worktrees(repo)) {
    if (selected && tree.path !== selected) continue;
    const reason = eligibility(tree, base, scan, session);
    const bytes = existsSync(tree.path) ? size(tree.path) : -1;
    const other = !reason && existsSync(tree.path) && !sameDisk(tree.path);
    if (other) noteOtherDisk(tree.path, bytes);
    row(
      reason ? "keep" : other ? "other disk" : "eligible",
      bytes,
      tree.path,
      reason || "merged and inactive",
    );
    // Size only orders candidates; a failed scan must not block cleanup.
    if (!reason) candidates.push({ ...tree, bytes: Math.max(bytes, 0) });
  }
}

// Only commands that read or write the package cache; a bare node or bun process does not.
const JS_INSTALLER =
  /(^|[\s/])(bun|npm|pnpm|yarn|vp)\s+(install|i|add|ci|update|up|upgrade|dlx|x|create|exec)(\s|$)|(^|[\s/])(bunx|npx|pnpx)(\s|$)/;
const cacheSpecs = [
  {
    tool: "bun",
    query: ["pm", "cache"],
    clean: ["pm", "cache", "rm"],
    // Global packages link into the cache; rebuild them so none dangle.
    after: ["install", "--frozen-lockfile"],
    paths: [".bun/install/cache", ".local/share/bun/install/cache"],
    busy: JS_INSTALLER,
  },
  {
    tool: "npm",
    query: ["config", "get", "cache"],
    clean: ["cache", "clean", "--force"],
    paths: [".npm", ".cache/npm"],
    busy: JS_INSTALLER,
  },
  {
    tool: "uv",
    query: ["cache", "dir"],
    clean: ["cache", "prune"],
    paths: [".cache/uv", "Library/Caches/uv"],
    owners: /^(uv|uvx|python[\d.]*)$/,
  },
  {
    tool: "go",
    query: ["env", "GOCACHE"],
    clean: ["clean", "-cache"],
    paths: [".cache/go-build", "Library/Caches/go-build"],
    owners: /^(go|gopls)$/,
  },
];
// agent-browser points its own bin links into the cache, and a reinstall leaves them dangling.
function relinkAgentBrowser(install: string) {
  const launcher = join(install, "global/node_modules/agent-browser/bin/agent-browser.js");
  if (!existsSync(launcher)) return;
  for (const link of [
    join(install, "global/node_modules/.bin/agent-browser"),
    join(install, "../bin/agent-browser"),
  ]) {
    if (existsSync(link) || !lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    rmSync(link, { force: true });
    symlinkSync(launcher, link);
    row("relinked", undefined, link, "agent-browser");
  }
}
function cacheReason(
  path: string,
  spec: (typeof cacheSpecs)[number],
  scan: ReturnType<typeof activity>,
) {
  if (!spec.paths.some((expected) => path === join(home, expected)))
    return "nonstandard cache path; review manually";
  for (let dir = path; dir !== home; dir = dirname(dir)) {
    if (lstatSync(dir).isSymbolicLink()) return "symlinked cache path";
  }
  const running =
    "busy" in spec
      ? scan.commands.some((command) => spec.busy.test(command))
      : scan.names.some((name) => spec.owners.test(name));
  if (running) return "cache owner is running";
  return processReason(path, scan);
}
heading("SAFE CACHES (rebuildable)");
const caches: { spec: (typeof cacheSpecs)[number]; path: string; bytes: number }[] = [];
for (const spec of cacheSpecs) {
  const location = run(spec.tool, spec.query, home);
  if (!location.ok || !isAbsolute(location.out) || !existsSync(location.out)) continue;
  const path = location.out;
  const reason = cacheReason(path, spec, scan);
  const bytes = size(path);
  const other = !reason && !sameDisk(path);
  if (other) noteOtherDisk(path, bytes);
  row(
    reason ? "keep" : other ? "other disk" : "eligible",
    bytes,
    path,
    reason || `${spec.tool} ${spec.clean.join(" ")}`,
  );
  if (!reason) caches.push({ spec, path, bytes: Math.max(bytes, 0) });
}
auditChromes(scan);
heading("DOCKER (report only; unique size, not Docker's reclaimable column)");
const docker = run("docker", ["system", "df", "-v", "--format", "{{json .}}"], cwd, 60000);
try {
  if (!docker.ok) throw new Error("unavailable");
  const df = JSON.parse(docker.out);
  const units: Record<string, number> = { B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
  const bytesOf = (text: string) => {
    const m = /^([\d.]+)\s*([kMGT]?B)$/.exec(text);
    return m ? Number(m[1]) * units[m[2]!]! : 0;
  };
  const images = [...df.Images].sort((a, b) => bytesOf(b.UniqueSize) - bytesOf(a.UniqueSize));
  // Untagged images have no name, so show the first container that uses them.
  const owners = new Map<string, string>();
  const ids = run("docker", ["ps", "-aq"]);
  if (ids.ok && ids.out) {
    const inspect = run("docker", [
      "inspect",
      "-f",
      "{{.Name}} {{.Image}}",
      ...ids.out.split("\n"),
    ]);
    for (const line of inspect.ok ? inspect.out.split("\n") : []) {
      const [container, id] = line.split(" ");
      if (container && id && !owners.has(id)) owners.set(id, container.replace(/^\//, ""));
    }
  }
  let unused = 0;
  for (const image of images) {
    const bytes = bytesOf(image.UniqueSize);
    const inUse = Number(image.Containers) > 0;
    if (!inUse) unused += bytes;
    const name =
      image.Repository === "<none>"
        ? `${image.ID.slice(7, 19)} (${owners.get(image.ID) ?? "no container"})`
        : `${image.Repository}:${image.Tag}`;
    row(
      inUse ? "in use" : "unused",
      bytes,
      name,
      `${image.Containers} container(s), created ${image.CreatedSince}`,
    );
  }
  console.log(`Unused images (no container, running or stopped): ${gib(unused)}`);
  if (unused > 0)
    console.log(
      "  A `docker run --rm` image has no container between runs, so it also shows here; docker-prune.timer removes unused images older than 7 days and the next run re-pulls them.",
    );
  const stopped = df.Containers.filter((c: { State: string }) => c.State !== "running");
  console.log(`Stopped containers: ${stopped.length}`);
  for (const c of stopped) console.log(`  ${c.Names}\t${c.Image}\t${c.Status}`);
  const idle = df.Volumes.filter((v: { Links: string }) => Number(v.Links) === 0);
  console.log(`Unused volumes: ${idle.length}`);
  for (const v of idle) {
    const anonymous = /^[0-9a-f]{64}$/.test(v.Name);
    console.log(`  ${anonymous ? "anonymous" : "named"}\t${v.Size}\t${v.Name}`);
  }
  console.log(`Build cache: ${df.BuildCache.length} entries`);
} catch {
  console.log("Docker unavailable or inventory timed out; no Docker changes.");
}
if (process.platform === "darwin") {
  for (const path of [
    "Library/Developer/Xcode/DerivedData",
    "Library/Developer/Xcode/Archives",
    "Library/Developer/CoreSimulator",
    ".colima",
  ]) {
    if (existsSync(join(home, path)))
      row("review", size(join(home, path)), join(home, path), "review manually");
  }
}

heading(apply ? "ACTIONS" : "RESULT");
if (apply) {
  for (const tree of candidates.sort((a, b) => b.bytes - a.bytes)) {
    if (!sameDisk(tree.path)) {
      row("other disk", undefined, tree.path, "not on the measured disk; skipped");
      continue;
    }
    const fresh = worktrees(tree.primary).find((fresh) => fresh.path === tree.path);
    let reason =
      !fresh || fresh.head !== tree.head || fresh.branch !== tree.branch
        ? "HEAD/branch/registration changed"
        : eligibility(fresh, refresh(tree.primary), activity());
    // Network/PR checks can take time. Recheck ownership after them, before removal.
    if (!reason) reason = activityReason(realpathSync(tree.path), activity());
    if (reason) {
      row("keep", undefined, tree.path, reason);
      continue;
    }
    const removed = git(tree.primary, "worktree", "remove", "--", tree.path);
    if (!removed.ok) {
      failed = true;
      console.error(`Removal refused: ${tree.path}: ${removed.error}`);
      continue;
    }
    row("removed", tree.bytes, tree.path, "worktree and merged branch");
    if (tree.branch && git(tree.primary, "rev-parse", "--verify", tree.branch).out === tree.head) {
      // Compare-and-delete avoids deleting a branch that moved after removal.
      const deleted = git(tree.primary, "update-ref", "-d", tree.branch, tree.head);
      if (!deleted.ok) {
        failed = true;
        console.error(`Branch retained: ${tree.branch}: ${deleted.error}`);
      }
    }
    reportSpace("After worktree");
  }
  for (const cache of caches.sort((a, b) => b.bytes - a.bytes)) {
    if (!existsSync(cache.path)) continue;
    const location = run(cache.spec.tool, cache.spec.query, home);
    const reason =
      !location.ok || location.out !== cache.path
        ? "cache location changed"
        : cacheReason(cache.path, cache.spec, activity());
    if (reason) {
      row("keep", undefined, cache.path, reason);
      continue;
    }
    if (!sameDisk(cache.path)) {
      row("other disk", undefined, cache.path, "not on the measured disk; skipped");
      continue;
    }
    const result = run(cache.spec.tool, cache.spec.clean, home, 120000);
    if (!result.ok) {
      failed = true;
      console.error(`Cache cleanup failed: ${cache.path}: ${result.error}`);
    } else if (cache.spec.after && existsSync(join(dirname(cache.path), "global"))) {
      const rebuilt = run(
        cache.spec.tool,
        cache.spec.after,
        join(dirname(cache.path), "global"),
        600000,
      );
      if (!rebuilt.ok) {
        failed = true;
        console.error(`Global reinstall failed, run it by hand: ${cache.path}: ${rebuilt.error}`);
      } else {
        row("cleaned", cache.bytes, cache.path, "global packages reinstalled");
        relinkAgentBrowser(dirname(cache.path));
      }
    } else row("cleaned", cache.bytes, cache.path, "cache emptied");
    reportSpace("After cache");
  }
  removeChromes();
} else console.log("Audit only. Nothing removed. Use --apply to clean all eligible items.");
diskSummary("After");
const freed = space().free - startFree;
console.log(`Freed ${gib(Math.max(freed, 0))} on the measured disk (${cwd}).`);
for (const [dev, bytes] of otherDisk) {
  const disk = disks().find((disk) => disk.dev === dev);
  if (bytes > 1024 ** 2 && disk)
    console.log(
      `${gib(bytes)} more is eligible on ${disk.path}. Run from there to include it: cd ${disk.path} && mise run updater:clean --apply`,
    );
}
if (space().low)
  console.log(
    "Target not reached (this is why the task exits 3, not a failure). Review the consumers above or increase capacity; do not broaden deletion automatically.",
  );
process.exitCode = failed ? 1 : apply && space().low ? 3 : 0;
