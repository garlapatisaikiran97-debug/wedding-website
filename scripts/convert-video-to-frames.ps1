param(
    [Parameter(Mandatory = $true)]
    [string]$DesktopVideo,

    [string]$MobileVideo = "",

    [int]$Fps = 24,
    [int]$Cols = 2,
    [int]$Rows = 2,
    [int]$DesktopWidth = 1920,
    [int]$DesktopHeight = 1080,
    [int]$MobileWidth = 1080,
    [int]$MobileHeight = 1920,
    [int]$Quality = 88,
    [ValidateSet("webp", "avif")]
    [string]$Codec = "webp",
    [ValidateSet("spritesheet", "sequence")]
    [string]$Mode = "spritesheet"
)

$ErrorActionPreference = "Stop"
$OutDir = Join-Path $PSScriptRoot "..\public\frames"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if ([string]::IsNullOrWhiteSpace($MobileVideo)) {
    Write-Warning "No -MobileVideo supplied; falling back to -DesktopVideo. For best quality, supply a dedicated 9:16 portrait master."
    $MobileVideo = $DesktopVideo
}

# Export high-res poster frame from desktop master
ffmpeg -y -i $DesktopVideo -vframes 1 -q:v 2 (Join-Path $OutDir "poster.jpg")

function Export-Variant {
    param(
        [string]$SourceVideo,
        [string]$Name,
        [int]$W,
        [int]$H
    )
    $VariantDir = Join-Path $OutDir $Name
    if (Test-Path $VariantDir) { Remove-Item -Recurse -Force $VariantDir }
    New-Item -ItemType Directory -Force -Path $VariantDir | Out-Null

    $ScaleFilter = "fps=$Fps,scale=${W}:${H}:flags=lanczos:force_original_aspect_ratio=increase,crop=${W}:${H}"
    $Ext = $Codec
    $CodecArgs = if ($Codec -eq "avif") {
        @("-c:v", "libaom-av1", "-crf", "26", "-b:v", "0", "-still-picture", "1")
    } else {
        @("-c:v", "libwebp", "-quality", "$Quality", "-compression_level", "4")
    }

    if ($Mode -eq "spritesheet") {
        $Pattern = Join-Path $VariantDir "%03d.$Ext"
        & ffmpeg -y -i $SourceVideo -vf "$ScaleFilter,tile=${Cols}x${Rows}" @CodecArgs $Pattern
    } else {
        $Pattern = Join-Path $VariantDir "frame_%04d.$Ext"
        & ffmpeg -y -i $SourceVideo -vf $ScaleFilter @CodecArgs $Pattern
    }
}

Export-Variant -SourceVideo $DesktopVideo -Name "desktop" -W $DesktopWidth -H $DesktopHeight
Export-Variant -SourceVideo $MobileVideo  -Name "mobile"  -W $MobileWidth  -H $MobileHeight

$DesktopFiles = Get-ChildItem (Join-Path $OutDir "desktop") -Filter "*.$Codec" | Sort-Object Name
$DesktopPaths = @($DesktopFiles | ForEach-Object { "/frames/desktop/$($_.Name)" })
$MobileFiles = Get-ChildItem (Join-Path $OutDir "mobile") -Filter "*.$Codec" | Sort-Object Name
$MobilePaths = @($MobileFiles | ForEach-Object { "/frames/mobile/$($_.Name)" })

if ($Mode -eq "spritesheet") {
    $TotalFrames = $DesktopFiles.Count * $Cols * $Rows
    $Manifest = [ordered]@{
        placeholder = $false
        mode = "spritesheet"
        fps = $Fps
        totalFrames = $TotalFrames
        cols = $Cols
        rows = $Rows
        variants = [ordered]@{
            desktop = [ordered]@{ frameWidth = $DesktopWidth; frameHeight = $DesktopHeight; sheets = $DesktopPaths }
            mobile  = [ordered]@{ frameWidth = $MobileWidth;  frameHeight = $MobileHeight;  sheets = $MobilePaths }
        }
    }
} else {
    $Manifest = [ordered]@{
        placeholder = $false
        mode = "sequence"
        fps = $Fps
        totalFrames = $DesktopFiles.Count
        variants = [ordered]@{
            desktop = [ordered]@{ frameWidth = $DesktopWidth; frameHeight = $DesktopHeight; frames = $DesktopPaths }
            mobile  = [ordered]@{ frameWidth = $MobileWidth;  frameHeight = $MobileHeight;  frames = $MobilePaths }
        }
    }
}

$Manifest | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $OutDir "manifest.json") -Encoding UTF8
@{ fps = $Fps; frames = @() } | ConvertTo-Json | Set-Content (Join-Path $OutDir "hero-skyline.json") -Encoding UTF8
Write-Host "Exported $Mode ($Codec) assets: desktop=${DesktopWidth}x${DesktopHeight}, mobile=${MobileWidth}x${MobileHeight}, totalFrames=$TotalFrames"
