@echo off
cd /d "%~dp0"
title Gmail Cleaner

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo Node.js is not installed. Please install Node.js LTS from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First-time setup: installing dependencies...
  call npm install
)

if not exist "credentials.json" (
  echo Missing credentials.json!
  echo Please place credentials.json in this folder and double-click Start-Gmail-Cleaner.bat again.
  pause
  exit /b 1
)

if not exist "token.json" (
  echo First-time login: connecting to your Gmail account...
  node auth.js
)

echo Starting Gmail Cleaner at http://localhost:3000 ...
start "" http://localhost:3000
node server.js
