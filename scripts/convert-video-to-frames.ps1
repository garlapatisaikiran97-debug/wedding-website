param(
    [Parameter(Mandatory = $true)]
    [string]$InputVideo,

    [int]$Fps = 24,
    [int]$Cols = 4,
    [int]$Rows = 2,
    [int]$DesktopWidth = 960,
    [int]$DesktopHeight = 540,
    [int]$MobileWidth = 540,
    [int]$MobileHeight = 960,
    [int]$Quality = 82,
    [ValidateSet("spritesheet", "sequence")]
    [string]$Mode = "spritesheet"
)

$ErrorActionPreference = "Stop"
$OutDir = Join-Path $PSScriptRoot "..\public\frames"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Export poster frame
ffmpeg -y -i $InputVideo -vframes 1 -q:v 3 (Join-Path $OutDir "poster.jpg")

function Export-Variant {
    param(
        [string]$Name,
        [int]$W,
        [int]$H
    )
    $VariantDir = Join-Path $OutDir $Name
    if (Test-Path $VariantDir) { Remove-Item -Recurse -Force $VariantDir }
    New-Item -ItemType Directory -Force -Path $VariantDir | Out-Null

    $ScaleFilter = "fps=$Fps,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}"

    if ($Mode -eq "spritesheet") {
        $Pattern = Join-Path $VariantDir "%03d.webp"
        ffmpeg -y -i $InputVideo -vf "$ScaleFilter,tile=${Cols}x${Rows}" -c:v libwebp -quality $Quality -compression_level 4 $Pattern
    } else {
        $Pattern = Join-Path $VariantDir "frame_%04d.webp"
        ffmpeg -y -i $InputVideo -vf $ScaleFilter -c:v libwebp -quality $Quality -compression_level 4 $Pattern
    }
}

Export-Variant -Name "desktop" -W $DesktopWidth -H $DesktopHeight
Export-Variant -Name "mobile" -W $MobileWidth -H $MobileHeight

# Compute total frames from desktop output
$DesktopFiles = Get-ChildItem (Join-Path $OutDir "desktop") -Filter "*.webp" | Sort-Object Name
$DesktopPaths = @($DesktopFiles | ForEach-Object { "/frames/desktop/$($_.Name)" })
$MobileFiles = Get-ChildItem (Join-Path $OutDir "mobile") -Filter "*.webp" | Sort-Object Name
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
Write-Host "Exported $Mode assets to $OutDir and updated manifest.json"
