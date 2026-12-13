@echo off
chcp 65001 >nul
title True Thrills - avtokopiya
echo.
echo  Автокопия: каждый день проверенная зашифрованная копия сервера
echo  сама скачивается на этот компьютер (Документы\TrueThrills-Backups\Auto).
echo  Хранятся последние 7 копий. Был выключен компьютер - копия снимется,
echo  как только он включится.
echo.
echo  Спросит пароль копии два раза - введи ТОТ ЖЕ, что для обычной копии.
echo  Потом сразу снимет первую копию, чтобы проверить, что всё работает.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TrueThrills-AutoBackup.ps1" -KeyPath "D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key"
echo.
pause
