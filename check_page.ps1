$p = "src\app\page.tsx"
$lines = Get-Content $p -Encoding utf8

$m = Select-String -Path $p -Pattern "booklet-grid-2col|bookletOpen|<section|<article|<form"
$m | Select-Object -First 25 | ForEach-Object { "{0}: {1}" -f $_.LineNumber, $_.Line.Trim() }
