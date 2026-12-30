# Builds the model runner (llama.cpp) for Windows: one file that needs nothing but Windows itself. The same version as build-runner.sh.
$ErrorActionPreference = "Stop"
$Commit = "fb64e154a6a6a0615c3520a5c24559a80794fd2d"
$Out = Join-Path $PSScriptRoot "../runs/deploy/runner/win32-x64"; $Work = "$env:SystemDrive/sfmc-llama" # not in the user folder: the compiler writes this path into the file
function Run { & $args[0] $args[1..($args.Length - 1)]; if ($LASTEXITCODE -ne 0) { throw "$($args[0]) failed" } }
if (!(Test-Path "$Work/.git")) { Run git clone -q --filter=blob:none --no-checkout https://github.com/ggml-org/llama.cpp.git $Work }
Run git -C $Work checkout -q $Commit
Run cmake -S $Work -B "$Work/standalone" -A x64 -DBUILD_SHARED_LIBS=OFF -DCMAKE_POLICY_DEFAULT_CMP0091=NEW -DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded `
  -DLLAMA_OPENSSL=OFF -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=ON -DGGML_OPENMP=OFF `
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_APP=OFF -DLLAMA_BUILD_SERVER=ON -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_IS_DEV=OFF
Run cmake --build "$Work/standalone" --config Release --target llama-server --parallel 4
New-Item -ItemType Directory -Force $Out | Out-Null
$Exe = Get-ChildItem "$Work/standalone" -Recurse -Filter llama-server.exe | Select-Object -First 1
Copy-Item $Exe.FullName "$Out/llama-server.exe"; Copy-Item "$Work/LICENSE" "$Out/LICENSE"
Run "$Out/llama-server.exe" --version
