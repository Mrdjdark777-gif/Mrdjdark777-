# Windows PowerShell 5.1 / PowerShell 7. Запуск — TrueThrills-AutoBackup.cmd.
#
# Автокопия (13 декабря): каждый день проверенная зашифрованная копия сервера
# сама скачивается на этот компьютер.
#
# Зачем. Сервер живёт в бесплатном Oracle: «простаивающую» машину Oracle
# вправе забрать, а летом 2026 года он без объявления урезал бесплатный тариф.
# Ежедневные копии лежат на том же сервере и пропадут вместе с ним. Ручная
# выгрузка (TrueThrills-Backup.cmd) делается, когда о ней вспомнят.
#
# Как. Задача Windows «True Thrills - avtokopiya» раз в день запускает
# TrueThrills-Server.ps1 -Action Backup -Unattended — ту же выгрузку, что и
# вручную: копия шифруется на сервере, скачивается, сверяется по SHA-256, на
# сервере ставится отметка. Компьютер был выключен — задача выполнится, как
# только он включится. Хранятся последние Keep копий.
#
# Пароль копии хранится в файле, закрытом Windows (DPAPI): открыть его может
# только эта учётная запись на этом компьютере. Копия без пароля автоматически
# не уезжает никогда.
#
# Выключить: TrueThrills-AutoBackup-Off.cmd (или этот файл с -Remove).
[CmdletBinding()]
param(
 [switch]$Remove,
 [string]$KeyPath='D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key',
 # Своя папка: удаление старых копий (последние Keep) не трогает копии,
 # снятые вручную в TrueThrills-Backups, — имена у них одинаковые.
 [string]$BackupDirectory="$env:USERPROFILE\Documents\TrueThrills-Backups\Auto",
 [ValidateRange(2,60)][int]$Keep=7,
 [string]$At='04:00'
)
$ErrorActionPreference='Stop'
$TaskName='True Thrills - avtokopiya'
$Store=Join-Path $env:LOCALAPPDATA 'TrueThrills'
$PassFile=Join-Path $Store 'backup-passphrase.dpapi'
$LogFile=Join-Path $Store 'autobackup.log'
$Tool=Join-Path $PSScriptRoot 'TrueThrills-Server.ps1'

if($Remove){
 Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
 Remove-Item -LiteralPath $PassFile -Force -ErrorAction SilentlyContinue
 Write-Host 'Автокопия выключена, пароль копии с компьютера удалён. Сами копии остались в папке.'
 exit
}
if(-not (Test-Path -LiteralPath $Tool)){throw "Не найден $Tool. Запускай из папки с программами True Thrills."}
if(-not (Test-Path -LiteralPath $KeyPath)){throw "Не найден ключ SSH: $KeyPath"}

Write-Host 'Пароль копии — ТОТ ЖЕ, что для обычной копии (из менеджера паролей).'
Write-Host 'Без него ни одну автокопию не открыть.'
$First=Read-Host -AsSecureString 'Пароль копии'
$Second=Read-Host -AsSecureString 'Ещё раз'
$Plain={param($s)[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))}
$A=& $Plain $First; $B=& $Plain $Second
try{
 if(-not $A){throw 'Пароль пустой: автокопия без шифрования не делается.'}
 if($A -cne $B){throw 'Пароли не совпали. Запусти ещё раз.'}
 if($A.Length -lt 12){throw 'Пароль короче 12 знаков: для копии с .env и ключами этого мало.'}
}finally{ $A=$null; $B=$null }

New-Item -ItemType Directory -Force -Path $Store | Out-Null
$First | ConvertFrom-SecureString | Set-Content -LiteralPath $PassFile -Encoding ASCII
# Файл — только для этой учётной записи: наследование прав снято.
$Was=$ErrorActionPreference; $ErrorActionPreference='Continue'
try{ icacls $PassFile /inheritance:r /grant:r "${env:USERNAME}:F" | Out-Null } finally{ $ErrorActionPreference=$Was }

# Первая копия — сразу, на глазах: если что-то не так, задача не создаётся.
Write-Host ''
Write-Host 'Первая автокопия — сейчас, чтобы проверить, что всё работает...'
& $Tool -Action Backup -Unattended -PassphraseFile $PassFile -KeyPath $KeyPath -BackupDirectory $BackupDirectory -Keep $Keep
if(-not $?){throw 'Первая автокопия не удалась — задача не создана. Сообщение об ошибке выше.'}

$Arguments='-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Action Backup -Unattended -PassphraseFile "{1}" -KeyPath "{2}" -BackupDirectory "{3}" -Keep {4} -LogFile "{5}"' -f $Tool,$PassFile,$KeyPath,$BackupDirectory,$Keep,$LogFile
$TaskAction=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $Arguments
$Trigger=New-ScheduledTaskTrigger -Daily -At $At
# Пропустил время (компьютер был выключен) — выполнить, как только сможет.
# Не запустилась — повторить через полчаса, до трёх раз. Если запустилась, но
# копия не снялась (например, в это время шёл эфир — во время эфира сервер
# копию не отдаёт), следующая попытка — на другой день; три дня без копии —
# и сервер напишет в Telegram.
$Settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
 -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 30)
$Principal=New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $TaskAction -Trigger $Trigger -Settings $Settings -Principal $Principal `
 -Description 'True Thrills: ежедневная зашифрованная копия сервера на этот компьютер.' -Force | Out-Null

Write-Host ''
Write-Host "Автокопия включена: каждый день в $At (или как только компьютер включится)."
Write-Host "Копии: $BackupDirectory (последние $Keep)."
Write-Host "Журнал: $LogFile"
Write-Host 'Если копия не уходит три дня, сервер напишет в Telegram.'
