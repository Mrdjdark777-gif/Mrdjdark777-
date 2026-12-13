@echo off
chcp 65001 >nul
title True Thrills - Google Disk
echo.
echo  Подключаю Google Диск для ночных копий сервера.
echo  Понадобятся: rclone.exe рядом с этим файлом, Client ID и Client secret
echo  твоего приложения в Google Cloud и пароль копии (тот же, что для ручной).
echo  Логин и пароль Google вводятся только на странице Google в браузере.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TrueThrills-Server.ps1" -Action Drive -KeyPath "D:\True Thrills\Private SSH - Key\ssh-key-2026-09-06.key"
echo.
pause
