<#
지금 서버(윈도우)에서 새 서버로 옮길 자료를 한 폴더에 모은다. 관리자 PowerShell에서 실행한다. 보통은 collect.cmd를 쓴다.
  check   점검만: 크기, 있는 것과 없는 것. 아무것도 바꾸지 않는다
  trial   모으기 연습: 서비스가 도는 채로 모은다
  final   옮기는 날: Apache와 톡 서버를 멈춘 뒤 모은다. 멈춘 채로 둔다 (회원의 새 글이 갈라지지 않게)
  resume  되돌리기: 멈춘 톡 서버와 Apache를 다시 켠다
  -Seal <age 공개 열쇠 파일>  다 모은 뒤 파일 하나로 잠그고 잠그지 않은 폴더는 지운다 (PC 밖에 둘 백업용. trial에서만)
  -Distro <이름>  도커가 든 WSL 배포판.  -NoAsk  DB 비밀번호가 필요하면 묻지 않고 멈춘다
비밀값(열쇠, 비밀번호)은 화면에 내보내지 않는다. 모은 폴더는 관리자만 읽는다. 옮긴 뒤 14일이 지나면 지운다.
#>
param(
    [ValidateSet('', 'check', 'trial', 'final', 'resume')][string]$Mode = 'check',
    [string]$Root = 'C:\xampp', [string]$Site = 'kkakkabatalk.com', [string]$Container = 'kkakkabatalk-synapse-test',
    [string]$Out = 'C:\kkb-move', [string]$Docker = '', [string]$DbUser = 'root', [int]$DbPort = 3306, [string]$Seal = '', [string]$Distro = 'Ubuntu-24.04', [switch]$NoAsk, [string]$TestStop = ''
)
if ($Mode -eq '') { $Mode = 'check' }
if ($Seal -and -not (Test-Path $Seal)) { Write-Host "[멈춤] 잠그는 열쇠 파일이 없습니다: $Seal" -ForegroundColor Red; exit 1 }
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8; $OutputEncoding = New-Object Text.UTF8Encoding $false
$Win = $env:OS -eq 'Windows_NT'; $utf8 = New-Object Text.UTF8Encoding $false
function Stop-Here([string]$m) { Write-Host "`n[멈춤] $m" -ForegroundColor Red; exit 1 }
function Say([string]$m) { Write-Host "$(Get-Date -Format HH:mm:ss) $m" }
function Join([string]$a, [string]$b) { [IO.Path]::Combine($a, $b) }
function Bin([string]$rel, [string]$name) { $p = Join $Root $rel; if (Test-Path $p) { $p } else { $c = Get-Command $name -ErrorAction SilentlyContinue; if ($c) { $c.Source } else { Stop-Here "$name 을 찾지 못했습니다" } } }
# 바깥 프로그램. 실패하면 멈춘다. 화면에 내보내지 않는다
function Run([string]$exe, [string[]]$a) { $ErrorActionPreference = 'Continue'; $r = & $exe @a 2>&1; $code = $LASTEXITCODE; $ErrorActionPreference = 'Stop'; if ($code -ne 0) { Stop-Here "$([IO.Path]::GetFileName($exe)) $($a[0]) 실패($code): $(($r | Select-Object -Last 2) -join ' ')" }; ($r | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] }) -join "`n" }

if ($Win -and -not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Stop-Here '관리자 권한으로 다시 실행해 주세요.' }
# 도커: 윈도우에 바로 있거나 WSL 안에 있다
$viaWsl = $false
if ($Docker -eq '') { if (Get-Command docker -ErrorAction SilentlyContinue) { $Docker = 'docker' } elseif (Get-Command wsl -ErrorAction SilentlyContinue) { $Docker = 'wsl'; $viaWsl = $true } else { Stop-Here '도커를 찾지 못했습니다' } }
function Dk([string[]]$a) { if ($viaWsl) { Run 'wsl' (@('-d', $Distro, '-u', 'root', '-e', 'docker') + $a) } else { Run $Docker $a } }
function DkPath([string]$p) { if ($viaWsl) { (Run 'wsl' @('-d', $Distro, '-e', 'wslpath', '-a', ($p -replace '\\', '/'))).Trim() } else { $p } }

$side = "kkb-move-side-$PID"; $sideOn = $false; $done = $false
$stateFile = Join $Out 'stopped.json'
function Apache-Service { if ($Win) { Get-CimInstance Win32_Service | Where-Object { $_.PathName -like '*httpd.exe*' -and $_.StartMode -ne 'Disabled' } | Select-Object -First 1 } }

