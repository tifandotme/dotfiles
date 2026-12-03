#!/usr/bin/env bun
// Which shell commands the Amp shell-command plugin refuses. A wrong match blocks agents mid-task.
import assert from "node:assert/strict";

import { manualBrew, manualNpm } from "../dot_config/private_amp/plugins/shell-command.ts";

const cases: Array<[RegExp, string, boolean]> = [
  [manualBrew, "brew install git-lfs", true],
  [manualBrew, "HOMEBREW_NO_AUTO_UPDATE=1 brew install x", true],
  [manualBrew, "cd ~ && A=1 B=2 brew upgrade", true],
  [manualBrew, 'bash -c "brew tap a/b"', true],
  [manualBrew, "echo $(brew uninstall x)", true],
  [manualBrew, "brew bundle install --file ~/.Brewfile", false],
  [manualBrew, "brew list git-lfs", false],
  [manualBrew, "homebrew install", false],
  [manualNpm, "npm install", true],
  [manualNpm, "npm i -g foo", true],
  [manualNpm, "cd a && npm ci", true],
  [manualNpm, "CI=1 npm add x", true],
  [manualNpm, "npx tsx a.ts", true],
  [manualNpm, 'bash -c "npx foo"', true],
  [manualNpm, "bunx foo", false],
  [manualNpm, "vpx foo", false],
  [manualNpm, "pnpm install", false],
  [manualNpm, "npm view vite-plus version", false],
  [manualNpm, "npm run build", false],
  [manualNpm, "bunx npm-check-updates", false],
];

for (const [pattern, command, blocked] of cases) {
  assert.equal(pattern.test(command), blocked, `${blocked ? "should block" : "should allow"}: ${command}`);
}
console.log(`${cases.length} shell-command cases ok`);
