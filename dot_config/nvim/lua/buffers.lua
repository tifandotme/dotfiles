local function listed_buffers()
  return vim.tbl_filter(function(buf)
    return vim.api.nvim_buf_is_loaded(buf) and vim.bo[buf].buflisted
  end, vim.api.nvim_list_bufs())
end

local function delete_other_buffers()
  local current = vim.api.nvim_get_current_buf()
  for _, buf in ipairs(listed_buffers()) do
    if buf ~= current then
      vim.cmd(("confirm bdelete %d"):format(buf))
    end
  end
end

local function open_file_for_rename()
  local path = vim.api.nvim_buf_get_name(0)
  require("mini.files").open(path ~= "" and path or nil)
end

-- Copies from the highlighted entry in mini.files, else the current file.
local function copy_path(modifier)
  local path = vim.api.nvim_buf_get_name(0)
  if vim.bo.filetype == "minifiles" then
    path = (require("mini.files").get_fs_entry() or {}).path
  elseif vim.bo.buftype ~= "" then
    path = nil
  end
  if not path or path == "" then
    return vim.notify("No file path to copy", vim.log.levels.WARN)
  end
  -- Both sources are already absolute; ":p" would add a slash to directories.
  local result = vim.fn.fnamemodify(path, modifier)
  vim.fn.setreg("+", result)
  vim.notify("Copied " .. result)
end

return {
  copy_path = copy_path,
  delete_other_buffers = delete_other_buffers,
  open_file_for_rename = open_file_for_rename,
}
