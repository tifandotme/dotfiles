-- Headless check for the Neovim markdown preview's lifecycle:
--   nvim --headless -u NONE -l scripts/test-rex-preview.lua
-- Opens outside Rex (browser stubbed), reads the served state, closes, and
-- checks the server and its directory are gone.
local repo = vim.fn.fnamemodify(arg[0], ":p:h:h")
local kitehost = vim.fn.stdpath("data") .. "/site/pack/core/opt/kitehost.nvim"
assert(vim.uv.fs_stat(kitehost), "kitehost.nvim is not installed at " .. kitehost)
vim.opt.rtp:prepend(kitehost)
vim.opt.rtp:prepend(repo .. "/dot_config/nvim")

vim.env.REX_BLOCK = nil
local opened
---@diagnostic disable-next-line: duplicate-set-field
vim.ui.open = function(url)
	opened = url
	return nil, nil
end

local function get(path)
	local port, token = opened:match("^http://127%.0%.0%.1:(%d+)/%?t=(%x+)$")
	assert(port, "unexpected URL: " .. tostring(opened))
	local url = ("http://127.0.0.1:%s%s?t=%s"):format(port, path, token)
	-- :wait() runs the event loop, so the server in this process answers.
	return vim.system({ "curl", "-sf", url }, { text = true }):wait(5000)
end

local preview = require("rex_preview")
preview.setup({})

-- A directory left by a Neovim that no longer runs.
local cache = vim.fs.joinpath(vim.fn.stdpath("cache"), "rex-preview")
local stale = vim.fs.joinpath(cache, "999999")
vim.fn.mkdir(stale, "p")

local buf = vim.api.nvim_get_current_buf()
vim.bo[buf].filetype = "markdown"
vim.api.nvim_buf_set_lines(buf, 0, -1, false, { "# first" })
preview.open()
assert(opened, "the preview did not open a browser")
assert(not vim.uv.fs_stat(stale), "a dead Neovim's directory was kept")
local dir = vim.fs.joinpath(cache, tostring(vim.uv.os_getpid()))

local res = get("/state.json")
assert(res.code == 0, "state.json failed: " .. res.code)
assert(vim.json.decode(res.stdout).text == "# first", res.stdout)

vim.api.nvim_buf_set_lines(buf, 0, -1, false, { "# second" })
preview.refresh()
assert(vim.json.decode(get("/state.json").stdout).text == "# second", "an edit did not reach the page")

local port = opened:match(":(%d+)/")
local refused = vim.system({ "curl", "-sf", ("http://127.0.0.1:%s/state.json"):format(port) }):wait(5000)
assert(refused.code ~= 0, "state.json was served without the token")

preview.close()
assert(not vim.uv.fs_stat(dir), "close kept the served directory")
assert(get("/state.json").code ~= 0, "close left the server running")

print("rex_preview lifecycle ok")