if ($Mode -eq 'resume') {
    Say '톡 서버 켜기'; [void](Dk @('update', '--restart', 'unless-stopped', $Container)); [void](Dk @('start', $Container))
    Say 'Apache 켜기'; $s = Apache-Service
    if ($s) { Set-Service $s.Name -StartupType Automatic; Start-Service $s.Name } elseif ($Win) { Start-Process (Join $Root 'apache\bin\httpd.exe') -WindowStyle Hidden } elseif ($TestStop) { & $TestStop start }
    Remove-Item $stateFile -ErrorAction SilentlyContinue
    Say '옛 서버를 다시 켰습니다. 휴대폰에서 톡이 열리는지 확인하고, 주소(DNS)를 옛 서버로 되돌려 주세요.'; exit 0
}

$php = Bin 'php\php.exe' 'php'; $dump = Bin 'mysql\bin\mysqldump.exe' 'mariadb-dump'; $my = Bin 'mysql\bin\mysql.exe' 'mariadb'
$web = Join $Root "htdocs/$Site"; $talkCfg = Join $Root 'talk-api-config.php'; $shopCfg = Join $Root 'kg-api/config.php'
foreach ($f in $web, $talkCfg, $shopCfg) { if (-not (Test-Path $f)) { Stop-Here "없습니다: $f" } }

# 옮길 것: 앱 화면, 설정 두 개, 그리고 뿌리에 있는 kg-*, kkb-*, talk-* 폴더 (새 기능이 폴더를 더해도 따라간다). 백업 폴더는 뺀다
# 윈도우 PowerShell 5.1은 바깥 프로그램에 넘기는 글 속의 큰따옴표를 지운다. php -r에는 홑따옴표만 쓴다
$skip = 'dbtest|backup|백업|rollback|\.bak|trial|연습|kg-guard$'
$items = @("htdocs/$Site", 'talk-api-config.php') + @(Get-ChildItem $Root -Directory | Where-Object { $_.Name -match '^(kg|kkb|talk)-' -and $_.Name -notmatch $skip } | ForEach-Object Name | Sort-Object)
foreach ($m in 'kg-api', 'talk-handles', 'talk-push', 'kkb-uploads') { if ($items -notcontains $m) { Write-Host "확인 필요: $m 폴더가 없습니다" -ForegroundColor Yellow } }
$left = @(Get-ChildItem $Root -Directory | Where-Object { $_.Name -match '^(kg|kkb|talk)-' -and $items -notcontains $_.Name } | ForEach-Object Name)

