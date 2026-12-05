#!/bin/sh
# SPDX-License-Identifier: MIT
# Copyright and permission notice: licenses/adapted-code-MIT.txt
# Rebuild the CPU and Vulkan runtimes on Apple Silicon macOS.
set -eu
cd "$(dirname "$0")/.."
work="$PWD/.runtime"
mkdir -p "$work/site"
if [ "$(uname -sm)" != "Darwin arm64" ]; then
  echo "This build uses the Apple Silicon macOS ARM64 Linux cross-toolchain." >&2
  exit 1
fi

download() {
  url=$1 file=$2 sha=$3
  if [ -f "$file" ] && echo "$sha  $file" | shasum -a 256 -c --status; then return; fi
  curl -fLsS --retry 2 "$url" -o "$file.part"
  echo "$sha  $file.part" | shasum -a 256 -c
  mv "$file.part" "$file"
}

download https://registry.npmjs.org/unkernel/-/unkernel-0.2.0-261128-df6d726.tgz \
  "$work/unkernel.tgz" 0ebeec77c56961336cf2714de33e24566aaf940d55ea3b19fa4b08f642c16dfd
tar xzf "$work/unkernel.tgz" -C "$work"
download https://github.com/messense/homebrew-macos-cross-toolchains/releases/download/v15.2.0/aarch64-unknown-linux-musl-aarch64-darwin.tar.gz \
  "$work/toolchain.tar.gz" f7e081c0e0d0a0f7d4a769872b6471e91457ab982c7a9b201971ef4cb23e4694
tar xzf "$work/toolchain.tar.gz" -C "$work"
export PATH="$work/aarch64-unknown-linux-musl/bin:$PATH"

revision=9bc53fb4203230f13fa240012c955cde5f33ff15
git init -q "$work/engine"
if ! git -C "$work/engine" cat-file -e "$revision^{commit}" 2>/dev/null; then
  git -C "$work/engine" fetch --depth 1 https://github.com/tetherto/qvac-fabric-llm.cpp.git "$revision"
fi
git -C "$work/engine" checkout -q --detach "$revision"
if ! git -C "$work/engine" diff --quiet HEAD; then
  echo "Local changes in .runtime/engine; restore the pinned source before building." >&2
  exit 1
fi
if [ "$(git -C "$work/engine" rev-parse HEAD)" != "$revision" ]; then
  echo "Expected QVAC Fabric revision $revision in $work/engine" >&2
  exit 1
fi
cmake -S "$work/engine" -B "$work/build" \
  -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
  -DCMAKE_C_COMPILER=aarch64-linux-musl-gcc -DCMAKE_CXX_COMPILER=aarch64-linux-musl-g++ \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O2 -DNDEBUG" \
  -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DCMAKE_EXE_LINKER_FLAGS=-static \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_CPU_ARM_ARCH=armv8-a \
  -DGGML_OPENMP=OFF -DGGML_RPC=OFF -DGGML_LLAMAFILE=OFF -DLLAMA_OPENSSL=OFF \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_APP=OFF
cmake --build "$work/build" --target llama-server --parallel 4
aarch64-linux-musl-strip -o "$work/site/llama-server" "$work/build/bin/llama-server"
# The published Vulkan module must use the same ggml ABI as its server.
# @qvac/fabric 0.34.0 uses engine v12032.2.0 through its vcpkg manifest.
vk="$work/vk"
mkdir -p "$vk/server-src" "$vk/server-bundle"
download https://github.com/messense/homebrew-macos-cross-toolchains/releases/download/v15.2.0/aarch64-unknown-linux-gnu-aarch64-darwin.tar.gz \
  "$vk/gnu.tgz" 0f224db36d8572489f09ed5bce39f189eee998f9ab4f8ea07f510d6c7078caa3
