# Run in a fresh PowerShell process from the repository root.
$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or -not (Test-Path -LiteralPath 'src-tauri/tauri.conf.json')) {
    throw 'Run with PowerShell 7 from the StratiGraph workspace on Windows.'
}
$root = (Get-Location).Path
$homePath = [Environment]::GetFolderPath('UserProfile')
$flags = @("--remap-path-prefix=$homePath=/build/user", "--remap-path-prefix=$root=/build/stratigraph")
$env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]31
function Test-ReleasePaths([string] $File) {
    $bytes = [IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $File).Path)
    foreach ($encoding in @([Text.Encoding]::Latin1, [Text.Encoding]::Unicode)) {
        foreach ($offset in 0,1) {
            $text = $encoding.GetString($bytes, $offset, $bytes.Length - $offset).Replace('/', '\')
            foreach ($path in $homePath, $root) {
                if ($text.Contains($path, [StringComparison]::OrdinalIgnoreCase)) {
                    throw "Local build path in $File"
                }
            }
        }
    }
    Get-FileHash -Algorithm SHA256 -LiteralPath $File
}
# Native dependencies also embed __FILE__. Use a temporary user-session
# alias for the existing cache. Refuse to reuse an occupied drive letter.
$cache = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $homePath '.cargo' }
if (Get-PSDrive -Name R -ErrorAction SilentlyContinue) { throw 'Release build needs an unused R: drive' }
subst.exe R: $cache
if ($LASTEXITCODE) { throw 'Could not alias the Cargo cache' }
try {
    $env:CARGO_HOME = 'R:\'
    cargo build --locked --release -p strata --bin strata
    if ($LASTEXITCODE) { throw 'CLI build failed' }
    Test-ReleasePaths 'target/release/strata.exe'
    npm run tauri build -- --no-bundle
    if ($LASTEXITCODE) { throw 'Desktop build failed' }
    Test-ReleasePaths 'target/release/stratigraph.exe'
    npm run tauri bundle -- --bundles nsis
    if ($LASTEXITCODE) { throw 'NSIS packaging failed' }
    Test-ReleasePaths 'target/release/stratigraph.exe'
    Get-ChildItem -LiteralPath 'target/release/bundle/nsis' -Filter '*-setup.exe' | Get-FileHash -Algorithm SHA256
} finally {
    subst.exe R: /D
}
