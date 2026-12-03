import type { PluginAPI } from "@ampcode/plugin";

export const description =
  "Command 'Prompt: Deepen' rewrites a draft into a deeper prompt and puts it in the composer for review.";

const MODEL = "anthropic/claude-opus-5-5";

const SYSTEM = `You rewrite task prompts for a coding agent. You never do the task itself.

Take the user's draft and make it deeper, not bigger. First work out:
1. What a top professional in this field would do here that the draft does not ask for.
2. The rawest material they would start from, instead of material that was already digested for the user.
3. The specific methods and tools they would use.
4. What, other than the agent or the user, would show the result is right.

Then rewrite the draft so it asks for exactly that. Keep the user's goal, scope, and constraints. Do not add unrelated work. Keep it about as short as the content allows.

Output format, exactly:
<analysis>
the four answers, one short paragraph each
</analysis>
<prompt>
the rewritten prompt only
</prompt>`;

export default function (amp: PluginAPI) {
  amp.registerCommand(
    "deepen-prompt",
    {
      title: "Deepen",
      category: "Prompt",
      description:
        "Rewrite a draft prompt to be deeper, then put it in the composer for review",
    },
    async (ctx) => {
      // The plugin API cannot read composer text, so ask for the draft.
      const draft = await ctx.ui.input({
        title: "Deepen prompt",
        helpText: "Paste the draft prompt to rewrite.",
        submitButtonText: "Rewrite",
      });
      if (!draft?.trim()) return;

      await ctx.ui.notify("Rewriting prompt…");
      let out: string;
      try {
        out = await ctx.ai.generate({
          model: MODEL,
          reasoningEffort: "medium",
          system: SYSTEM,
          prompt: `<draft>\n${draft}\n</draft>`,
          maxTokens: 4000,
        });
      } catch (error) {
        await ctx.ui.notify(`Deepen prompt failed: ${error}`);
        return;
      }

      const prompt = /<prompt>\s*([\s\S]*?)\s*<\/prompt>/.exec(out)?.[1];
      if (!prompt) {
        await ctx.ui.notify("Deepen prompt: model returned no <prompt> block.");
        return;
      }
      await ctx.ui.insertPromptText(prompt);
    },
  );
}
