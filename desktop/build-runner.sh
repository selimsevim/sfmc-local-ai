#!/bin/sh
# Builds the model runner (llama.cpp) for the installable app: one file that needs nothing but macOS itself.
# Usage: desktop/build-runner.sh [folder with a llama.cpp checkout]
set -eu
COMMIT=fb64e154a6a6a0615c3520a5c24559a80794fd2d
ROOT=$(cd "$(dirname "$0")/.." && pwd); OUT="$ROOT/runs/deploy/runner/darwin-arm64"; WORK=${1:-$(mktemp -d)/llama}
[ -d "$WORK/.git" ] || git clone -q --filter=blob:none --no-checkout https://github.com/ggml-org/llama.cpp.git "$WORK"
git -C "$WORK" checkout -q "$COMMIT"
MAP="-ffile-prefix-map=$WORK=llama.cpp"
cmake -S "$WORK" -B "$WORK/standalone" -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_DEPLOYMENT_TARGET=13.3 -DCMAKE_OSX_ARCHITECTURES=arm64 -DBUILD_SHARED_LIBS=OFF \
  -DCMAKE_C_FLAGS="$MAP" -DCMAKE_CXX_FLAGS="$MAP" -DCMAKE_OBJC_FLAGS="$MAP" -DCMAKE_OBJCXX_FLAGS="$MAP" \
  -DLLAMA_OPENSSL=OFF -DGGML_NATIVE=OFF -DGGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16 -DGGML_OPENMP=OFF -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_APP=OFF -DLLAMA_BUILD_SERVER=ON -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_IS_DEV=OFF > "$WORK/standalone.log"
nice cmake --build "$WORK/standalone" --target llama-server -j 8 >> "$WORK/standalone.log"
mkdir -p "$OUT"; cp "$WORK/standalone/bin/llama-server" "$OUT/llama-server"; strip -x "$OUT/llama-server"; codesign --force -s - "$OUT/llama-server"; cp "$WORK/LICENSE" "$OUT/LICENSE"
if otool -L "$OUT/llama-server" | tail -n +2 | grep -vE '^[[:space:]]+(/usr/lib/|/System/Library/)'; then echo "The runner still needs files that are not part of macOS." >&2; exit 1; fi
echo "Built $OUT/llama-server from $COMMIT"
