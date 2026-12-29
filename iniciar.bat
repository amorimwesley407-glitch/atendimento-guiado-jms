@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js nao encontrado. Instale em https://nodejs.org e tente de novo. & pause & exit /b 1)
node -e "try { require('node:sqlite'); } catch { process.exit(1); }" >nul 2>nul || (echo Instale o Node.js 22.13 ou superior para usar o SQLite. & pause & exit /b 1)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Arquivo .env criado a partir do .env.example. Edite-o para inserir o token do IXC.
)
set "PORTA_PAINEL=3000"
for /f %%P in ('node -p "require('./src/env').porta"') do set "PORTA_PAINEL=%%P"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:%PORTA_PAINEL%"
node server.js
pause
