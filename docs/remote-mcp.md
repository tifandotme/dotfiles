# Remote MCP servers on box

Obsidian, WhatsApp and X run as remote MCP servers on box. Claude (mobile, web, Desktop, Code) and Amp connect to them over HTTPS. Pomerium sits in front of all three and lets in only `ifan.anvity@gmail.com` after a Google sign-in.

The code is in the box repo (`tifandotme/box`) as the Kamal app `apps/mcp-gateway`. This repo only declares the local MCP servers that remain (see [Local MCP servers](#local-mcp-servers)).

## Connector URLs

| Connector    | URL                                      | Server                                     |
| ------------ | ---------------------------------------- | ------------------------------------------ |
| Second Brain | `https://vault.javanese-pound.ts.net`    | mcpvault, notes in `~/second-brain` on box |
| WhatsApp     | `https://whatsapp.javanese-pound.ts.net` | FelixIsaac/whatsapp-mcp-extended           |
| X            | `https://x.javanese-pound.ts.net`        | x-cli `x mcp`                              |

Use the bare host, with no `/mcp` path. `https://auth.javanese-pound.ts.net` is Pomerium's sign-in host, not a connector.

To add a connector, paste its URL as a custom connector in Claude or as a remote MCP server in Amp. Set the name yourself when you add it (for example "Second Brain"); otherwise the client shows "Pomerium". Each client registers itself with Pomerium, so you don't need a client ID. Sign in with Google once per client.

## How a request flows

```mermaid
flowchart LR
  clients["Claude, Amp<br/>(their cloud servers)"]
  browser["Your browser<br/>(sign-in, once per client)"]
  google["Google OAuth"]

  subgraph box["box: Kamal app apps/mcp-gateway"]
    direction LR
    vault["vault node<br/>Funnel :443"]
    wan["whatsapp node<br/>Funnel :443"]
    xn["x node<br/>Funnel :443"]
    auth["auth node<br/>Funnel :443"]
    pomerium["Pomerium :8080<br/>OAuth server + proxy"]
    obsidian["obsidian<br/>supergateway + mcpvault"]
    wa["whatsapp<br/>Felix MCP :8081"]
    bridge["whatsapp-bridge<br/>whatsmeow, 1 GiB store"]
    maint["whatsapp-maintenance<br/>deletes media > 7 days"]
    x["x<br/>supergateway + x-cli"]
  end

  clients -->|HTTPS + token| vault & wan & xn
  vault & wan & xn --> pomerium
  browser --> auth
  google --> auth
  auth --> pomerium
  pomerium --> obsidian & wa & x
  wa -->|API key, shared /tmp| bridge
  maint -.-> bridge
```

1. The client calls a connector URL. Tailscale Funnel publishes each node on the public internet as `<name>.javanese-pound.ts.net`, and Funnel needs one Tailscale node per hostname. That is why vault, whatsapp, x and auth each show up as a separate machine in the Tailscale admin console, all with `tag:mcp`.
2. The node ends TLS and forwards the request to Pomerium.
3. Pomerium checks the token. Without a valid token, it answers 401 and the client starts the OAuth sign-in through the auth node and Google. With a valid token, it checks the email policy and forwards the request to the server for that hostname.

## Containers and networks

All ten containers are Kamal accessories, so each has a fixed name.

| Network            | Members                                         | Why                                                     |
| ------------------ | ----------------------------------------------- | ------------------------------------------------------- |
| `mcp-private`      | Pomerium, obsidian, x, the four Tailscale nodes | Normal path                                             |
| `whatsapp-mcp`     | Pomerium, whatsapp                              | Only Pomerium can reach WhatsApp, which can send as you |
| `whatsapp-private` | whatsapp, whatsapp-bridge                       | The bridge API stays private                            |
| none               | whatsapp-maintenance                            | Only deletes old media                                  |

Notes:

- obsidian runs as uid 1001 (`eddies`) with `~/second-brain` mounted at `/vault`. rclone bisync keeps that folder in step with Google Drive (see [notes-sync.md](notes-sync.md)).
- The WhatsApp login and history live on the bounded 1 GiB store at `/var/lib/whatsapp/store`. whatsapp and whatsapp-bridge share `/tmp` (volume `mcp-gateway-whatsapp-tmp`), so sending files works.
- x resolves DNS through `1.1.1.1`, because the NextDNS HaGeZi Multi PRO++ list blocks `syndication.twitter.com`.
- Named volumes keep Pomerium sessions, node identities and X data across redeploys. Copy them when you move to another host.

## Operate it

Pin every version in `versions.env` in the box repo. Bump `MCP_GATEWAY_VERSION` when an `MCP_GATEWAY_*` pin changes, because it is the image tag. The x-cli download is checked against `MCP_GATEWAY_X_CLI_SHA256`.

Deploy from the Mac (about 9 minutes):

```sh
gh workflow run deploy.yml --repo tifandotme/box --ref master -f app=mcp-gateway
gh run watch "$(gh run list --repo tifandotme/box --workflow deploy.yml --limit 1 --json databaseId -q '.[0].databaseId')" --repo tifandotme/box --exit-status
```

Check the containers on box:

```sh
ssh eddies@box-tailnet 'docker ps --filter name=mcp-gateway --format "{{.Names}} {{.Status}}"'
```

A browser that opens a connector URL directly gets `{"error":{"code":-32000,"message":"Method not allowed."}}` or a 401. Both are normal: MCP clients send POST requests with a token.

## Local MCP servers

Remote connectors belong to the Claude and Amp accounts. They are not managed in chezmoi. These files declare the local servers that remain:

- Claude Code (`claude` and `claude-hadl` profiles): only `fff`, in `run_after_06_configure-mcp-servers.sh.tmpl`.
- Amp on the Mac and box: only `openpencil`, a tailnet URL with `OPENPENCIL_TOKEN` from `~/.secrets`, in `amp.mcpServers` of `dot_config/private_amp/private_settings.json.tmpl`.
- Claude Desktop: no local servers. It uses the account's connectors.

Limits:

- Claude Code sessions started with `mise run claude:personal` (setup-token) get no claude.ai connectors.
- The Hadl Claude org blocks custom connectors, so Hadl gets none.

## Known limits and follow-ups

- X reads use X's public syndication endpoint, which allows about 30 reads per 15 minutes. A logged-in X session is tracked in Linear TIF-126.
- Upstream issues we filed: FelixIsaac/whatsapp-mcp-extended#133 (media size cap and retention as settings) and #134 (send_file across containers). A weekly Amp thread in the Ops Space checks them every Sunday and opens a box PR when one is fixed.
- The history of this setup and the WhatsApp MCP alternatives research are in Linear TIF-130.
