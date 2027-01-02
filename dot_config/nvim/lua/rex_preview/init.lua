-- Markdown preview in a Rex pane beside the editor.
--
-- kitehost serves assets/ from a per-Neovim cache directory on loopback with a
-- token. Buffer text, cursor line and color scheme go to the page over
-- kitehost's SSE stream, and state.json holds the latest copy for page loads.
-- Inside Rex the page opens in Terminal Browser in a new split that keeps
-- focus here. With pane = false, `rex open` shows it in the browser of the
-- Rex app's machine. Outside Rex it opens with vim.ui.open.
local pane = require("rex_preview.pane")

local M = {}

local defaults = {
  -- false over a slow link: pane frames are images, a local browser scrolls itself.
  pane = true,
  split = "right", -- right | left | below | above
  -- Percent of the split the preview takes; nil = Rex's even split. Rex.app's
  -- Autobalance splits setting overrides any other value and says so.
  ratio = nil, ---@type integer?
  debounce_ms = 150,
  ---@type fun(): boolean
  dark = function()
    return vim.o.background == "dark"
  end,
  browser = { "terminal-browser", "open" }, -- the URL is appended
  env = { DO_NOT_TRACK = "1", TERMINAL_BROWSER_NO_CHROME = "1" },
}

local config = vim.deepcopy(defaults)
local group = vim.api.nvim_create_augroup("rex-preview", { clear = true })

---@class RexPreviewSession
---@field server table kitehost instance
---@field dir string served directory
---@field url string
---@field buf integer previewed buffer
---@field asset_dir string? directory relative images resolve against
---@field line integer? last cursor line sent
---@field timer any uv timer
---@field pane string? Rex block ID
---@type RexPreviewSession?
local session = nil

local function notify(msg, level)
  vim.notify("rex-preview: " .. msg, level or vim.log.levels.INFO)
end

local function workspace()
  local index = vim.api.nvim_get_runtime_file("lua/rex_preview/assets/index.html", false)[1]
  if not index then
    error("assets/index.html is missing from the runtimepath", 0)
  end
  local src = vim.fs.dirname(index)
  local parent = vim.fs.joinpath(vim.fn.stdpath("cache"), "rex-preview")
  local pid = vim.uv.os_getpid()
  vim.fn.mkdir(parent, "p")
  -- A Neovim that was killed never ran close, so drop its directory now.
  for name in vim.fs.dir(parent) do
    local other = tonumber(name)
    if other and other ~= pid and vim.uv.kill(other, 0) ~= 0 then
      vim.fn.delete(vim.fs.joinpath(parent, name), "rf")
    end
  end
  local dir = vim.fs.joinpath(parent, tostring(pid))
  vim.fn.mkdir(dir, "p")
  for name, kind in vim.fs.dir(src) do
    if kind == "file" then
      assert(vim.uv.fs_copyfile(vim.fs.joinpath(src, name), vim.fs.joinpath(dir, name)))
    end
  end
  return dir
end

local function cursor_line(s)
  if vim.api.nvim_get_current_buf() == s.buf then
    return vim.api.nvim_win_get_cursor(0)[1] - 1
  end
  return s.line or 0
end

local function push()
  local s = session
  if not s or not vim.api.nvim_buf_is_valid(s.buf) then
    return
  end
  s.line = cursor_line(s)
  local json = vim.json.encode({
    text = table.concat(vim.api.nvim_buf_get_lines(s.buf, 0, -1, false), "\n"),
    line = s.line,
    dark = config.dark(),
    title = vim.fs.basename(vim.api.nvim_buf_get_name(s.buf)),
  })
  -- kitehost refuses dotfiles, so the temporary file is never served half written.
  local tmp = vim.fs.joinpath(s.dir, ".state.json.tmp")
  if vim.fn.writefile({ json }, tmp) == 0 then
    vim.uv.fs_rename(tmp, vim.fs.joinpath(s.dir, "state.json"))
  end
  require("kitehost.server").send_event(s.server, "state", json)
end

local function schedule_push()
  local s = session
  if s then
    s.timer:stop()
    s.timer:start(config.debounce_ms, 0, vim.schedule_wrap(push))
  end
end

local function push_cursor()
  local s = session
  if not s then
    return
  end
  local line = cursor_line(s)
  if line ~= s.line then
    s.line = line
    require("kitehost.server").send_event(s.server, "cursor", vim.json.encode({ line = line }))
  end
end

local function target(buf)
  local s = assert(session)
  s.buf = buf
  s.line = nil
  local name = vim.api.nvim_buf_get_name(buf)
  -- Read from a server callback, where vim.api is off limits.
  s.asset_dir = name ~= "" and vim.fs.dirname(name) or nil
end

