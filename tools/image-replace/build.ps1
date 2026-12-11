[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'dist'),
    [switch]$Verify
)

$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path -LiteralPath $compiler)) {
    throw '.NET Framework 4.x C# compiler is required.'
}

$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Push-Location -LiteralPath $PSScriptRoot
try {
    $app = Join-Path $destination 'ImageReplace.exe'
    $coreSources = @('.\Batch.cs', '.\PrintResolution.cs', '.\SearchQuery.cs')
    $appSources = @('.\Program.cs', '.\ThumbnailView.cs', '.\ResultListView.cs') + $coreSources
    $references = @('/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll')
    $appOptions = @('/nologo', '/codepage:65001', '/optimize+', '/target:winexe', "/out:$app") + $references + $appSources
    & $compiler @appOptions
    if ($LASTEXITCODE -ne 0) {
        throw 'Application compilation failed.'
    }
    Write-Output $app

    if ($Verify) {
        $checks = Join-Path $destination 'Verify.exe'
        $checkOptions = @('/nologo', '/codepage:65001', '/target:exe', "/out:$checks",
            '/main:WhiteImageReplace.Verify', '.\Verify.cs') + $references + $appSources
        & $compiler @checkOptions
        if ($LASTEXITCODE -ne 0) {
            throw 'Verification compilation failed.'
        }
        & $checks $destination
        if ($LASTEXITCODE -ne 0) {
            throw 'Verification failed.'
        }
    }
}
finally {
    Pop-Location
}
