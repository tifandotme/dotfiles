import { expect, mock, test } from "bun:test"

let reply = ""
mock.module("@hex/commands", () => ({ defineHexConfig: (config: unknown) => config }))
mock.module("node:child_process", () => ({
  execFile: (file: string, _args: string[], ...rest: unknown[]) => {
    const done = rest.at(-1) as (error: null, result: { stdout: string }) => void
    const vocabulary = { entries: [{ term: "Renovate", sounds_like: ["rena faith"] }] }
    done(null, { stdout: file.endsWith("/hex") ? JSON.stringify(vocabulary) : reply })
  },
}))
const { default: config } = await import("../dot_config/hex/hex.config.ts")

test.each([
  [
    "keeps a correction",
    "Um tell me what what code are you did you write",
    "Tell me what code you wrote.\n",
    "Tell me what code you wrote.",
  ],
  ["keeps a dictionary term", "zena fate", "Renovate", "Renovate"],
  [
    "drops an answer",
    "So what did you change? Give me like a simple diff",
    "I can't see an earlier version of the text in this conversation, so I can't tell what I changed.",
    "So what did you change? Give me like a simple diff",
  ],
  ["drops a short answer", "Is it done?", "Yes.", "Is it done?"],
  ["keeps the dictation when Claude returns nothing", "Hello there", "\n", "Hello there"],
])("%s", async (_name, dictated, claude, pasted) => {
  reply = claude
  expect(await config.transformations["claude-correct"].transform(dictated)).toBe(pasted)
})
