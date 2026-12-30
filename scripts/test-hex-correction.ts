import { expect, mock, test } from "bun:test"

let reply = ""
let failed = false
const notifications: string[] = []
mock.module("@hex/commands", () => ({ defineHexConfig: (config: unknown) => config }))
mock.module("node:child_process", () => ({
  execFile: (file: string, args: string[], ...rest: unknown[]) => {
    const done = rest.at(-1) as (error: Error | null, result?: { stdout: string }) => void
    const vocabulary = { entries: [{ term: "Renovate", sounds_like: ["rena faith"] }] }
    if (file.endsWith("/osascript")) notifications.push(args.at(-1) ?? "")
    if (failed && file.endsWith("/claude")) {
      return done(Object.assign(new Error("Command failed"), { stdout: reply }))
    }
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

test("notifies once per usage limit", async () => {
  const { transform } = config.transformations["claude-correct"]
  const limit = "You've hit your 5-hour limit · resets 11pm (Asia/Jakarta)"

  failed = true
  reply = "Not logged in · Please run /login\n"
  await expect(transform("Hello there")).rejects.toThrow()
  expect(notifications).toEqual([])

  reply = `${limit}\n`
  await expect(transform("Hello there")).rejects.toThrow()
  await expect(transform("Hello there")).rejects.toThrow()
  expect(notifications).toEqual([limit])

  failed = false
  reply = "Hello there."
  expect(await transform("Hello there")).toBe("Hello there.")

  failed = true
  reply = `${limit}\n`
  await expect(transform("Hello there")).rejects.toThrow()
  expect(notifications).toEqual([limit, limit])
})
