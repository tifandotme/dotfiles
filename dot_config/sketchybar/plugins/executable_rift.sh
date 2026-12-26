#!/bin/bash
# Refresh every workspace item from one Rift query and one SketchyBar call.

# shellcheck disable=SC1091
source "$HOME/.config/theme/palette.sh"
# shellcheck disable=SC1091
source "$CONFIG_DIR/external/sketchybar-app-font/dist/icon_map.sh"

args=()
while IFS=$'\t' read -r workspace focused apps; do
  icon_strip=""
  IFS='|' read -ra names <<<"$apps"
  for name in "${names[@]}"; do
    # The upstream map knows only "Helium" and "Claude"; clones use names like "Helium Work".
    name="${name/#Helium*/Helium}"
    __icon_map "${name/#Claude Hadl/Claude}"
    # shellcheck disable=SC2154 # set by __icon_map
    icon_strip+=" $icon_result"
  done

  # Workspace labels are app-icon strips, so their unfocused color stays ACCENT.
  if [[ $focused == true ]]; then
    args+=(--set "space.$workspace" background.drawing=on background.color="$ACCENT" icon.color="$BACKGROUND" label.color="$BACKGROUND" label="$icon_strip")
  else
    args+=(--set "space.$workspace" background.drawing=off icon.color="$ACCENT" label.color="$ACCENT" label="$icon_strip")
  fi
done < <(rift-cli query workspaces | jq -r '.[] | [.name, .is_focused, ([.windows[].app_name // empty] | unique | join("|"))] | @tsv')

if ((${#args[@]})); then
  sketchybar "${args[@]}"
fi
