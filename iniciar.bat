@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js nao encontrado. Instale em https://nodejs.org e tente de novo. & pause & exit /b 1)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Arquivo .env criado a partir do .env.example. Edite-o para inserir o token do IXC.
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
node server.js
pause
