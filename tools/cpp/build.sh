#!/bin/sh
# Builds each game's C++ engine (tools/cpp/<game>.cpp) for the browser with Emscripten, into
# src/games/<game>/engine.wasm.js: one ES module with the WebAssembly inside, for the search worker
# and the Node tests. The output is committed, so the site needs no build. Needs em++ (brew install emscripten).
# -msimd128: vector instructions (every current browser has them), a fifth more positions a second.
set -e
cd "$(dirname "$0")/../.."
for src in tools/cpp/*.cpp; do
  game=$(basename "$src" .cpp)
  out=src/games/$game/engine.wasm.js
  em++ -std=c++17 -O3 -msimd128 -ffp-contract=off --no-entry -fno-exceptions -o "$out" "$src" \
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sSINGLE_FILE=1 -sENVIRONMENT=web,worker,node \
    -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=1MB -sEXPORTED_FUNCTIONS=_malloc,_free \
    -sEXPORTED_RUNTIME_METHODS=HEAP32,HEAPF32,HEAPF64
  echo "$out: $(wc -c < "$out") bytes"
done
