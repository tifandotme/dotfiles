import type { PluginAPI } from "@ampcode/plugin";

export const description =
  "Labels each thread with the machine that runs it (macbook or box).";

const machines = ["macbook", "box"];

export default function (amp: PluginAPI) {
  // Same rule as `agent_machine` in dot_config/mise/tasks/agents/lib.sh.
  const machine = process.platform === "darwin" ? "macbook" : "box";

  // A spawned thread inherits its parent's labels, so replace the other machine's label.
  // Only agent.start: session.start also fires when a client merely opens a thread.
  amp.on("agent.start", (event, ctx) => {
    void (async () => {
      const labels = await ctx.thread.labels();
      // Rewrite all labels only to drop the other machine's, so a label added meanwhile survives.
      if (labels.some((label) => label !== machine && machines.includes(label))) {
        await ctx.thread.setLabels([...labels.filter((label) => !machines.includes(label)), machine]);
      } else {
        await ctx.thread.addLabels([machine]);
      }
    })().catch((error) => {
      amp.logger.log(`machine-label: failed for ${event.thread.id}: ${error}`);
    });
  });
}
