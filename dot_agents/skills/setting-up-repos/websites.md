# Websites

This file holds Tifan's decisions. For commands, settings, limits, and prices, read the linked official docs at the time you need them.

## Framework and host

| Project                               | Framework                                     | Host                  |
| ------------------------------------- | --------------------------------------------- | --------------------- |
| New React site or app                 | TanStack Start                                | Cloudflare Workers    |
| Existing Next.js site                 | Next.js                                       | Vercel                |
| Long-running process or heavy compute | `hono`, from [js-projects.md](js-projects.md) | A server, not Workers |

Keep each framework with its host. Moving an existing site to another framework or host is its own project: propose it and wait for approval. Before you switch DNS, compare response headers, redirects, and outgoing API calls on both hosts, because each host adds its own defaults.

Before you commit to a host, compare the site's server work and commercial use with the plan's current terms: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Vercel Hobby](https://vercel.com/docs/plans/hobby) and its [terms](https://vercel.com/legal/terms).

## Deploys

On both hosts, **the preview is where you look, and merging is the go-live button.**

- The host's own Git integration builds and deploys: [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) or [Vercel for Git](https://vercel.com/docs/git).
- On Cloudflare, set Workers Builds to run the checks and tests for previews and production. The site then gets no GitHub Actions workflow, because a second run only spends Actions minutes. Code outside the site keeps its own workflow.
- On Vercel, GitHub Actions only runs checks.
- Every pull request gets a preview that search engines do not index and that cannot write to production data.
- Merging to `master` deploys production. The host runs the repo's checks and tests first, so a failure stops the deploy.
- Apply a database migration before you merge the code that needs it.
- After the first deploy, open the live domain and check pages, redirects, and one server route.

A site that cannot meet these rules deploys by hand, as [github-actions.md](github-actions.md) describes.

## Cloudflare

Start from the [TanStack Start guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/) and find other topics in the [Workers docs index](https://developers.cloudflare.com/workers/llms.txt). `tifandotme/tifan.me` is a working example; its `AGENTS.md` explains the choices.

- Before you create a Worker or move a domain to one, read [cloudflare-launch.md](cloudflare-launch.md) for the order that works.
- Configure the Worker in the repo, not the dashboard, so the two cannot conflict on the next deploy.
- Serve production only from the real domain, not from `workers.dev`.
- Prerender pages and generate images during the build. Server code is for what must be dynamic.
- Use D1 when the site needs a database.

## After launch

Offer an uptime alert in Grafana for the live domain, modeled on the `tifan.me is down` rule. For a site with a backend, point it at a health route that also reads the database.
