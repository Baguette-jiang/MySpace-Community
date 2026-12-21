@echo off
setlocal
cd /d "%~dp0"
title MySpace
if exist "node_modules\node-win-x64\bin\node.exe" if exist "dist\index.html" goto launch
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 with npm first.
  pause
  exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" (
  call npm.cmd ci --ignore-scripts
  if errorlevel 1 goto failure
)
call npm.cmd run build
if errorlevel 1 goto failure
:launch
if exist "node_modules\node-win-x64\bin\node.exe" (
 "node_modules\node-win-x64\bin\node.exe" scripts\launch.mjs
) else (
 node scripts\launch.mjs
)
if errorlevel 1 goto failure
exit /b 0
:failure
echo Unable to start MySpace. See the error above.
pause
exit /b 1
