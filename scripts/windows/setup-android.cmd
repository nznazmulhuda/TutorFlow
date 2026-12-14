@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-android.ps1"
echo.
echo Finished. Log: test-results\android-setup.log
pause
