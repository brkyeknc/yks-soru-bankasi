$p = "src\app\page.tsx"
$content = Get-Content $p -Raw -Encoding utf8

# 1) Dosya sonundaki fazladan "}" veya bozuk kapanislari temizle
$content = [regex]::Replace($content, '(\r?\n\s*</footer>\s*\r?\n\s*</main>\s*\r?\n\s*\);\s*\r?\n\s*\})[\s\S]*$', "`r`n      </footer>`r`n    </main>`r`n  );`r`n}`r`n")

# 2) Eger </footer> yoksa, en son </main> sonrasini duzgun kapat
if ($content -match '</main>\s*\);\s*\}\s*\r?\n\s*\}') {
  $content = [regex]::Replace($content, '(</main>\s*\);\s*\})\s*\r?\n\s*\}\s*$', '$1')
}

# 3) Satir sonundaki fazla } kontrolu icin son 20 satiri kontrol et
$lines = $content -split "\r?\n"
while ($lines.Count -gt 2 -and $lines[-1].Trim() -eq "" -and $lines[-2].Trim() -eq "}") {
  $lines = $lines[0..($lines.Count - 2)]
}

Set-Content -Path $p -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Son satirlar:"
$lines[([Math]::Max(0, $lines.Count - 8))..($lines.Count - 1)] | ForEach-Object { Write-Host $_ }
