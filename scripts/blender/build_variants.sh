#!/usr/bin/env bash
# Generate the stepped-island variant set for the beat visualizer lab.
# Each variant is written to artifacts/island-blender/<name>/.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"

# name | profile (near → far) | seed
VARIANTS=(
  "island_1step_flat|0|5"

  "island_2steps_low_mid|0,0.45|11"
  "island_2steps_low_high|0,0.75|23"
  "island_2steps_low_tall|0,1.15|31"

  "island_3steps_ascending_v1|0,0.62,1.24|7"
  "island_3steps_gentle_ascent|0,0.45,0.9|17"
  "island_3steps_saddle|0,0.55,0|29"

  "island_4steps_ascending|0,0.35,0.7,1.05|13"
  "island_4steps_zigzag|0,0.7,0.35,0.9|37"
  "island_4steps_up_down|0,0.5,0.85,0.55|47"
)

for spec in "${VARIANTS[@]}"; do
  IFS='|' read -r name profile seed <<< "$spec"
  echo "==> ${name} (${profile}, seed ${seed})"
  "${BLENDER}" -b --factory-startup \
    -P "${ROOT}/scripts/blender/stepped_island.py" -- \
    --profile "${profile}" \
    --seed "${seed}" \
    --name "${name}" \
    --out "${ROOT}/artifacts/island-blender/${name}" \
    --render \
    2>&1 | grep -E "ISLAND_STATS|ISLAND_RENDER|Error|Traceback"
done

echo "done"
