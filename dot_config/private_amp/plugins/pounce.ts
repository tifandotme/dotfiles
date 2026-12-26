import type { AgentEndEvent, PluginAPI, ThreadID, ThreadMessage } from "@ampcode/plugin";

export const description =
  "Shows a bubble on the MacBook's Pounce cat when a thread needs an answer or fails.";

/** What the cat says when a turn ends, or null when nobody is needed. */
export function bubbleText(
  event: Pick<AgentEndEvent, "status" | "messages">,
  title: string | null,
): string | null {
  if (event.status === "error") return `Error: ${title ?? "untitled thread"}`;
  if (event.status !== "done") return null;

  // The status tool runs on Amp's servers, so it never reaches tool.call.
  const status = event.messages
    .flatMap((message) => (message.role === "assistant" ? message.content : []))
    .findLast((block) => block.type === "tool_use" && block.name === "set_thread_status");
  if (status?.type !== "tool_use" || status.input.waiting_on_input !== true) return null;
  return String(status.input.status);
}

/** The first question dialog still open in a thread's newest messages. */
export function openQuestion(messages: ThreadMessage[]): string | null {
  const open = new Map<string, string>();
  for (const block of messages.flatMap<ThreadMessage["content"][number]>(
    (message) => message.content,
  )) {
    if (block.type === "tool_use" && block.name === "ask_user_choice")
      open.set(block.id, String(block.input.question));
    if (block.type === "tool_result" && block.status !== "running" && block.status !== "pending")
      open.delete(block.toolUseID);
  }
  return open.values().next().value ?? null;
}

/** Agents write the text and a shell reads this, so only letters and digits stay unencoded. */
export function pounceCommand(action: "say" | "clear", values: Record<string, string>): string {
  const query = Object.entries(values).map(([name, value]) => {
    const bytes = [...new TextEncoder().encode(value)];
    const encoded = bytes.map((byte) => {
      const character = String.fromCharCode(byte);
      return /[A-Za-z0-9]/.test(character) ? character : `%${byte.toString(16).padStart(2, "0")}`;
    });
    return `${name}=${encoded.join("")}`;
  });
  // Opening the URL would start Pounce, so check that it runs.
  return `pgrep -x Pounce >/dev/null && open -g "pounce://${action}?${query.join("&")}"`;
}

export default function (amp: PluginAPI) {
  // One at a time, so a quick reply cannot clear a bubble before it shows.
  let queue = Promise.resolve();

  function send(action: "say" | "clear", values: Record<string, string>) {
    const command = pounceCommand(action, values);
    queue = queue
      .then(async () => {
        if (process.platform === "darwin") await amp.$`sh -c ${command}`;
        else
          await amp.$`ssh -n -o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=1 macbook ${command}`;
      })
      .catch((error) => amp.logger.log(`pounce: ${action} failed: ${error}`));
  }

  /** The running turn of each thread, with the dialog its bubble shows. */
  const turns = new Map<ThreadID, { question: string | null }>();

  // A question dialog keeps the turn running and fires no event, so look for one.
  async function watchQuestions(id: ThreadID) {
    const turn: { question: string | null } = { question: null };
    turns.set(id, turn);
    while (true) {
      await Bun.sleep(5000);
      const messages = await amp.threads
        .get(id)
        .messages({ limit: 2 })
        .catch(() => null);
      if (turns.get(id) !== turn) return;
      if (!messages) continue;
      const question = openQuestion(messages);
      if (question === turn.question) continue;
      turn.question = question;
      if (question) send("say", { id, text: question });
      else send("clear", { id });
    }
  }

  // Neither handler awaits delivery, so a sleeping MacBook never delays a thread.
  amp.on("agent.start", (event) => {
    send("clear", { id: event.thread.id });
    void watchQuestions(event.thread.id);
  });

  amp.on("agent.end", async (event, ctx) => {
    const id = event.thread.id;
    const question = turns.get(id)?.question;
    turns.delete(id);
    const title = event.status === "error" ? await ctx.thread.title.get().catch(() => null) : null;
    const text = bubbleText(event, title);
    if (text) send("say", { id, text });
    else if (question) send("clear", { id });
  });
}
