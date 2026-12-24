param([string]$Zig = (Join-Path $env:LOCALAPPDATA 'Programs/HAINEUX-Zig/zig-x86_64-windows-0.15.2/zig.exe'))
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    New-Item -ItemType Directory -Force build | Out-Null
    & $Zig c++ -std=c++17 -O2 -Wall -Wextra -Wpedantic -Isrc tests/main.cpp -o build/haineux_mini_tests.exe
    if ($LASTEXITCODE -ne 0) { throw 'Compilation failed' }
    & ./build/haineux_mini_tests.exe
    if ($LASTEXITCODE -ne 0) { throw "Core tests failed ($LASTEXITCODE)" }
    & $Zig rc /fo build/Faceplate.res src/Faceplate.rc
    if ($LASTEXITCODE -ne 0) { throw 'Faceplate resource compilation failed' }
    & $Zig c++ -std=c++17 -O2 -Wall -Wextra -Wpedantic -Isrc '-Wl,--subsystem,windows' src/Standalone.cpp build/Faceplate.res -lole32 -lavrt -lgdi32 -luser32 -o build/HAINEUX555mini.exe
    if ($LASTEXITCODE -ne 0) { throw 'Standalone compilation failed' }
} finally { Pop-Location }

