param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent
$target = New-Item -ItemType Directory -Path $Destination
$www = New-Item -ItemType Directory -Path (Join-Path $target.FullName 'www')
$api = New-Item -ItemType Directory -Path (Join-Path $target.FullName 'api')
foreach ($file in 'index.html','partnership.html','PrivacyPo.html','smart-security.html','corporate.html','deploy/web.config') {
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination $www.FullName
}
$assets = Join-Path $source 'assets'
foreach ($folder in 'css','js','images','fonts','webfonts') {
    $dir = Join-Path $assets $folder
    if (!(Test-Path -LiteralPath $dir)) { continue }
    Get-ChildItem -LiteralPath $dir -Recurse -File | Where-Object {
        $_.Extension -match '^\.(css|js|png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|eot|otf)$'
    } | ForEach-Object {
        $dest = Join-Path $www.FullName $_.FullName.Substring($source.Length + 1)
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
        Copy-Item -LiteralPath $_.FullName -Destination $dest
    }
}
Copy-Item -LiteralPath (Join-Path $source 'server.mjs'),(Join-Path $source 'admin.mjs'),(Join-Path $source 'intelligence.html'),(Join-Path $source 'whatsapp.mjs'),(Join-Path $source 'push.mjs'),(Join-Path $PSScriptRoot 'live.env.example') -Destination $api.FullName