# DB 이름과 접속. root 비밀번호가 있으면 한 번 묻고, 임시 파일은 끝나면 지운다
$db = Run $php @('-r', 'preg_match(''/dbname=(\w+)/'', (require $argv[1])[''KG_DB_DSN''], $m); echo $m[1] ?? '''';', $shopCfg)
if ($db -notmatch '^\w+$') { Stop-Here '쇼핑 설정에서 DB 이름을 읽지 못했습니다' }
$tmp = Join ([IO.Path]::GetTempPath()) ('kkb' + [Guid]::NewGuid().ToString('N')); [void](New-Item -ItemType Directory $tmp)
if ($Win) { [void](Run 'icacls' @($tmp, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F')) }
$cnf = Join $tmp 'my.cnf'
function Try-Db([string]$pw) { [IO.File]::WriteAllText($cnf, "[client]`nhost=127.0.0.1`nport=$DbPort`nuser=$DbUser`npassword=`"$($pw -replace '(["\\])', '\$1')`"`n", $utf8); $ErrorActionPreference = 'Continue'; & $my "--defaults-extra-file=$cnf" -N -e 'SELECT 1' 2>$null | Out-Null; $LASTEXITCODE -eq 0 }
function Sql([string]$q) { Run $my @("--defaults-extra-file=$cnf", '--default-character-set=utf8mb4', '-N', '-e', $q, $db) }
try {
    if (-not (Try-Db ([string]$env:MALL_DB_ROOT_PASS))) {
        if ($NoAsk) { Stop-Here "MariaDB $DbUser 비밀번호가 필요합니다. 묻지 않기로 해서 멈춥니다. 바꾼 것은 없습니다." }
        $sec = Read-Host "MariaDB $DbUser 비밀번호" -AsSecureString
        if (-not (Try-Db ([Net.NetworkCredential]::new('', $sec).Password))) { Stop-Here 'MariaDB에 들어가지 못했습니다. 바꾼 것은 없습니다.' }
    }
    $ins = (Dk @('inspect', $Container)) | ConvertFrom-Json; if ($ins -is [array]) { $ins = $ins[0] }
    $image = $ins.Image; # 이름(latest)은 다른 판을 가리킬 수 있어 지금 도는 그 판의 번호를 쓴다
    $pyPath = @($ins.Config.Env | Where-Object { $_ -like 'PYTHONPATH=*' } | ForEach-Object { $_.Substring(11) })[0]; $mounts = @($ins.Mounts | ForEach-Object Destination)
    if ($mounts -notcontains '/data') { Stop-Here "톡 서버의 자료 자리가 /data가 아닙니다: $($mounts -join ', ')" }
    # 멈춘 뒤에도 쓸 수 있게 톡 서버의 자료를 곁그릇에서 읽는다. SQLite는 도는 중에도 온전한 사본을 만드는 방법(backup)을 쓴다
    $py = @'
import os, sqlite3, sys, tarfile, json, yaml
c = yaml.safe_load(open("/data/homeserver.yaml", encoding="utf-8")); d = c["database"]
if d["name"] != "sqlite3": sys.exit("NOT_SQLITE")
src = d["args"]["database"]
if sys.argv[1] == "size":
    n = b = 0
    for r, _, fs in os.walk("/data"):
        for f in fs:
            try: b += os.path.getsize(os.path.join(r, f)); n += 1
            except OSError: pass
    print(json.dumps({"files": n, "mb": b // 1048576, "dbmb": os.path.getsize(src) // 1048576, "key": os.path.isfile(c["signing_key_path"]), "keyIn": c["signing_key_path"].startswith("/data/"), "media": c.get("media_store_path"), "modules": [m["module"] for m in c.get("modules", [])], "login": [p["idp_id"] for p in c.get("oidc_providers", [])], "name": c["server_name"]})); sys.exit()
a, b = sqlite3.connect(src), sqlite3.connect("/tmp/homeserver.db")
a.backup(b); assert b.execute("pragma quick_check").fetchone()[0] == "ok"; b.close()
media = c["media_store_path"]; base = os.path.basename(src)
def keep(t):
    p = t.name.lstrip("./")
    if p.startswith(base) or p.endswith((".log", ".pid")) or ".log." in p or p.startswith("media_store/url_cache"): return None
    return t if t.isfile() or t.isdir() else None
with tarfile.open("/tmp/synapse.tar", "w") as t:
    t.add("/data", arcname=".", filter=keep); t.add("/tmp/homeserver.db", arcname="homeserver.db")
    for extra in sys.argv[2:]:
        if not extra.startswith("/data") and os.path.isdir(extra): t.add(extra, arcname="modules" if os.path.isfile(extra + "/kkb_gate.py") else "extra" + extra, filter=keep)
'@
    [IO.File]::WriteAllText((Join $tmp 'move.py'), $py.Replace("`r`n", "`n"), $utf8)
    function Side([string[]]$a, [string]$get) {
        $n = $side; $from = if ($Mode -eq 'final') { $Container } else { "${Container}:ro" } # 도는 동안에는 읽기만 되게 붙인다
        $script:sideOn = $true; [void](Dk (@('create', '--name', $n, '--network', 'none', '--user', '0:0', '--volumes-from', $from, '--entrypoint', 'python', $image, '/tmp/move.py') + $a))
        [void](Dk @('cp', (DkPath (Join $tmp 'move.py')), "${n}:/tmp/move.py")); $r = Dk @('start', '-a', $n)
        if ($get) { [void](Dk @('cp', "${n}:/tmp/synapse.tar", (DkPath $get))) }; [void](Dk @('rm', '-f', $n)); $script:sideOn = $false; $r
    }
    $syn = (Side @('size') '') | ConvertFrom-Json
    if (-not $syn.key -or -not $syn.keyIn) { Stop-Here '톡 서버의 서명 열쇠를 /data 안에서 찾지 못했습니다. 이 열쇠 없이는 옮길 수 없습니다.' }

    $size = 0; foreach ($i in $items) { $p = Join $Root $i; $one = (Get-ChildItem $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum; $size += $one; Write-Host ('  {0,-34} {1,8:N0} MB' -f $i, ($one / 1MB)) }
    $dbmb = [int](Sql "SELECT CEIL(SUM(data_length+index_length)/1048576) FROM information_schema.tables WHERE table_schema='$db'")
    Write-Host ('  {0,-34} {1,8:N0} MB' -f "쇼핑 DB $db", $dbmb); Write-Host ('  {0,-34} {1,8:N0} MB (대화 DB {2} MB, 로그인 {3})' -f "톡 서버 $($syn.name)", $syn.mb, $syn.dbmb, ($syn.login -join ' '))
    $need = [int]($size / 1MB + $dbmb + $syn.mb * 1.5 + 500); $drive = (Get-Item $Root).PSDrive; $free = [int]($drive.Free / 1MB)
    Write-Host "  모으는 데 필요 $need MB, 남은 자리 $free MB. 옮기지 않는 폴더: $(if ($left) { $left -join ', ' } else { '없음' })"
    # 인증서: 이 사이트의 HTTPS 설정이 가리키는 파일
    $vh = Get-ChildItem (Join $Root 'apache/conf') -Recurse -Include *.conf -ErrorAction SilentlyContinue | Where-Object { (Get-Content $_.FullName -Raw) -match "(?im)^\s*ServerName\s+`"?(https://)?$([regex]::Escape($Site))" }
    $crt = $key = ''; foreach ($v in $vh) { foreach ($b in [regex]::Matches((Get-Content $v.FullName -Raw), '(?is)<VirtualHost[^>]*:443[^>]*>.*?</VirtualHost>')) { if ($b.Value -match "(?im)^\s*ServerName\s+`"?(https://)?$([regex]::Escape($Site))") { if ($b.Value -match '(?im)^\s*SSLCertificateFile\s+"?([^"\r\n]+)') { $crt = $Matches[1].Trim() }; if ($b.Value -match '(?im)^\s*SSLCertificateKeyFile\s+"?([^"\r\n]+)') { $key = $Matches[1].Trim() } } } }
    $full = { param($p) if ($p -and -not [IO.Path]::IsPathRooted($p)) { Join (Join $Root 'apache') $p } else { $p } }; $crt = & $full $crt; $key = & $full $key
    $haveCert = $crt -and $key -and (Test-Path $crt) -and (Test-Path $key); Write-Host "  인증서: $(if ($haveCert) { '있음' } else { '찾지 못함 (새 서버에서 임시 인증서로 시작)' })"
    if ($free -lt $need) { Stop-Here '디스크 자리가 모자랍니다. 바꾼 것은 없습니다.' }
    if ($Mode -eq 'check') { Say '점검 끝. 바꾼 것은 없습니다.'; exit 0 }

    $to = Join $Out ("$Mode-" + (Get-Date -Format yyyyMMdd-HHmmss)); [void](New-Item -ItemType Directory -Force $to)
    if ($Win) { [void](Run 'icacls' @($Out, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F')) }
    $t0 = Get-Date
    if ($Mode -eq 'final') {
        Say 'Apache와 톡 서버 멈추기 (지금부터 앱이 열리지 않습니다)'
        [IO.File]::WriteAllText($stateFile, "{`"at`":`"$(Get-Date -Format s)`"}", $utf8)
        $s = Apache-Service
        if ($s) { Stop-Service $s.Name -Force; Set-Service $s.Name -StartupType Manual } elseif ($Win) { Get-Process httpd -ErrorAction SilentlyContinue | Stop-Process -Force } elseif ($TestStop) { & $TestStop stop }
        [void](Dk @('update', '--restart', 'no', $Container)); [void](Dk @('stop', '-t', '60', $Container))
    }
    Say '쇼핑 DB'; $sqlFile = Join $to 'db.sql'
    [void](Run $dump @("--defaults-extra-file=$cnf", '--single-transaction', '--quick', '--routines', '--triggers', '--events', '--hex-blob', '--default-character-set=utf8mb4', "--result-file=$sqlFile", $db))
    if ((Get-Content $sqlFile -Tail 3) -join '' -notmatch 'Dump completed') { Stop-Here 'DB 사본이 끝까지 만들어지지 않았습니다' }
    $tables = (Sql "SELECT table_name FROM information_schema.tables WHERE table_schema='$db' AND table_type='BASE TABLE'") -split "`n" | ForEach-Object Trim | Where-Object { $_ }
    # 연습(trial)은 도는 중이라 사본을 뜬 뒤 줄 수가 달라질 수 있다. 사본 안의 줄을 센다는 뜻으로 final에서만 똑같아야 한다
    $q = ($tables | ForEach-Object { "SELECT '$_', COUNT(*) FROM ``$_``" }) -join ' UNION ALL '
    [IO.File]::WriteAllText((Join $tmp 'q.sql'), $q, $utf8); $cnt = Run $my @("--defaults-extra-file=$cnf", '-N', '-e', "source $((Join $tmp 'q.sql') -replace '\\', '/')", $db)
    [IO.File]::WriteAllText((Join $to 'counts.tsv'), (($cnt -replace "`r", '') + "`n"), $utf8)
    Say '톡 서버 (대화, 사진, 열쇠)'; [void](Side (@('go') + $mounts) (Join $to 'synapse.tar'))
    Say '앱 화면, 설정, 올린 파일'; $list = Join $tmp 'items.txt'; [IO.File]::WriteAllText($list, ($items -join "`n") + "`n", $utf8)
    $tar = if ($Win) { Join $env:SystemRoot 'System32\tar.exe' } else { 'tar' }
    [void](Run $tar @('-cf', (Join $to 'xampp.tar'), '-C', $Root, '-T', $list))
    if ($haveCert) {
        $text = Get-Content $crt -Raw; $chain = ''; foreach ($v in $vh) { if ((Get-Content $v.FullName -Raw) -match '(?im)^\s*SSLCertificateChainFile\s+"?([^"\r\n]+)') { $x = & $full $Matches[1].Trim(); if (Test-Path $x) { $chain = Get-Content $x -Raw } } }
        [IO.File]::WriteAllText((Join $to 'fullchain.pem'), (($text.TrimEnd() + "`n" + $chain) -replace "`r", ''), $utf8); Copy-Item $key (Join $to 'key.pem')
    }
    $ini = Join $Root 'php/php.ini'; $phpArgs = if (Test-Path $ini) { @('-c', $ini) } else { @() }
    $info = [ordered]@{ made = (Get-Date -Format s); mode = $Mode; root = ($Root -replace '\\', '/'); site = $Site; synapseImage = $image; pythonpath = "$pyPath"; tables = $tables.Count
        sql_mode = (Sql 'SELECT @@GLOBAL.sql_mode').Trim(); db = (Sql 'SELECT VERSION()').Trim()
        php = (Run $php ($phpArgs + @('-r', '$o=[]; foreach ([''memory_limit'',''post_max_size'',''upload_max_filesize'',''max_execution_time'',''date.timezone'',''allow_url_fopen'',''disable_functions''] as $k) $o[$k]=(string) ini_get($k); $o[''version'']=PHP_VERSION; echo json_encode($o);')) | ConvertFrom-Json)
        tasks = @(if ($Win) { Get-ScheduledTask | Where-Object { $_.TaskName -match 'KKB|kkb|까까바|synapse' } | ForEach-Object { "$($_.TaskName): $($_.State)" } }) }
    [IO.File]::WriteAllText((Join $to 'info.json'), ($info | ConvertTo-Json -Depth 4), $utf8)
    $sum = Get-ChildItem $to -File | Where-Object Name -ne 'SHA256SUMS' | ForEach-Object { (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() + '  ' + $_.Name }
    [IO.File]::WriteAllText((Join $to 'SHA256SUMS'), ($sum -join "`n") + "`n", $utf8)
    $mb = [int]((Get-ChildItem $to -File | Measure-Object Length -Sum).Sum / 1MB)
    Say "모으기 끝: $to ($mb MB, $([int]((Get-Date) - $t0).TotalSeconds)초)"
    if ($Seal -and $Mode -eq 'trial') {
        $age = Join $PSScriptRoot 'age.exe'; if (-not (Test-Path $age)) { $age = Bin 'age.exe' 'age' }
        [void](Run $tar @('-cf', "$to.tar", '-C', $Out, (Split-Path $to -Leaf))); [void](Run $age @('-R', $Seal, '-o', "$to.tar.age", "$to.tar"))
        Remove-Item "$to.tar"; Remove-Item $to -Recurse -Force; Say "잠근 백업: $to.tar.age"; exit 0
    }
    Write-Host "보내기:  scp -r `"$to`" root@새서버주소:/root/"
    $done = $true
    if ($Mode -eq 'final') { Write-Host '옛 서버는 멈춘 채입니다. 되돌리려면: collect.cmd resume' -ForegroundColor Yellow }
}
finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    if ($sideOn) { $ErrorActionPreference = 'Continue'; if ($viaWsl) { wsl -d $Distro -u root -e docker rm -f $side 2>&1 | Out-Null } else { & $Docker rm -f $side 2>&1 | Out-Null } }
    if ($Mode -eq 'final' -and -not $done -and (Test-Path $stateFile)) { Write-Host "`n끝까지 모으지 못했고 옛 서버는 멈춘 채입니다. 앱을 다시 열려면: collect.cmd resume" -ForegroundColor Yellow }
}
