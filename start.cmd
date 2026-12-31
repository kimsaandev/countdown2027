@echo off
rem Opens the 2027 countdown full screen, with sound, on the fastest graphics card.
rem If a second display (the projector) is connected as "Extend", it opens there.
rem Quit with Alt+F4. Anything typed after start.cmd is passed on to the browser.
setlocal
set "PAGE=%~dp0countdown2027.html"
set "BROWSER="
for %%P in (
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
) do if not defined BROWSER if exist %%P set "BROWSER=%%~P"
if not defined BROWSER (
  start "" "%PAGE%"
  exit /b
)
set "X=0"
set "Y=0"
set "URL="
for /f "tokens=1,2,3" %%A in ('powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; $s = [Windows.Forms.Screen]::AllScreens; $p = @($s | Where-Object { -not $_.Primary }) + @($s) | Select-Object -First 1; '{0} {1} {2}?kiosk=1' -f ($p.Bounds.X + 60), ($p.Bounds.Y + 60), ([uri]$env:PAGE).AbsoluteUri"') do (
  set "X=%%A"
  set "Y=%%B"
  set "URL=%%C"
)
if not defined URL set "URL=%PAGE%"
start "" "%BROWSER%" --user-data-dir="%LocalAppData%\countdown2027" --kiosk --window-position=%X%,%Y% --force_high_performance_gpu --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check --hide-crash-restore-bubble --noerrdialogs --disable-component-update --disable-search-engine-choice-screen --edge-kiosk-type=fullscreen --disable-gpu-process-crash-limit --disable-domain-blocking-for-3d-apis --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-features=Translate,CalculateNativeWinOcclusion %* "%URL%"