local function show()
  local s = assert(session)
  local cmd = vim.deepcopy(config.pane and config.browser or { "rex", "open" })
  local exe = vim.fn.exepath(cmd[1])
  if pane.available() and exe ~= "" and not config.pane then
    vim.system(
      { exe, cmd[2], s.url },
      { text = true },
      vim.schedule_wrap(function(res)
        if res.code ~= 0 then
          notify(
            ("rex open failed: %s; URL %s"):format(vim.trim(res.stderr), s.url),
            vim.log.levels.ERROR
          )
        end
      end)
    )
    return
  end
  if not pane.available() or exe == "" then
    local _, err = vim.ui.open(s.url)
    if err then
      notify(("could not open a browser (%s); open %s"):format(err, s.url), vim.log.levels.WARN)
    end
    return
  end
  cmd[1] = exe
  table.insert(cmd, s.url)
  pane.open(
    cmd,
    { split = config.split, ratio = config.ratio, label = "md-preview", env = config.env },
    function(id, err)
      if session ~= s then
        -- Closed while the pane was opening.
        if id then
          pane.close(id)
        end
      elseif id then
        s.pane = id
      else
        notify("could not open a Rex pane: " .. tostring(err), vim.log.levels.ERROR)
      end
    end
  )
end

function M.close()
  local s = session
  if not s then
    return
  end
  session = nil
  vim.api.nvim_clear_autocmds({ group = group })
  s.timer:stop()
  s.timer:close()
  if s.pane then
    pane.close(s.pane)
  end
  if not config.pane and pane.available() then
    pane.unforward(s.server.port)
  end
  pcall(require("kitehost.server").stop, s.server)
  vim.fn.delete(s.dir, "rf")
end

function M.open()
  if session then
    if not (session.pane and pane.alive(session.pane)) then
      session.pane = nil
      show()
    end
    return
  end

  local buf = vim.api.nvim_get_current_buf()
  if vim.bo[buf].filetype ~= "markdown" then
    return notify("the current buffer is not markdown", vim.log.levels.WARN)
  end

  local ok, err = pcall(function()
    local token = require("kitehost.util").random_token(16)
    local dir = workspace()
    local s = { dir = dir, buf = buf, timer = assert(vim.uv.new_timer()) }
    session = s --[[@as RexPreviewSession]]
    target(buf)
    s.server = require("kitehost.server").start({
      port = 0,
      host = "127.0.0.1",
      root = dir,
      default_index = vim.fs.joinpath(dir, "index.html"),
      headers = { ["Cache-Control"] = "no-cache" },
      -- No file watching: the plugin sends every update itself.
      live = { enabled = false },
      features = { dirlist = { enabled = false } },
      token = token,
      protected_paths = { "^/state%.json$" },
      asset_root = function()
        return session and session.asset_dir
      end,
    })
    s.url = ("http://127.0.0.1:%d/?t=%s"):format(s.server.port, token)
  end)
  if not ok then
    if session then
      session.timer:close()
      if session.server then
        pcall(require("kitehost.server").stop, session.server)
      end
      vim.fn.delete(session.dir, "rf")
      session = nil
    end
    return notify("could not start: " .. tostring(err), vim.log.levels.ERROR)
  end

  vim.api.nvim_create_autocmd({ "TextChanged", "TextChangedI", "InsertLeave" }, {
    group = group,
    callback = function(ev)
      if session and ev.buf == session.buf then
        schedule_push()
      end
    end,
  })
  vim.api.nvim_create_autocmd({ "CursorMoved", "CursorMovedI" }, {
    group = group,
    callback = function(ev)
      if session and ev.buf == session.buf then
        push_cursor()
      end
    end,
  })
  vim.api.nvim_create_autocmd("BufEnter", {
    group = group,
    callback = function(ev)
      if session and ev.buf ~= session.buf and vim.bo[ev.buf].filetype == "markdown" then
        target(ev.buf)
        push()
      end
    end,
  })
  vim.api.nvim_create_autocmd("BufWipeout", {
    group = group,
    callback = function(ev)
      if session and ev.buf == session.buf then
        vim.schedule(M.close)
      end
    end,
  })
  vim.api.nvim_create_autocmd("VimLeavePre", { group = group, callback = M.close })

  push()
  show()
end

function M.toggle()
  if session and (not session.pane or pane.alive(session.pane)) then
    M.close()
  else
    M.open()
  end
end

---Send the current state again, e.g. after the color scheme changed.
function M.refresh()
  if session then
    push()
  end
end

function M.setup(opts)
  -- Shallow, so a browser command or env table replaces the default whole.
  config = vim.tbl_extend("force", vim.deepcopy(defaults), opts or {})
  local actions = { open = M.open, close = M.close, toggle = M.toggle }
  vim.api.nvim_create_user_command("RexPreview", function(cmd)
    local action = actions[cmd.args == "" and "toggle" or cmd.args]
    if not action then
      return notify("unknown action: " .. cmd.args, vim.log.levels.ERROR)
    end
    action()
  end, {
    nargs = "?",
    desc = "Markdown preview in a Rex pane",
    complete = function()
      return vim.tbl_keys(actions)
    end,
  })
end

return M
