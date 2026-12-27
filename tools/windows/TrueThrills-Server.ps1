# Windows PowerShell 5.1 / PowerShell 7. Run from the extracted source folder.
[CmdletBinding()]
param(
 [ValidateSet('Update','Status','Backup','Telegram','Drive')][string]$Action='Status',
 [string]$Server='',
 [string]$KeyPath='',
 [string]$Branch='design/six-screens',
 [string]$ExpectedCommit='',
 [string]$BackupDirectory="$env:USERPROFILE\Documents\TrueThrills-Backups",
 # -Action Drive -Disconnect — забыть ключ Google и пароль копии на сервере.
 [switch]$Disconnect
)
$ErrorActionPreference='Stop'
# Адреса сервера и пути к ключу SSH здесь нет намеренно: репозиторий открыт для
# всех. Они хранятся только на этом компьютере, в профиле пользователя Windows,
# и спрашиваются один раз. Явные -Server и -KeyPath важнее сохранённых. Чтобы
# ввести всё заново, удали файл с настройками.
$SettingsFile=Join-Path $env:APPDATA 'TrueThrills\server.json'
if(Test-Path -LiteralPath $SettingsFile){
 $Saved=Get-Content -LiteralPath $SettingsFile -Raw -Encoding UTF8 | ConvertFrom-Json
 if(-not $Server){$Server=[string]$Saved.server}
 if(-not $KeyPath){
  $KeyPath=[string]$Saved.keyPath
  if($KeyPath -and -not (Test-Path -LiteralPath $KeyPath)){throw "Файл ключа не найден. Удали $SettingsFile и запусти ещё раз: скрипт спросит путь заново."}
 }
}
if(-not $Server){
 Write-Host ''
 Write-Host '  Первый запуск на этом компьютере. Спрошу один раз и запомню только здесь.'
 $Server=(Read-Host '  Сервер в виде имя@адрес').Trim()
 if($Server -notmatch '^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+$'){throw 'Нужно в виде имя@адрес. Ничего не сохранено, запусти ещё раз.'}
 if(-not $KeyPath){
  $KeyPath=(Read-Host '  Файл ключа SSH: перетащи его сюда; Enter, если вход работает без ключа').Trim().Trim([char[]]@(34,39))
 }
 if($KeyPath){
  if(-not (Test-Path -LiteralPath $KeyPath -PathType Leaf)){throw 'Такого файла ключа нет. Ничего не сохранено, запусти ещё раз.'}
  $KeyPath=(Resolve-Path -LiteralPath $KeyPath).Path
 }
 New-Item -ItemType Directory -Force -Path (Split-Path -Parent $SettingsFile) | Out-Null
 @{server=$Server;keyPath=$KeyPath} | ConvertTo-Json | Set-Content -LiteralPath $SettingsFile -Encoding UTF8
}
if($Server -notmatch '^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+$'){throw 'Invalid SSH account/server.'}
if($Branch -notmatch '^[A-Za-z0-9][A-Za-z0-9._/-]*$'){throw 'Invalid branch.'}
if($ExpectedCommit -and $ExpectedCommit -notmatch '^[a-f0-9]{40}$'){throw 'Invalid commit SHA.'}
$SshOptions=@()
if($KeyPath){$KeyPath=(Resolve-Path -LiteralPath $KeyPath).Path;$SshOptions=@('-i',$KeyPath)}
# Родные программы пишут в поток ошибок обычный ход работы, а не беду: git
# печатает туда «From https://github.com/…», scp — строку с ходом передачи.
# Когда поток ошибок перенаправлен — а обновление так и делает, чтобы вести
# журнал на рабочем столе, — PowerShell 5.1 превращает такую строку в ошибку
# NativeCommandError, и при 'Stop' работа обрывается на первой же. У владельца
# обновление падало ровно здесь, хотя сервер отвечал нормально.
#
# Поэтому вокруг каждого вызова родной программы 'Stop' снимается, а судим мы о
# ней по коду выхода — единственному, что родная программа сообщает о себе
# честно. Для самого PowerShell 'Stop' остаётся: ошибка Resolve-Path или
# ConvertFrom-Json обязана останавливать работу, как и раньше.
function Invoke-Remote([string]$Command){
 $Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
 try{ & ssh @SshOptions $Server $Command } finally{ $ErrorActionPreference=$Was }
 if($LASTEXITCODE -ne 0){throw 'SSH command failed. See the message above.'}
}
if($Action -eq 'Status'){
 # Каталогом владеет системный пользователь сервиса, а входим мы под ubuntu:
 # без safe.directory git отказывается читать чужой репозиторий («dubious
 # ownership») и проверка состояния падает, хотя сервер жив. Обновление это
 # уже умело — оно работает от root и прописывает исключение само.
 Invoke-Remote "cd /opt/truethrills && git -c safe.directory=/opt/truethrills log -1 --format='%H %s' && git -c safe.directory=/opt/truethrills rev-parse --abbrev-ref HEAD && systemctl is-active truethrills && curl -fsS http://127.0.0.1:3000/api/health"
 exit
}
if($Action -eq 'Update'){
 # Файлы обслуживания берутся из кода, который уже лежит на сервере, а не с
 # этого компьютера.
 #
 # Так было: scp увозил update-safe.sh, backup-data.mjs и verify-backup.mjs из
 # папки рядом с этим скриптом. У владельца эта папка — распакованный архив, а
 # не рабочая копия: обновлять её нечем, и она отстала. Сервер получал старый
 # скрипт обслуживания при каждом обновлении, и все мои правки в нём — тихие
 # строки чужих объявлений, придержанный вывод проверки здоровья — до него не
 # доезжали. Владелец видел красную стену и спрашивал, что сломалось; чинил я
 # при этом файл, который до сервера не доходил.
 #
 # Теперь источник один — /opt/truethrills/scripts, куда они приезжают вместе с
 # кодом. Папка на компьютере на обновление больше не влияет никак.
 #
 # Копия в сторону всё равно нужна: обновление само же переписывает
 # /opt/truethrills/scripts через git merge, а bash дочитывает скрипт с диска по
 # ходу работы. Исполняемый файл не должен меняться у себя под ногами.
 #
 # Запускать из scripts напрямую было бы ещё и неверно по правам: каталог сервиса
 # читается всеми, но принадлежит root — выполняем мы заведомо свой файл.
 #
 # Передавать сюда подстановки оболочки нельзя: старый PowerShell ломает
 # кавычки при передаче в внешние программы, и команда уезжает на сервер
 # покалеченной. Все строки ниже — без кавычек и без $(...).
 Invoke-Remote 'sudo install -d -m 755 /opt/truethrills/.update-staging'
 Invoke-Remote 'sudo cp /opt/truethrills/scripts/update-safe.sh /opt/truethrills/scripts/backup-data.mjs /opt/truethrills/scripts/verify-backup.mjs /opt/truethrills/.update-staging/'
 $Command="cd /opt/truethrills && sudo bash .update-staging/update-safe.sh '$Branch' '$ExpectedCommit'"
 Invoke-Remote $Command
 # Временных файлов в дереве сервиса не остаётся.
 Invoke-Remote 'sudo rm -rf /opt/truethrills/.update-staging'
 exit
}
if($Action -eq 'Telegram'){
 # Уведомления о сервере в Telegram (server/set-telegram.mjs). Токен бота
 # вводится скрыто и уходит на сервер только через стандартный ввод ssh: в
 # историю оболочки, в список процессов и в журнал он не попадает. Номер
 # чата сервер находит сам — по сообщению, которое ты написал своему боту.
 Write-Host ''
 Write-Host '  1. В Telegram открой @BotFather, отправь /newbot, придумай имя — он пришлёт токен.'
 Write-Host '  2. Открой своего нового бота и нажми «Старт» (или напиши ему «привет»).'
 Write-Host '  3. Вставь токен сюда.'
 Write-Host ''
 $Secure=Read-Host -AsSecureString 'Токен бота'
 $Token=[Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure))
 if(-not $Token){throw 'Токен не введён.'}
 $Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
 try{ $Token | & ssh @SshOptions $Server 'cd /opt/truethrills && sudo node server/set-telegram.mjs' } finally{ $ErrorActionPreference=$Was }
 if($LASTEXITCODE -ne 0){throw 'Telegram не подключён. Причина — в строке выше.'}
 Write-Host '  Готово: в Telegram пришло пробное сообщение.' -ForegroundColor Green
 exit
}
# Google Диск для ночных копий (13 декабря): сервер сам каждую ночь
# отправляет туда зашифрованную копию (server/drive-backup.sh). Здесь — один
# раз дать ему доступ. Логин и пароль Google вводятся только на странице
# Google в браузере; сюда и на сервер они не попадают.
if($Action -eq 'Drive'){
 if($Disconnect){
  Invoke-Remote 'cd /opt/truethrills && sudo bash server/drive-setup.sh --disconnect'
  Write-Host 'Доступ приложения можно снять и в Google: аккаунт → Безопасность → Сторонние приложения.'
  exit
 }
 # rclone — официальная программа для облачных дисков (rclone.org). Она
 # открывает страницу входа Google и получает ключ доступа.
 $Rclone=Join-Path $PSScriptRoot 'rclone.exe'
 if(-not (Test-Path -LiteralPath $Rclone)){
  $Found=Get-Command rclone.exe -ErrorAction SilentlyContinue
  if($Found){$Rclone=$Found.Source}else{
   Write-Host 'Нужна программа rclone. Скачай с https://rclone.org/downloads/ (Windows, Intel/AMD — 64 Bit),'
   Write-Host "распакуй архив и положи rclone.exe сюда: $PSScriptRoot"
   Write-Host 'Потом запусти этот файл ещё раз.'
   exit 1
  }
 }
 Write-Host 'Ключ приложения Google (из Google Cloud Console → Clients):'
 $ClientId=(Read-Host 'Client ID').Trim()
 if($ClientId -notmatch '^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$'){throw 'Client ID не похож на ключ Google: он кончается на .apps.googleusercontent.com.'}
 $SecretSecure=Read-Host -AsSecureString 'Client secret'
 $Plain={param($s)[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))}
 $ClientSecret=(& $Plain $SecretSecure).Trim()
 if($ClientSecret -notmatch '^[A-Za-z0-9_-]{8,100}$'){throw 'Client secret не похож на ключ Google (обычно начинается с GOCSPX-).'}
 Write-Host ''
 Write-Host 'Пароль копии — ТОТ ЖЕ, что для ручной копии (из менеджера паролей).'
 Write-Host 'Им будет зашифрована каждая копия на Диске; без него ни одну не открыть.'
 $A=& $Plain (Read-Host -AsSecureString 'Пароль копии')
 $B=& $Plain (Read-Host -AsSecureString 'Ещё раз')
 if(-not $A){throw 'Пароль пустой: открытой копия на Диск не уйдёт.'}
 if($A -cne $B){throw 'Пароли не совпали. Запусти ещё раз.'}
 if($A.Length -lt 12){throw 'Пароль короче 12 знаков: для копии с .env и ключами этого мало.'}
 $B=$null
 Write-Host ''
 Write-Host 'Сейчас откроется страница Google. Войди в свой аккаунт и нажми «Продолжить» / «Разрешить».'
 Write-Host 'Должен быть запрошен доступ ТОЛЬКО к файлам, которые использует это приложение.'
 Write-Host 'Если просят доступ ко ВСЕМ файлам Диска — закрой страницу и напиши Claude.'
 # Узкий доступ: drive.file — только файлы, созданные этой программой.
 $Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
 try{ $Out=& $Rclone authorize drive $ClientId $ClientSecret --drive-scope drive.file 2>&1 | ForEach-Object { "$_" } } finally{ $ErrorActionPreference=$Was }
 if($LASTEXITCODE -ne 0){throw 'Google не выдал доступ (окно закрыто или отказ). Запусти ещё раз.'}
 # rclone печатает ключ между «--->» и «<---End paste». На экран он не выводится.
 if((($Out -join "`n") -notmatch '(?s)--->\s*(\{.*?\})\s*<---End paste')){throw 'Не нашёл ключ доступа в ответе rclone. Запусти ещё раз.'}
 $Token=$Matches[1]
 $B64={param($v)[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($v))}
 # Всё — через стандартный ввод ssh, в base64: ни в командной строке, ни в
 # списке процессов на сервере этого нет (как пароль у выгрузки копии ниже).
 $Payload=@((& $B64 $A),(& $B64 $Token),(& $B64 $ClientId),(& $B64 $ClientSecret))
 $A=$null; $Token=$null; $ClientSecret=$null; $Out=$null
 Write-Host 'Передаю доступ на сервер и отправляю первую копию...'
 $Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
 try{ $Payload | & ssh @SshOptions $Server 'cd /opt/truethrills && sudo bash server/drive-setup.sh' } finally{ $ErrorActionPreference=$Was }
 $Payload=$null
 if($LASTEXITCODE -ne 0){throw 'Подключение не удалось — сообщение сервера выше.'}
 Write-Host ''
 Write-Host 'Готово. Каждую ночь сервер сам отправляет зашифрованную копию в папку TrueThrills-Backups на твоём Google Диске.'
 exit
}
# Пароль уходит на сервер только по ssh и только в переменную окружения
# самой команды: в историю оболочки и в список процессов он не попадает,
# потому что читается там из стандартного ввода.
$Secure=Read-Host -AsSecureString 'Пароль для шифрования копии (пустой — без шифрования, не рекомендуется)'
$Pass=[Runtime.InteropServices.Marshal]::PtrToStringAuto(
 [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure))
