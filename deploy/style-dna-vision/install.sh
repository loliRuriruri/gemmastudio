#!/bin/sh
# Copy the manager into the candidate repo. Do not enable a boot service.
set -eu
ROOT="$(CDPATH= cd -- "$(dirname "$0")" && pwd)"
DEST="/home/a2katsu2/style-dna-service-t2/ops/vision"
mkdir -p "$DEST/runtime"
cp "$ROOT/vision_supervisor.py" "$ROOT/vision_manager.py" "$ROOT/test_vision_supervisor.py" "$DEST/"
cp "$ROOT/style-dna-vision.service" "$DEST/"
chmod 700 "$DEST/runtime"
if printf '%s\n' "$*" | grep -q -- '--enable'; then
  echo "refusing systemctl enable" >&2
  exit 3
fi
echo "installed manager files only; boot service remains disabled"
