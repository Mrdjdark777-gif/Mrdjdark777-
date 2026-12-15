@echo off
chcp 65001 >nul
title True Thrills - Telegram
echo.
echo  Подключаю уведомления сервера в Telegram: сбои, вход в студию,
echo  "копия не уходила 3 дня", сертификат, место на диске.
echo  Токен бота вводится скрыто и уходит прямо на сервер.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TrueThrills-Server.ps1" -Action Telegram -KeyPath "D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key"
echo.
pause
