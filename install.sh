#!/bin/bash
# Registers the native messaging host with Chromium-based browsers (Edge, Chrome,
# Vivaldi, Brave, Chromium, Arc, Opera) for the current user, on macOS and Linux.
#
# Any other Chromium browser: pass its profile folder ("Profile Path" on its
# chrome://version page, without the last part such as /Default), e.g.
#   bash install.sh "$HOME/Library/Application Support/Arc/User Data"
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_NAME="dk.cklit.zeroconf"
EXT_ID="nkneakelhbclnhofolmpciandgmadeki"   # fixed by the "key" in extension/manifest.json
HOST_PATH="$DIR/host/zeroconf_host.py"

if [ "$(uname)" = "Darwin" ]; then
  # macOS won't let the browser start the helper from these folders ("Helper not reachable").
  case "$DIR/" in
    "$HOME/Downloads/"*|"$HOME/Desktop/"*|"$HOME/Documents/"*)
      echo "Please move this folder out of Downloads, Desktop or Documents first, e.g.:"
      echo "  mv \"$DIR\" ~/Be0conf && cd ~/Be0conf && bash install.sh"
      echo "macOS doesn't let the browser start the helper from those folders."
      exit 1 ;;
  esac
  CONFIG="$HOME/Library/Application Support"
  BROWSERS=("Microsoft Edge:Edge" "Vivaldi:Vivaldi" "Google/Chrome:Chrome"
            "BraveSoftware/Brave-Browser:Brave" "Chromium:Chromium" "Arc/User Data:Arc"
            "com.operasoftware.Opera:Opera" "com.operasoftware.OperaGX:Opera GX")
else
  if [ ! -x /usr/bin/python3 ]; then
    echo "The helper needs Python 3 (/usr/bin/python3). Install it first, e.g.:"
    echo "  sudo apt install python3      (Debian/Ubuntu)"
    exit 1
  fi
  CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"
  BROWSERS=("microsoft-edge:Edge" "vivaldi:Vivaldi" "google-chrome:Chrome"
            "BraveSoftware/Brave-Browser:Brave" "chromium:Chromium" "opera:Opera")
fi
chmod +x "$HOST_PATH"

# write_manifest <browser folder, relative to $CONFIG or absolute> <name>
FOUND=0
write_manifest() {
  local BASE="$1"
  case "$BASE" in /*) ;; *) BASE="$CONFIG/$BASE" ;; esac
  [ -d "$BASE" ] || return 0
  mkdir -p "$BASE/NativeMessagingHosts"
  cat > "$BASE/NativeMessagingHosts/$HOST_NAME.json" <<EOF
{
  "name": "$HOST_NAME",
  "description": "Be0conf helper",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXT_ID/"]
}
EOF
  echo "Installed for $2"
  FOUND=1
}

if [ $# -gt 0 ]; then
  # Folders given on the command line (any other Chromium browser)
  for f in "$@"; do
    case "$f" in /*) ;; *) f="$PWD/$f" ;; esac
    if [ ! -d "$f" ]; then echo "Not a folder: $f"; exit 1; fi
    write_manifest "$f" "$f"
  done
else
  for b in "${BROWSERS[@]}"; do write_manifest "${b%%:*}" "${b##*:}"; done
fi

if [ "$(uname)" != "Darwin" ]; then
  # Sandboxed packages can't start a helper outside their sandbox.
  for d in "$HOME/snap/chromium" "$HOME/.var/app/com.google.Chrome" "$HOME/.var/app/com.vivaldi.Vivaldi" \
           "$HOME/.var/app/com.microsoft.Edge" "$HOME/.var/app/com.brave.Browser" "$HOME/.var/app/org.chromium.Chromium"; do
    if [ -d "$d" ]; then
      echo "Note: found a Snap/Flatpak browser ($d). Those can't start the helper;"
      echo "      use the browser's own .deb/.rpm package instead."
    fi
  done
fi

if [ "$FOUND" = 0 ]; then
  echo "No supported browser found. Open your browser once, then run bash install.sh again."
  exit 1
fi
