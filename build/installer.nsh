; Start at sign-in: a fresh install turns it on; an update keeps the user's choice (tray / settings toggle).
; The value name and quoted path match what Electron's app.setLoginItemSettings writes.
!macro customInstall
  ${ifNot} ${isUpdated}
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.snapmark.app" '"$INSTDIR\SnapMark.exe"'
  ${endIf}
!macroend

; A real uninstall removes it (an update's uninstall of the old version does not).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.snapmark.app"
  ${endIf}
!macroend
