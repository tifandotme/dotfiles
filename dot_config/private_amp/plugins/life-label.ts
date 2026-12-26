import type { PluginAPI } from "@ampcode/plugin";

export const description = "Adds the life label to threads that start with a personal-life message.";

export default function (amp: PluginAPI) {
  amp.on("agent.start", (event, ctx) => {
    // Not awaited, so the turn does not wait for the classifier.
    void (async () => {
      // Only the first message decides, so a label you remove stays removed.
      const messages = await ctx.thread.messages({ full: true, from: "start" });
      if (messages.some((message) => message.role === "assistant")) return;

      const { noul } = await ctx.ai.noul({
        state: event.message,
        instructions:
          "This is the first message of a new thread. Is it about the user's personal life, as opposed to tasks for their job or software?",
        criteria: {
          true: "Anything in the user's own life outside their job tasks and software. For example gym, food, skincare, health or career advice, but any other personal topic counts too. The message may be in English or Indonesian.",
          false:
            "Tasks done for their job, or anything about software, code, servers, developer tools or their setup, even when the topic is personal, such as building a gym tracker app. Also a message too vague to tell, such as 'hi' or 'continue'.",
        },
      });
      if (noul >= 0.7) await ctx.thread.addLabels(["life"]);
    })().catch((error) => {
      amp.logger.log(`life-label: failed for ${event.thread.id}: ${error}`);
    });
  });
}
