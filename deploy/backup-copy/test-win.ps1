# 깃허브의 윈도우에서 도는 시험(.github/workflows/backup-copy.yml). 지어낸 자료와 그때만 있는 PC에서만 쓴다. 서버와 다른 PC를 한 PC가 함께 맡는다
$ErrorActionPreference = 'Stop'; $fail = 0
function Ok([bool]$v, [string]$n) { if ($v) { Write-Host "ok  $n" } else { Write-Host "NG  $n"; $script:fail++ } }
if (-not $env:GITHUB_ACTIONS) { throw '깃허브 시험에서만 돌린다' }
Write-Host "PowerShell $($PSVersionTable.PSVersion)"
$kit = 'C:\t\kit'; $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"; $ip = (Get-NetIPConfiguration | Where-Object IPv4DefaultGateway | Select-Object -First 1).IPv4Address.IPAddress
function Kit([string]$f) { $ErrorActionPreference = 'Continue'; $o = & $ps -NoProfile -ExecutionPolicy Bypass -File "$kit\$f.ps1" @args 2>&1; $script:rc = $LASTEXITCODE; $ErrorActionPreference = 'Stop'; $o | ForEach-Object { Write-Host "    $_" }; "$o" }
# 서버 자료 대신 지어낸 것을 모으는 가짜 collect.ps1
[IO.File]::WriteAllText("$kit\collect.ps1", @'
param([string]$Mode, [switch]$NoAsk, [string]$Out)
if (Test-Path C:\t\break) { Write-Host '[멈춤] 일부러 낸 고장'; exit 1 }
$d = "$Out\trial-" + (Get-Date -Format yyyyMMdd-HHmmss); [void](New-Item -ItemType Directory -Force $d)
foreach ($n in 'db.sql','synapse.tar','xampp.tar','info.json') { $b = New-Object byte[] 5MB; (New-Object Random).NextBytes($b); [IO.File]::WriteAllBytes("$d\$n", $b) }
[IO.File]::WriteAllText("$d\counts.tsv", "a`t3`nb`t4`n")
$s = Get-ChildItem $d -File | ForEach-Object { (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() + '  ' + $_.Name }; [IO.File]::WriteAllText("$d\SHA256SUMS", ($s -join "`n") + "`n")
'@, (New-Object Text.UTF8Encoding $true))
foreach ($f in 'server.ps1', 'office.ps1') { $e = $null; [void][Management.Automation.Language.Parser]::ParseFile("$kit\$f", [ref]$null, [ref]$e); Ok (-not $e) "문법 $f" }

[void](Kit office on -Key C:\t\kkb-key.txt -Server $ip); Ok ($rc -eq 0) '다른 PC 켜기'
$j = "$([Environment]::GetFolderPath('Desktop'))\to-server.json"; Ok (Test-Path $j) '서버로 옮길 파일'
$c = Get-Content $j -Raw | ConvertFrom-Json; Move-Item $j "$kit\to-server.json"
$acl = (Get-Acl C:\kkb-vault\keep).Access | ForEach-Object { $_.IdentityReference.Value }; Ok (-not ($acl -match 'kkbcopy|Users|Everyone')) "보관 폴더는 관리자와 SYSTEM만: $($acl -join ', ')"
# 예약 작업 KKB-Take는 10분마다라 시험에서는 재촉한다
$poke = Start-Job { while ($true) { Start-Sleep 5; Start-ScheduledTask KKB-Take } }
$o = Kit server on; Ok ($rc -eq 0) '서버 켜기: 예약 작업으로 만들고 보내고 답까지 받음'
if ($rc) { Get-Content C:\kkb-vault\log.txt -ErrorAction SilentlyContinue | Write-Host; Get-ScheduledTaskInfo KKB-Take | Out-String | Write-Host }
Ok (-not (Test-Path "$kit\to-server.json")) '암호가 든 파일은 지움'
Ok ((Get-Content C:\kkb-copy\config.json -Raw) -notmatch [regex]::Escape($c.pass)) '받는 폴더 암호는 잠가 둠'
Ok (@(Get-ChildItem C:\kkb-copy\work -Force).Count -eq 0) '잠그지 않은 자료가 남지 않음'
Ok (@(Get-ChildItem C:\kkb-vault\keep -Filter *.age).Count -eq 1) '보관한 것 한 벌'
Ok (-not (Get-SmbMapping -ErrorAction SilentlyContinue)) '이어 둔 폴더가 남지 않음'
$o = Kit office check -Key C:\t\kkb-key.txt; Ok ($rc -eq 0 -and $o -match '모두 같음') '정말 풀어 확인'
$o = Kit office open -Key C:\t\kkb-key.txt -To C:\t\opened; Ok ($rc -eq 0 -and @(Get-ChildItem C:\t\opened -Recurse -File).Count -eq 6) '되살리기용으로 풀기'

# 서버가 가진 암호로는 받는 폴더만 열린다
$cred = New-Object Management.Automation.PSCredential $c.user, (ConvertTo-SecureString $c.pass -AsPlainText -Force)
$bad = $false; try { [void](New-SmbMapping -RemotePath "\\$ip\C$" -UserName $c.user -Password $c.pass); $bad = Test-Path "\\$ip\C$\Windows" } catch { }; Ok (-not $bad) '그 계정으로 C$는 열리지 않음'
Get-SmbMapping -ErrorAction SilentlyContinue | Remove-SmbMapping -Force
$in = $false; try { Start-Process cmd.exe '/c exit' -Credential $cred -WorkingDirectory C:\ -Wait -ErrorAction Stop; $in = $true } catch { }; Write-Host "    그 계정으로 이 PC에 로그인: $in"

# 고장: 모으기 실패, 다른 PC가 없음
[IO.File]::WriteAllText('C:\t\break', ''); $o = Kit server run -Now; Ok ($rc -eq 1 -and (Get-Content C:\kkb-copy\state.json -Raw | ConvertFrom-Json).error) '모으기 실패를 적음'; Remove-Item C:\t\break
$st = Get-Content C:\kkb-copy\state.json -Raw | ConvertFrom-Json; Ok ($st.ok -gt 0) '실패해도 앞의 확인 시각은 그대로'
Stop-Job $poke; Remove-SmbShare 'kkb-inbox$' -Force; $o = Kit server run -Now; Ok ($rc -eq 1) '다른 PC가 없으면 멈추고 적음'
$st = Get-Content C:\kkb-copy\state.json -Raw | ConvertFrom-Json; Ok ($st.made -gt $st.ok) '만들었지만 아직 확인 못 받음'
[void](Kit server off); Ok (-not (Get-ScheduledTask KKB-Copy -ErrorAction SilentlyContinue)) '서버 끄기'
[void](Kit office off); Ok (-not (Get-LocalUser kkbcopy -ErrorAction SilentlyContinue) -and (Test-Path C:\kkb-vault\keep\*.age)) '다른 PC 끄기, 보관한 것은 남음'
Write-Host "실패 $fail"; exit $fail
