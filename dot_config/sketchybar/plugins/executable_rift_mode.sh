#!/bin/bash
# Show the active Rift binding mode, such as [MOVE].

if [[ ${MODE:-default} == default ]]; then
  sketchybar --set "$NAME" drawing=off
else
  sketchybar --set "$NAME" label="[$(tr '[:lower:]' '[:upper:]' <<<"$MODE")]" drawing=on
fi
