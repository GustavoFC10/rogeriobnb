param(
    [Parameter(Mandatory = $true)][string]$Viagem,
    [switch]$Incremental
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
if ($Viagem -notmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$') { throw "Identificador invalido: $Viagem." }
$folders = foreach ($groupName in @('rogeriozona', 'familia', 'amigos-do-joao', 'mateus')) {
    $candidate = Join-Path $root "viagens/$groupName/$Viagem"
    if (Test-Path -LiteralPath (Join-Path $candidate 'viagem.json') -PathType Leaf) { $candidate }
}
if ($folders.Count -ne 1) { throw "Viagem inexistente ou duplicada: $Viagem." }
$folder = $folders[0]
$source = Join-Path $folder 'capturas'
if (-not (Test-Path -LiteralPath $source -PathType Container)) { throw "Pasta de capturas ainda vazia: $source." }
$sharedPhotos = Join-Path $root 'public/fotos'
$photos = Join-Path $folder 'site/fotos'
$screenshots = Join-Path $folder 'site/capturas'
New-Item -ItemType Directory -Force -Path $photos, $screenshots | Out-Null

$jpeg = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$encoding = [Drawing.Imaging.EncoderParameters]::new(1)

function Save-Jpeg($bitmap, [string]$path, [long]$quality) {
    $setting = [Drawing.Imaging.EncoderParameter]::new([Drawing.Imaging.Encoder]::Quality, $quality)
    $temporary = "$path.$([Guid]::NewGuid().ToString('N')).tmp"
    try {
        $encoding.Param[0] = $setting
        $bitmap.Save($temporary, $jpeg, $encoding)
        Move-Item -LiteralPath $temporary -Destination $path -Force
    } finally {
        $setting.Dispose()
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
    }
}

function Needs-Update([string]$path, [datetime]$sourceTime) {
    if (-not $Incremental) { return $true }
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $true }
    return (Get-Item -LiteralPath $path).LastWriteTimeUtc -lt $sourceTime
}

function Find-PhotoEdge($bitmap, [int]$start, [int]$end, [int]$background, [bool]$isPhoto) {
    $streak = 0
    for ($row = $start; $row -lt $end; $row++) {
        $different = 0
        for ($col = 171; $col -lt 411; $col += 12) {
            $px = $bitmap.GetPixel($col, $row)
            $delta = [Math]::Abs([int]$px.R - $background) + [Math]::Abs([int]$px.G - $background) + [Math]::Abs([int]$px.B - $background)
            if ($delta -gt 26) { $different++ }
        }
        if (($different -ge 5) -eq $isPhoto) {
            $streak++
            if ($streak -eq 8) { return $row - 7 }
        } else {
            $streak = 0
        }
    }
    return $null
}

$files = @(Get-ChildItem -LiteralPath $source -Directory | Where-Object Name -Match '^\d+$' | ForEach-Object {
    $path = Join-Path $_.FullName 'tela_inicial.png'
    if (Test-Path -LiteralPath $path -PathType Leaf) { Get-Item -LiteralPath $path }
})
$processed = 0
foreach ($file in $files) {
    $id = $file.Directory.Name
    $capturePath = Join-Path $file.DirectoryName 'captura.json'
    if ($Incremental -and -not (Test-Path -LiteralPath $capturePath -PathType Leaf)) { continue }
    $metadata = Get-Item -LiteralPath $capturePath
    $screenshotPath = Join-Path $screenshots "$id.jpg"
    $photoPath = Join-Path $photos "$id.jpg"
    $updateScreenshot = Needs-Update $screenshotPath $file.LastWriteTimeUtc
    $photoSourceTime = $file.LastWriteTimeUtc
    if ($metadata.LastWriteTimeUtc -gt $photoSourceTime) { $photoSourceTime = $metadata.LastWriteTimeUtc }
    $updatePhoto = (Needs-Update $photoPath $photoSourceTime) -and -not (Test-Path -LiteralPath (Join-Path $sharedPhotos "$id.jpg") -PathType Leaf)
    if ($updatePhoto) {
        $capture = Get-Content -LiteralPath $capturePath -Raw -Encoding UTF8 | ConvertFrom-Json
        $updatePhoto = $capture.status_http -ge 200 -and $capture.status_http -lt 300
    }
    if (-not ($updateScreenshot -or $updatePhoto)) { continue }

    $bitmap = [Drawing.Bitmap]::new($file.FullName)
    try {
        if ($updateScreenshot) { Save-Jpeg $bitmap $screenshotPath 77 }
        $processed++
        if (-not $updatePhoto) { continue }
        if ($bitmap.Width -ne 1440 -or $bitmap.Height -ne 1000) {
            throw "Dimensoes inesperadas na captura $id."
        }

        $background = [int]$bitmap.GetPixel(20, 155).R
        $hasOverlay = $background -lt 210
        $top = Find-PhotoEdge $bitmap 163 255 $background $true
        if ($null -eq $top) { $top = 174 }
        $bottom = Find-PhotoEdge $bitmap 625 736 $background $false
        if ($null -eq $bottom) { $bottom = 710 }

        $left = 155
        $width = 556
        if ($hasOverlay) {
            $width = 264
            $top += 28
        }
        $height = $bottom - $top - 3
        $crop = [Drawing.Rectangle]::new($left, $top, $width, $height)
        $photo = [Drawing.Bitmap]::new($width, $height)
        $drawing = [Drawing.Graphics]::FromImage($photo)
        $attributes = [Drawing.Imaging.ImageAttributes]::new()
        try {
            if ($hasOverlay) {
                $matrix = [Drawing.Imaging.ColorMatrix]::new()
                $matrix.Matrix00 = $matrix.Matrix11 = $matrix.Matrix22 = 255.0 / $background
                $attributes.SetColorMatrix($matrix)
            }
            $drawing.DrawImage($bitmap, [Drawing.Rectangle]::new(0, 0, $width, $height), $crop.X, $crop.Y, $crop.Width, $crop.Height, [Drawing.GraphicsUnit]::Pixel, $attributes)
            Save-Jpeg $photo $photoPath 86
        } finally {
            $attributes.Dispose()
            $drawing.Dispose()
            $photo.Dispose()
        }
    } finally {
        $bitmap.Dispose()
    }
}

$encoding.Dispose()
Write-Output "$processed capturas processadas."
