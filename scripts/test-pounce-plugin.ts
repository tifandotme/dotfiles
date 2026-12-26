#!/usr/bin/env bun
// When the Amp pounce plugin shows a bubble, and that agent text cannot escape its shell command.
import assert from "node:assert/strict";

import { bubbleText, pounceCommand } from "../dot_config/private_amp/plugins/pounce.ts";

type Messages = Parameters<typeof bubbleText>[0]["messages"];
const turn = (...inputs: Array<Record<string, unknown>>) =>
  inputs.map((input, index) => ({
    role: "assistant",
    id: String(index),
    content: [{ type: "tool_use", id: String(index), name: "set_thread_status", input }],
  })) as unknown as Messages;

const asks = turn({ status: "Building" }, { status: "Merge it?", waiting_on_input: true });
const finished = turn({ status: "Merge it?", waiting_on_input: true }, { status: "Merged" });

assert.equal(bubbleText({ status: "done", messages: asks }, null), "Merge it?");
assert.equal(bubbleText({ status: "done", messages: finished }, null), null);
assert.equal(bubbleText({ status: "done", messages: [] }, null), null);
assert.equal(bubbleText({ status: "cancelled", messages: asks }, null), null);
assert.equal(bubbleText({ status: "error", messages: asks }, "Fix login"), "Error: Fix login");

const text = `"; touch /tmp/x; $(id) \`id\` 'a' \\ & é ✅\n`;
const url = pounceCommand("say", { id: "T-1", text }).match(/ && open -g "(.*)"$/s)?.[1] ?? "";
assert.match(url, /^pounce:\/\/say\?id=[A-Za-z0-9%]+&text=[A-Za-z0-9%]+$/);
assert.equal(new URL(url).searchParams.get("text"), text);
console.log("pounce plugin ok");
