-- Rex panes for the preview: split beside this editor's pane, check, close.
local M = {}

local function rex()
  local dir = vim.env.REX_BIN_DIR
  local bin = dir and vim.fs.joinpath(dir, "rex") or vim.fn.exepath("rex")
  return bin ~= "" and vim.fn.executable(bin) == 1 and bin or nil
end

-- Rex sets REX_BLOCK in every terminal it starts; `rex` itself is often not on PATH.
function M.available()
  return vim.env.REX_BLOCK ~= nil and rex() ~= nil
end

---Split the editor's pane and run cmd there, keeping focus in the editor.
---@param cmd string[]
---@param opts { split: string, ratio: integer?, label: string, env: table<string, string> }
---@param on_done fun(id: string|nil, err: string|nil)
function M.open(cmd, opts, on_done)
  local args = {
    rex(),
    "split",
    "-b",
    vim.env.REX_BLOCK,
    "--split",
    opts.split,
    "--focus=false",
    -- Run the browser directly, so the pane closes when it exits.
    "--shell=none",
    "--label",
    opts.label,
    "--json",
  }
  if opts.ratio then
    vim.list_extend(args, { "--ratio", tostring(opts.ratio) })
  end
  for name, value in pairs(opts.env) do
    vim.list_extend(args, { "--env", name .. "=" .. value })
  end
  table.insert(args, "--")
  vim.list_extend(args, cmd)
  vim.system(
    args,
    { text = true },
    vim.schedule_wrap(function(res)
      if res.code ~= 0 then
        return on_done(nil, vim.trim(res.stderr))
      end
      local ok, data = pcall(vim.json.decode, res.stdout)
      local id = ok and type(data) == "table" and data.block_ids and data.block_ids[1]
      on_done(id or nil, not id and ("unexpected rex output: " .. res.stdout) or nil)
    end)
  )
end

function M.alive(id)
  local bin = rex()
  return bin ~= nil and vim.system({ bin, "block", "inspect", id, "--json" }):wait(3000).code == 0
end

-- Synchronous, so it finishes before Neovim exits on VimLeavePre.
function M.close(id)
  local bin = rex()
  if bin then
    vim.system({ bin, "block", "close", id }):wait(3000)
  end
end

-- `rex open` leaves its localhost forward behind, so close the one to this port.
function M.unforward(port)
  local bin = rex()
  if not bin then
    return
  end
  local res = vim.system({ bin, "forward", "ls", "--json" }, { text = true }):wait(3000)
  local ok, data = pcall(vim.json.decode, res.stdout or "")
  for _, forward in ipairs(ok and type(data) == "table" and data.forwards or {}) do
    if forward.connect == "127.0.0.1:" .. port then
      vim.system({ bin, "forward", "close", "-s", forward.session_id, forward.block_id }):wait(3000)
    end
  end
end

return M
