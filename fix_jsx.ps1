$p = "src\app\page.tsx"
$raw = Get-Content $p -Raw -Encoding utf8

# Fazla/kaymis ");" + "}" sonunu tek duzgun kapanisa cek
$raw = [regex]::Replace($raw, '(\r?\n\s*</footer>\s*\r?\n\s*</main>\s*\r?\n)\s*\);\s*\r?\n\s*\}\s*$', "`r`n      </footer>`r`n    </main>`r`n  );`r`n}`r`n")

# Eger bookletOpen icinde kapanis eksikse veya fazla div varsa son 60 satiri kontrol et
$lines = $raw -split "\r?\n"
$openDivs = 0
$closeDivs = 0
foreach ($l in $lines) {
  $openDivs += ([regex]::Matches($l, '<div\b')).Count
  $closeDivs += ([regex]::Matches($l, '</div>')).Count
}
Write-Host "div acilan: $openDivs | kapanan: $closeDivs"

# 570 civarindaki satirlari goster
$start = [Math]::Max(0, $lines.Count - 12)
for ($i = $start; $i -lt $lines.Count; $i++) {
  Write-Host ("{0}: {1}" -f ($i + 1), $lines[$i])
}

Set-Content -Path $p -Value $raw -Encoding utf8