if($Pass){
 # sudo -E не годится: он вправе отбросить переменную, и копия уехала бы
 # открытой. Пароль читается уже под sudo, из стандартного ввода, и живёт
 # только в окружении дочернего процесса — в списке процессов его не видно.
 #
 # Пароль едет в base64, а не как есть. Так было: Windows PowerShell 5.1,
 # передавая строку в родную программу, перекодирует её по $OutputEncoding
 # (по умолчанию ASCII — кириллица становится «?»), дописывает CRLF, а с
 # кодировкой UTF-8 ещё и ставит метку BOM впереди. Сервер шифровал копию
 # паролем с лишним \r или BOM, и владелец не мог открыть её своим паролем,
 # хотя вводил его без ошибки. base64 — чистая латиница: перекодировать в нём
 # нечего, а base64 -di на сервере пропускает и CRLF, и метку BOM.
 $Encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Pass))
 $Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
 try{ $Reply=$Encoded | & ssh @SshOptions $Server 'cd /opt/truethrills && sudo sh -c ''BACKUP_PASSPHRASE=$(base64 -di) bash server/export-backup.sh''' } finally{ $ErrorActionPreference=$Was }
 $Encoded=$null
 if($LASTEXITCODE -ne 0){throw 'SSH command failed. See the message above.'}
}else{
 Write-Warning 'Пароль не задан: копия уедет открытой, а в ней .env и приватные ключи.'
 $Reply=Invoke-Remote 'cd /opt/truethrills && sudo bash server/export-backup.sh'
}
$Pass=$null
$Info=($Reply -join "`n") | ConvertFrom-Json
# Зашифрованная копия называется backup.tar.gz.enc: раньше проверка её
# отбрасывала, и выгрузка с паролем обрывалась на «Invalid backup response».
if($Info.path -notmatch '^/var/tmp/TrueThrills-export-[A-Za-z0-9]+/backup\.tar\.gz(\.enc)?$' -or $Info.sha256 -notmatch '^[a-f0-9]{64}$' -or $Info.snapshot -notmatch '^TrueThrills-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z$'){throw 'Invalid backup response.'}
New-Item -ItemType Directory -Force -Path $BackupDirectory | Out-Null
# Имя отражает, закрыта копия или нет: открытую нельзя принять за закрытую.
$Suffix=if($Info.encrypted){'.tar.gz.enc'}else{'.tar.gz'}
$Target=Join-Path $BackupDirectory ($Info.snapshot+$Suffix)
$Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
try{ & scp @SshOptions "${Server}:$($Info.path)" $Target } finally{ $ErrorActionPreference=$Was }
if($LASTEXITCODE -ne 0){throw 'Download failed; the private server copy is retained.'}
if((Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Info.sha256){throw 'Checksum mismatch; do not use this download. Server copy retained.'}
# Remove only the temporary export, after matching the full SHA256 locally.
$RemoteFolder=$Info.path.Substring(0,$Info.path.LastIndexOf('/'))
Invoke-Remote "rm -- '$($Info.path)' && rmdir -- '$RemoteFolder'"
# Отметка о последней удавшейся выгрузке. Без неё не отличить «копий нет»
# от «копии есть, но им полгода», а это разные беды.
$Stamp=Join-Path $BackupDirectory 'LAST-BACKUP.json'
[IO.File]::WriteAllText($Stamp,(ConvertTo-Json ([ordered]@{
 at=(Get-Date).ToString('o'); file=[IO.Path]::GetFileName($Target)
 sha256=$Info.sha256; snapshot=$Info.snapshot; encrypted=[bool]$Info.encrypted}) ))

# Сервер отмечает, что проверенная копия ушла с него (13 декабря): по этой
# отметке монитор напомнит в Telegram, если копии давно не было. Старый
# сервер без server/offsite-mark.sh копию не портит — только предупреждение.
try{ Invoke-Remote "cd /opt/truethrills && sudo bash server/offsite-mark.sh '$($Info.sha256)' '$($Info.snapshot)'" | Out-Null }
catch{ Write-Warning 'Сервер не принял отметку о копии (обнови сервер). Сама копия цела.' }
Write-Host "Проверенная копия сохранена: $Target"
if($Info.encrypted){
 Write-Host 'Копия зашифрована. Открыть: .\TrueThrills-Restore.ps1 -Archive "<файл>"'
}else{
 Write-Warning 'Копия НЕ зашифрована: в ней .env и приватные ключи. Задай пароль и повтори выгрузку.'
}
