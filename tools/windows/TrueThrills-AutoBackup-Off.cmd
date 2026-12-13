@echo off
chcp 65001 >nul
title True Thrills - avtokopiya off
echo.
echo  Выключаю автокопию и удаляю с компьютера сохранённый пароль копии.
echo  Сами копии в папке Документы\TrueThrills-Backups\Auto останутся.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0TrueThrills-AutoBackup.ps1" -Remove
echo.
pause
