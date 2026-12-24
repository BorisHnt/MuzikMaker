param(
    [string]$Zig = (Join-Path $env:LOCALAPPDATA 'Programs/HAINEUX-Zig/zig-x86_64-windows-0.15.2/zig.exe'),
    [string]$SdkIncludes = (Join-Path $PSScriptRoot 'build/vst3-sdk'),
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'build/vst3/package')
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (!(Test-Path -LiteralPath $Zig -PathType Leaf)) { throw "Zig introuvable. Indiquer son exe avec -Zig." }
    $headers = Join-Path $SdkIncludes 'pluginterfaces'
    if (!(Test-Path -LiteralPath (Join-Path $headers 'vst/ivstaudioprocessor.h'))) {
        New-Item -ItemType Directory -Force $SdkIncludes | Out-Null
        $archive = Join-Path $SdkIncludes 'interfaces.zip'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://codeload.github.com/steinbergmedia/vst3_pluginterfaces/zip/refs/tags/v3.8.0_build_66' -OutFile $archive
        $expected = 'D75D2DE37152AD70F0E9AF92D11E22BD8B01D74FF827C81D5B48E75D1B6F1153'
        if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected) {
            throw 'Empreinte inattendue pour les interfaces Steinberg VST3.'
        }
        $extract = Join-Path $SdkIncludes 'vst3_pluginterfaces-3.8.0_build_66'
        Expand-Archive -LiteralPath $archive -DestinationPath $SdkIncludes -Force
        if (Test-Path -LiteralPath $headers) { throw "Dossier SDK incomplet. Choisir un autre chemin avec -SdkIncludes." }
        Move-Item -LiteralPath $extract -Destination $headers
    }
    $bundle = Join-Path $OutputDirectory 'HAINEUX555 MINI.vst3'
    $arch = Join-Path $bundle 'Contents/x86_64-win'
    $resources = Join-Path $bundle 'Contents/Resources'
    New-Item -ItemType Directory -Force $arch,$resources | Out-Null
    $binary = Join-Path $arch 'HAINEUX555 MINI.vst3'
    $license = Join-Path $headers 'LICENSE.txt'
    Copy-Item -LiteralPath $license -Destination (Join-Path $resources 'Steinberg-VST3-license.txt')
    $common = @('-target','x86_64-windows-gnu','-std=c++17','-O2','-Wall','-Wextra','-Wpedantic','-Isrc',"-I$SdkIncludes")
    $objDir = Join-Path $PSScriptRoot 'build/vst3/obj'
    New-Item -ItemType Directory -Force $objDir | Out-Null
    $linked = Join-Path $objDir 'HAINEUX555 MINI.vst3'
    & $Zig c++ @common -shared -g0 -s src/Vst3Instrument.cpp -o $linked
    if ($LASTEXITCODE) { throw 'Compilation VST3 échouée.' }
    Copy-Item -LiteralPath $linked -Destination $binary
    $test = Join-Path $PSScriptRoot 'build/vst3/vst3_host_test.exe'
    & $Zig c++ @common tests/vst3_host.cpp -o $test
    if ($LASTEXITCODE) { throw 'Compilation du banc hôte échouée.' }
    & $test $binary
    if ($LASTEXITCODE) { throw "Banc hôte VST3 échoué ($LASTEXITCODE)." }
    Write-Output $bundle
} finally {
    Pop-Location
}
