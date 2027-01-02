# First-time setup

Do this once per repo, as the first commit of its first feedback session. Skip each step that already holds.

1. **Find the site.** It is the folder whose `package.json` has the dev script, such as `site/`. When the repo has several sites, ask which one.
2. **Find the Amp project** with `amp projects status`. When there is none, ask Tifan before you create it.
3. **Pick the feedback port and turn the widget on.** Start at 4391 and take the first port that is absent from all three: `ss -ltn`, `tailscale serve status`, and the allowed origins of the projects in `amp projects list`. Then call `manage_amp` with topic `projects`, operation `update-feedback-widget`:

   ```json
   {
     "project": "<project>",
     "enabled": true,
     "add_origins": ["https://box.javanese-pound.ts.net:<feedback port>"]
   }
   ```

   Amp asks him to approve the address. Quote the returned `securityNotice` to him word for word.

4. **Load the script tag in dev only.** Put the returned `src` in the root layout, behind the framework's own dev check. In TanStack Start:

   ```tsx
   scripts: import.meta.env.DEV
     ? [
         // Amp's feedback widget. It works only on the origins allowed in the Amp project settings,
         // and refuses to send while anything covers it, such as another tool's full-page overlay.
         { src: "https://ampcode.com/w/pw_….js", async: true },
       ]
     : [],
   ```

   Remove dev tools that draw a full-page overlay, such as React Grab. If the site sends a `Content-Security-Policy` in dev, allow `https://ampcode.com` in `script-src` and `frame-src`.

5. **Let the dev server accept the Tailscale hostname** through the environment. The Vite command in `SKILL.md` does this. For another server, find its equivalent, such as `allowedDevOrigins` in Next.js.
6. **Prove both sides.** The shared dev page contains `ampcode.com/w/`. After a production build, search the build output: no file that visitors download contains it.
7. **Send one note.** Hand over the link and ask him for a test note. Setup is done when it arrives in this thread.
