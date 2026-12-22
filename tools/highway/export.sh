#!/bin/bash
# Compiles the exporter and runs every line of runs.txt, as many at once as there are cores (see
# README.md): `bash export.sh <folder>`. Needs Mono and nothing else; stops if any run failed.
set -eu
cd "$1"
csc -nologo -nowarn:0649,0169,0414,0219,0067,0108,0660,0661 -langversion:latest -optimize+ \
  -r:System.dll -r:System.Core.dll -out:Export.exe src/*.cs
mono Export.exe cars > cars.jsonl
mkdir -p pool
xargs -P "$(nproc)" -L 1 sh -c 'timeout 300 mono Export.exe tracks "$0" "$1" "$2" "$3" > "pool/$0-$1-$2-$3.json" || { echo "failed: $0 $1 $2 $3" >&2; exit 1; }' < runs.txt
echo "$(ls pool | wc -l) tracks for $(wc -l < runs.txt) runs"
