; Install choice page: SnapMark + floating widget (default) or SnapMark only (tray icon and hotkeys).
; Shown only when SnapMark is not installed yet; an upgrade keeps the current setting. A silent install (/S) skips it (widget shown).
; The choice goes to %APPDATA%\SnapMark\installer-widget.txt ("1" or "0"); the app applies it on its next start and deletes the file.
!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  Var WidgetChoice
  Var CaptureDir
  Var RadioWidget
  Var RadioTray

  ; the page's functions live inside the hook: it is inserted after MUI is loaded (MUI_HEADER_TEXT)
  !macro customPageAfterChangeDir
    ; captures folder: a second standard folder page, its own variable.
    ; electron-builder already defined a PRE hook meant for the install page that follows: park it, then put it back
    !ifdef MUI_PAGE_CUSTOMFUNCTION_PRE
      !undef MUI_PAGE_CUSTOMFUNCTION_PRE
      !define SNAP_RESTORE_PRE
    !endif
    !define MUI_PAGE_CUSTOMFUNCTION_PRE CaptureDirPre
    !define MUI_PAGE_HEADER_TEXT "Choose where to save captures"
    !define MUI_PAGE_HEADER_SUBTEXT "SnapMark saves every capture as a PNG file in this folder."
    !define MUI_DIRECTORYPAGE_TEXT_TOP "Captures are saved to the folder below. To use a different folder, click Browse. You can change it later in SnapMark settings."
    !define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Captures folder"
    !define MUI_DIRECTORYPAGE_VARIABLE $CaptureDir
    !insertmacro MUI_PAGE_DIRECTORY
    Page custom WidgetPageCreate WidgetPageLeave
    !ifdef SNAP_RESTORE_PRE
      !define MUI_PAGE_CUSTOMFUNCTION_PRE instFilesPre
    !endif

  Function CaptureDirPre
    ; an upgrade keeps the current folder, no question
    ${if} ${FileExists} "$INSTDIR\SnapMark.exe"
      Abort
    ${endif}
    ${if} $CaptureDir == ""
      StrCpy $CaptureDir "$PICTURES\SnapMark"
    ${endif}
  FunctionEnd

  Function WidgetPageCreate
    ; already installed (an upgrade or reinstall): keep the current setting, no question
    ${if} ${FileExists} "$INSTDIR\SnapMark.exe"
      Abort
    ${endif}
    !insertmacro MUI_HEADER_TEXT "Choose what to install" "SnapMark always has a tray icon and hotkeys."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 0 8u 100% 12u "SnapMark + floating widget (recommended)"
    Pop $RadioWidget
    ${NSD_CreateLabel} 12u 22u 95% 20u "A small always-on-top button for one-click captures. You can change its style or hide it later."
    Pop $0
    ${NSD_CreateRadioButton} 0 50u 100% 12u "SnapMark only"
    Pop $RadioTray
    ${NSD_CreateLabel} 12u 64u 95% 20u "Capture from the tray icon and hotkeys. You can turn the widget on later from the tray menu."
    Pop $0
    ${if} $WidgetChoice == "0"
      ${NSD_Check} $RadioTray
    ${else}
      ${NSD_Check} $RadioWidget
    ${endif}
    nsDialogs::Show
  FunctionEnd

  Function WidgetPageLeave
    ${NSD_GetState} $RadioTray $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $WidgetChoice "0"
    ${else}
      StrCpy $WidgetChoice "1"
    ${endif}
  FunctionEnd
  !macroend
!endif

; Start at sign-in: a fresh install turns it on; an update keeps the user's choice (tray / settings toggle).
; The value name and quoted path match what Electron's app.setLoginItemSettings writes. On its first start
; the app moves it to a logon task (moveLoginToTask in src/main/index.ts), which can't get stuck behind other apps.
!macro customInstall
  ${ifNot} ${isUpdated}
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.snapmark.app" '"$INSTDIR\SnapMark.exe"'
  ${endIf}
  ; only when the folder page was answered (not on upgrades or silent installs): UTF-16 with BOM, read by the app on its next start
  ${if} $CaptureDir != ""
    CreateDirectory "$APPDATA\SnapMark"
    CreateDirectory "$CaptureDir"
    FileOpen $0 "$APPDATA\SnapMark\installer-library.txt" w
    FileWriteWord $0 0xFEFF
    FileWriteUTF16LE $0 $CaptureDir
    FileClose $0
  ${endif}
  ; only when the choice page was answered (not on upgrades or silent installs)
  ${if} $WidgetChoice != ""
    CreateDirectory "$APPDATA\SnapMark"
    FileOpen $0 "$APPDATA\SnapMark\installer-widget.txt" w
    FileWrite $0 $WidgetChoice
    FileClose $0
  ${endif}
!macroend

; A real uninstall removes it (an update's uninstall of the old version does not).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.snapmark.app"
    ; Start with Windows since 2.15.2: a logon task per user (LOGIN_TASK in src/main/index.ts)
    ReadEnvStr $1 USERNAME
    nsExec::Exec 'schtasks /delete /tn "SnapMark - $1" /f'
    Pop $1
    ; the SnapForge shortcuts SnapMark makes on first start (makeForgeShortcuts); without the marker a reinstall makes them again
    Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\SnapForge.lnk"
    Delete "$DESKTOP\SnapForge.lnk"
    Delete "$APPDATA\SnapMark\forge-shortcuts.txt"
    Delete "$APPDATA\SnapMark\snapforge.ico"
    ; Explorer's Open with › SnapForge (registerOpenWith in src/main/index.ts)
    DeleteRegKey HKCU "Software\Classes\SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.png\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.jpg\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.jpeg\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.jpe\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.jfif\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.bmp\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.dib\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.gif\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.tif\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.tiff\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.ico\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.webp\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.heic\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.heif\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.avif\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.svg\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "SnapMark.Edit"
    DeleteRegValue HKCU "Software\Classes\.snapforge\OpenWithProgids" "SnapMark.Edit"
    ; keep this list in step with OPEN_WITH_TYPES
  ${endIf}
!macroend