tar xzf "$vk/gnu.tgz" -C "$vk"
export PATH="$vk/aarch64-unknown-linux-gnu/bin:$PATH"
download https://codeload.github.com/tetherto/qvac-fabric-llm.cpp/tar.gz/refs/tags/v12032.2.0 \
  "$vk/server-src.tgz" df7fa92741dfa4c65e14bb13e2fdf20b52df587e3d6a25e0a8221a7e1a75d66b
tar xzf "$vk/server-src.tgz" -C "$vk/server-src" --strip-components=1
cmake -S "$vk/server-src" -B "$vk/server-build" \
  -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
  -DCMAKE_C_COMPILER=aarch64-linux-gnu-gcc -DCMAKE_CXX_COMPILER=aarch64-linux-gnu-g++ \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O2 -DNDEBUG" \
  -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DBUILD_SHARED_LIBS=ON -DGGML_BACKEND_DL=ON \
  -DGGML_NATIVE=OFF -DGGML_CPU_ARM_ARCH=armv8-a -DGGML_OPENMP=OFF -DGGML_RPC=OFF \
  -DGGML_LLAMAFILE=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_APP=OFF
cmake --build "$vk/server-build" --target llama-server --parallel 4
download https://registry.npmjs.org/@qvac/fabric-linux-arm64/-/fabric-linux-arm64-0.34.0.tgz \
  "$vk/fabric.tgz" 1980a637596d44bc26669c88bf8cf4821528fe03623633d2de2b800dcbe275e9
backends=package/prebuilds/linux-arm64/qvac__fabric-linux-arm64
tar xzf "$vk/fabric.tgz" -C "$vk" "$backends/libqvac-ggml-vulkan.so" "$backends/libqvac-ggml-cpu-armv8.0_1.so"
download https://deb.debian.org/debian/pool/main/v/vulkan-loader/libvulkan1_1.4.309.0-1_arm64.deb \
  "$vk/loader.deb" f5f576d8b9e5703702a9f3254c8c5d130bef17da9db4aecd46ba86cec7a08930
ar -p "$vk/loader.deb" data.tar.xz | tar -xJOf - ./usr/lib/aarch64-linux-gnu/libvulkan.so.1.4.309 > "$vk/server-bundle/libvulkan.so.1"
for lib in "$vk"/server-build/bin/*.so; do
  soname=$(aarch64-linux-gnu-readelf -d "$lib" | sed -n 's/.*(SONAME).*\[\(.*\)\]/\1/p')
  ln -sf "$lib" "$vk/server-bundle/${soname:-${lib##*/}}"
done
for lib in libstdc++.so.6 libgcc_s.so.1; do
  ln -sf "$(aarch64-linux-gnu-g++ -print-file-name="$lib")" "$vk/server-bundle/$lib"
done
ln -sf "$vk/server-build/bin/llama-server" "$vk/server-bundle/llama-server"
for lib in libqvac-ggml-vulkan.so libqvac-ggml-cpu-armv8.0_1.so; do
  ln -sf "$vk/$backends/$lib" "$vk/server-bundle/$lib"
done
COPYFILE_DISABLE=1 tar --no-xattrs -chzf "$work/site/llama-server-vulkan.tgz.part" -C "$vk/server-bundle" .
mv "$work/site/llama-server-vulkan.tgz.part" "$work/site/llama-server-vulkan.tgz"
download https://github.com/pithings/unkernel/releases/download/v0.2.0-261128-df6d726/debian.erofs \
  "$work/site/vk-debian.erofs" 220c005af53267f26ab23afe540ca1ae8416463012f9ed1b7de2d19f0e055ab9

cp "$work/site/llama-server" "$work/site/llama-server-vulkan.tgz" "$work/site/vk-debian.erofs" runtime/
cp "$work/package/dist/web.mjs" "$work/package/dist/unkernel.wasm" "$work/package/dist/kwvk-naga.wasm" runtime/sdk/
for name in core.mjs vk-host.mjs vk-shader.mjs; do
  cp "$work/package/dist/_chunks/$name" runtime/sdk/_chunks/
done
