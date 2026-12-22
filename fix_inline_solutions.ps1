$path = "src\app\page.tsx"
$lines = Get-Content $path -Encoding utf8

$startIdx = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
  if ($lines[$i] -match 'booklet-grid-2col') {
    $startIdx = $i
    break
  }
}

if ($startIdx -lt 0) {
  Write-Host "booklet-grid-2col bulunamadi."
  exit 0
}

$endIdx = -1
for ($i = $startIdx; $i -lt $lines.Count; $i++) {
  if ($lines[$i] -match '^\s*\);\s*$' -and $i + 1 -lt $lines.Count -and $lines[$i + 1] -match '^\s*\}\s*$') {
    # </div> ve </div> kapanislarindan 2 satir onceki sinir
    $endIdx = $i - 2
    break
  }
}

if ($endIdx -le $startIdx) {
  Write-Host "Bitis siniri bulunamadi. Satir $startIdx civarini kontrol et:"
  $startCheck = [Math]::Max(0, $startIdx - 2)
  $endCheck = [Math]::Min($lines.Count - 1, $startIdx + 65)
  for ($j = $startCheck; $j -le $endCheck; $j++) {
    Write-Host ("{0}: {1}" -f ($j + 1), $lines[$j])
  }
  exit 0
}

$replacement = @(
'          <div className="booklet-grid-2col">'
'            {bookletQuestions.map((q, idx) => ('
'              <div'
'                key={q.id}'
'                className="print-break-avoid border border-slate-300 rounded-md p-2.5 space-y-2"'
'              >'
'                <div>'
'                  <div className="text-[11px] font-bold text-slate-800 mb-1">'
'                    Soru {idx + 1} • {q.subject} {q.topic ? `— ${q.topic}` : ""}'
'                  </div>'
'                  {q.question_url && ('
'                    <img'
'                      src={q.question_url}'
'                      alt={`Soru ${idx + 1}`}'
'                      className={`w-auto max-w-full ${imgMaxClass} object-contain mx-auto`}'
'                    />'
'                  )}'
'                </div>'
''
'                {bookletMode === "solved" && ('
'                  <div className="border-t border-emerald-300 bg-emerald-50/50 rounded p-2">'
'                    <div className="text-[10px] font-bold text-emerald-900 mb-1">'
'                      Çözüm {idx + 1}'
'                    </div>'
'                    {q.note && ('
'                      <p className="text-[10px] text-slate-800 mb-1">{q.note}</p>'
'                    )}'
'                    {q.solution_url ? ('
'                      <img'
'                        src={q.solution_url}'
'                        alt={`Çözüm ${idx + 1}`}'
'                        className={`w-auto max-w-full ${imgMaxClass} object-contain mx-auto`}'
'                      />'
'                    ) : ('
'                      <p className="text-[10px] text-slate-500">Çözüm görseli yok.</p>'
'                    )}'
'                  </div>'
'                )}'
'              </div>'
'            ))}'
'          </div>'
)

$before = if ($startIdx -gt 0) { $lines[0..($startIdx - 1)] } else { @() }
$after = if ($endIdx + 1 -lt $lines.Count) { $lines[($endIdx + 1)..($lines.Count - 1)] } else { @() }

$newLines = $before + $replacement + $after
Set-Content -Path $path -Value $newLines -Encoding utf8
Write-Host "TAMAM: Satir $($startIdx + 1)-$($endIdx + 1) guncellendi."
