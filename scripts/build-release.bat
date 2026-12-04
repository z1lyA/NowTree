@echo off
setlocal

REM === NowTree release build (produces installable package) ===
REM Sets non-standard MSVC / Windows SDK paths, then runs: npm run tauri build
REM Place this file in the scripts/ folder and double-click it.
REM Output: src-tauri\target\release\bundle\  (the .msi / .exe installer)

set "MSVC_BIN=H:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Tools\MSVC\14.51.36231\bin\Hostx64\x64"
set "CARGO_BIN=C:\Users\zJJ\.cargo\bin"

set "SDK_INC=D:\Windows Kits\10\Include\10.0.28000.0"
set "SDK_LIB=D:\Windows Kits\10\Lib\10.0.28000.0"
set "MSVC_INC=H:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Tools\MSVC\14.51.36231\include"
set "MSVC_LIB=H:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Tools\MSVC\14.51.36231\lib\x64"

set "PATH=%MSVC_BIN%;%CARGO_BIN%;%PATH%"
set "INCLUDE=%SDK_INC%\um;%SDK_INC%\shared;%SDK_INC%\ucrt;%MSVC_INC%"
set "LIB=%SDK_LIB%\um\x64;%SDK_LIB%\ucrt\x64;%MSVC_LIB%"

cd /d "%~dp0.."

REM === 1.1.7: updater signing key (required for in-app updates) ===
REM The updater verifies installers with the pubkey embedded in tauri.conf.json.
REM Without this env var, tauri build emits no .sig and make-latest-json.ps1 will fail.
set "TAURI_SIGNING_PRIVATE_KEY=%CD%\Materials\updater\nowtree-updater.key"
set "TAURI_SIGNING_PRIVATE_KEY_PASSWORD="
if not exist "%TAURI_SIGNING_PRIVATE_KEY%" (
    echo [NowTree] WARNING: updater private key missing: %TAURI_SIGNING_PRIVATE_KEY%
    echo [NowTree] WARNING: build will produce NO .sig, in-app updates will not work.
)

REM Regenerate icons only when source.png changed since HEAD,
REM avoiding noisy byte-level diffs in icon.icns on every release build.
set "SRC=src-tauri\icons\source.png"
if exist "%SRC%" (
    for /f "delims=" %%h in ('git hash-object "%SRC%"') do set "CUR_HASH=%%h"
    set "BASE_HASH="
    for /f "delims=" %%b in ('git rev-parse "HEAD:src-tauri/icons/source.png" 2^>nul') do set "BASE_HASH=%%b"
    if not "%CUR_HASH%"=="%BASE_HASH%" (
        echo [NowTree] source.png changed, regenerating icons...
        call npm run tauri icon -- "%SRC%"
    ) else (
        echo [NowTree] source.png unchanged, skipping icon regeneration.
    )
) else (
    echo [NowTree] WARNING: source.png not found, using existing icons
)

echo [NowTree] building release package (this takes a few minutes)...
call npm run tauri build
echo [NowTree] done. Installer is in src-tauri\target\release\bundle\

REM === 1.1.7: generate latest.json (updater manifest) for the GitHub Release ===
if exist "%~dp0make-latest-json.ps1" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-latest-json.ps1"
    if errorlevel 1 echo [NowTree] WARNING: latest.json generation failed.
)

endlocal
