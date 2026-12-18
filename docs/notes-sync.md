# Notes sync

The vault is `~/second-brain` on the MacBook and on `box`.

## Layout

- MacBook: Drive for desktop mirrors `~/second-brain` as a folder under Computers (Drive preferences, My Computer folders). The cloud folder is read-only in the Drive web UI and cannot be renamed there.
- box: `notes-drive-sync.service` runs `rclone bisync gdrive: ~/second-brain`. `notes-drive-watch.service` triggers it 3 s after a local edit, and `notes-drive-sync.timer` runs it every minute.
- The `gdrive` remote in `~/.config/rclone/rclone.conf` on box is unmanaged: `.chezmoiignore` excludes `.config/rclone/**` because rclone rewrites the token on every refresh. Its `root_folder_id` is the Computers folder ID (the last segment of its drive.google.com URL). It uses the Desktop OAuth client `rclone second-brain` in Google Cloud project `rclone-second-brain` (`opportune-iris-518100-g7`), account `ifan.anvity@gmail.com`. The client ID and secret live only in that `rclone.conf`.

## Check

```bash
systemctl --user is-active notes-drive-watch.service notes-drive-sync.timer
rclone lsf gdrive: --max-depth 1
journalctl --user -u notes-drive-sync -n 20 --no-pager
```

## Re-authorize box

1. On the MacBook, read `client_id` and `client_secret` from box: `ssh box-tailnet "rg '^client_' ~/.config/rclone/rclone.conf"`.
2. On the MacBook, run `rclone authorize drive <client_id> <client_secret>` and approve in the signed-in browser. The Google consent screen is in Testing mode, so click through "Google hasn't verified this app".
3. Replace the `token = ...` line in box's `rclone.conf` with the printed JSON, then run `rclone lsf gdrive: --max-depth 1` on box.

## Moving the vault

1. Remove the old folder in Drive preferences, then `mv` it and add the new path.
2. Drive creates a new cloud folder. Put its ID in `root_folder_id` on box.
3. Update the path in the units, `notes-drive-watch`, the MCP setup scripts and the Amp settings (`rg second-brain`).
4. Run `rclone bisync gdrive: ~/second-brain --resync` once on box.

## Known risk

In Testing mode Google expires refresh tokens after 7 days, so box's sync fails until step "Re-authorize box" is repeated. The consent screen's "Publish app" button stayed disabled (cause unknown; it may need a privacy policy link). Publishing at https://console.cloud.google.com/auth/audience?project=opportune-iris-518100-g7 removes the expiry.
