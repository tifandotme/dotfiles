---
name: running-feedback-sessions
description: Runs a feedback session, where Tifan pins notes on a site's live dev page with Amp's feedback widget and each note becomes a commit. Use when asked to start a "feedback session", a "polish session" or a "small changes batch", to add Amp's feedback widget to a repo, or when a message opens with "Feedback on https://box.javanese-pound.ts.net".
---

# Running feedback sessions

A **feedback session** is one thread, one worktree, one branch, and one PR. Tifan pins notes on the dev page, you fix them, and he watches that page update.

A session runs on `box` and is shared through Tailscale. On another machine, ask him to start the thread on `box`.

## Is the repo set up?

```sh
amp projects status                              # the repo's Amp project
amp projects feedback-widget get <project>       # its script tag and allowed origins
git grep -n 'ampcode.com/w/' origin/HEAD         # the tag in the code
```

The repo is set up when the widget is on, an allowed origin starts with `https://box.javanese-pound.ts.net:`, and the code on the default branch loads that same script tag. That origin's port is the repo's **feedback port**. Each repo has one, so each repo has one live session at a time, and sessions in different repos run side by side.

If any part is missing, follow [`SETUP.md`](SETUP.md) inside the session you start below.

## Start a session

The service is `feedback-<repo>`, with dots as hyphens, such as `feedback-tifan-me`.

1. **Free the port.** `amp orb service list | grep feedback-<repo>` shows the live session, with its worktree after `home=`. Continue once its branch is merged and its worktree is clean; otherwise ask Tifan whether to replace it. Then run `amp orb service stop feedback-<repo>` from that `home=` folder, the only place the command works.
2. **Pick the worktree.** The notes go into the branch that holds the work they are about:

   - **This thread already has an unmerged branch for this site, or Tifan names an open PR:** use that branch in its existing worktree, so the notes land in the same PR. When another thread is working in that worktree, ask him to start the session from that thread. When the branch lacks the widget's script tag, merge the default branch in.
   - **Otherwise,** including when the PR is already merged: run `git twig new` with a new branch from a freshly fetched default branch.

   Install the site's dependencies.

3. **Serve, then share**, from the folder that holds the site's `package.json`. The order matters: while the share is on, the service sees the port as taken and refuses to start. Use the repo's own dev command, bound to `127.0.0.1` on the feedback port. For Vite+:

   ```sh
   PORT=<feedback port>; HOST=box.javanese-pound.ts.net
   sudo -n tailscale serve --https=$PORT off
   amp orb service start feedback-<repo> --port $PORT \
     --command "__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=$HOST vp run dev --host 127.0.0.1 --port $PORT --strictPort"
   curl -sf --retry 20 --retry-delay 2 --retry-all-errors -o /dev/null http://127.0.0.1:$PORT/
   sudo -n tailscale serve --bg --yes --https=$PORT $PORT
   curl -sf https://$HOST:$PORT/ | grep -o 'ampcode.com/w/'
   ```

   The page is ready when the last command prints `ampcode.com/w/`.

4. **Hand over** `https://box.javanese-pound.ts.net:<feedback port>/?amp` and this thread's title. Tell him to send with the arrow beside **Send to New Orb** and pick this thread, because the main button starts an orb.

## Work the notes

A note names the page, selector, element text, React component, and viewport. Search for the text or component to find the code.

- Give each note its own commit, so he can drop one and keep the rest.
- Check each fix on the dev page at the note's viewport size.
- Ask about a note that has no element and unclear words, and finish the others meanwhile.
- Answer a "test" note by saying it arrived.
- Offer a separate thread for a note that needs a choice between designs, adds a page or component, or would hold up the session.

The round is done when every note is committed, asked about, or offered its own thread, and your reply accounts for each one.

## Finish

Update the branch from the default branch before you open the PR, and earlier when a note touches code that changed there. Rebase while the branch is unpushed; once it is pushed, merge the default branch in, which avoids a force-push.

Open the PR, or push to the one that is already open, when he presses Ship or asks for it. Leave the server up so he can keep checking; the next session stops it.

## When sending fails

- **"The widget is partially occluded":** something covers the page, even invisibly. Look for a dev tool with a full-page overlay, such as React Grab, then a browser extension.
- **"Continue with Amp" loops:** the page is probably open inside the Amp app. Have him open the link in his browser.
- **"This site isn't allowed for this widget":** the page's address is missing from the allowed origins. See step 3 of `SETUP.md`.
