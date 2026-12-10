; Mindbase installer additions, in the style of the VS Code setup:
; a "Select Additional Tasks" page (desktop icon, "Open with Mindbase" in Explorer, PATH),
; and the matching cleanup on uninstall. electron-builder includes this file automatically.

!include nsDialogs.nsh
!include WinMessages.nsh

!ifndef BUILD_UNINSTALLER
  Var mbDesktop
  Var mbFileMenu
  Var mbDirMenu
  Var mbPath
  Var mbCbDesktop
  Var mbCbFileMenu
  Var mbCbDirMenu
  Var mbCbPath

  !macro customPageAfterChangeDir
    Page custom mbTasksShow mbTasksLeave

    Function mbTasksShow
      ; an update keeps the choices made at the first install
      ${if} ${isUpdated}
        Abort
      ${endif}
      ${if} $mbDesktop == ""
        StrCpy $mbDesktop ${BST_CHECKED}
        StrCpy $mbFileMenu ${BST_CHECKED}
        StrCpy $mbDirMenu ${BST_CHECKED}
        StrCpy $mbPath ${BST_CHECKED}
      ${endif}

      !insertmacro MUI_HEADER_TEXT "Select Additional Tasks" "Which additional tasks should be performed?"
      nsDialogs::Create 1018
      Pop $0
      ${if} $0 == error
        Abort
      ${endif}

      ${NSD_CreateLabel} 0 0 100% 20u "Select the additional tasks you would like Setup to perform while installing Mindbase, then click Install."
      Pop $0

      ${NSD_CreateLabel} 0 26u 100% 10u "Additional icons:"
      Pop $0
      ${NSD_CreateCheckbox} 8u 38u 100% 10u "Create a &desktop icon"
      Pop $mbCbDesktop
      ${NSD_SetState} $mbCbDesktop $mbDesktop

      ${NSD_CreateLabel} 0 56u 100% 10u "Other:"
      Pop $0
      ${NSD_CreateCheckbox} 8u 68u 100% 10u "Add $\"Open with Mindbase$\" action to Windows Explorer &file context menu"
      Pop $mbCbFileMenu
      ${NSD_SetState} $mbCbFileMenu $mbFileMenu
      ${NSD_CreateCheckbox} 8u 82u 100% 10u "Add $\"Open with Mindbase$\" action to Windows Explorer &directory context menu"
      Pop $mbCbDirMenu
      ${NSD_SetState} $mbCbDirMenu $mbDirMenu
      ${NSD_CreateCheckbox} 8u 96u 100% 10u "Add to &PATH (the $\"mindbase$\" command; requires a new terminal)"
      Pop $mbCbPath
      ${NSD_SetState} $mbCbPath $mbPath

      nsDialogs::Show
    FunctionEnd

    Function mbTasksLeave
      ${NSD_GetState} $mbCbDesktop $mbDesktop
      ${NSD_GetState} $mbCbFileMenu $mbFileMenu
      ${NSD_GetState} $mbCbDirMenu $mbDirMenu
      ${NSD_GetState} $mbCbPath $mbPath
    FunctionEnd
  !macroend
!endif

!macro mbAddContextMenu ROOT ARG
  WriteRegStr SHCTX "Software\Classes\${ROOT}\shell\Mindbase" "" "Open with Mindbase"
  WriteRegStr SHCTX "Software\Classes\${ROOT}\shell\Mindbase" "Icon" "$appExe"
  WriteRegStr SHCTX "Software\Classes\${ROOT}\shell\Mindbase\command" "" '"$appExe" "${ARG}"'
!macroend

!macro mbPathScript ACTION
  ${if} $installMode == "all"
    StrCpy $R9 "Machine"
  ${else}
    StrCpy $R9 "User"
  ${endif}
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\path.ps1" -Action ${ACTION} -Dir "$INSTDIR\bin" -Scope $R9'
  Pop $R8
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

!macro customInstall
  ${ifNot} ${isUpdated}
    ; an empty choice means a silent install (/S): use the defaults, all on
    ${if} $mbDesktop != ${BST_UNCHECKED}
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${endif}
    ${if} $mbFileMenu != ${BST_UNCHECKED}
      !insertmacro mbAddContextMenu "*" "%1"
    ${endif}
    ${if} $mbDirMenu != ${BST_UNCHECKED}
      !insertmacro mbAddContextMenu "Directory" "%V"
      !insertmacro mbAddContextMenu "Directory\Background" "%V"
      !insertmacro mbAddContextMenu "Drive" "%V"
    ${endif}
    ${if} $mbPath != ${BST_UNCHECKED}
      !insertmacro mbPathScript add
    ${endif}
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  ${endif}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$oldDesktopLink"
    Delete "$oldDesktopLink"
    DeleteRegKey SHCTX "Software\Classes\*\shell\Mindbase"
    DeleteRegKey SHCTX "Software\Classes\Directory\shell\Mindbase"
    DeleteRegKey SHCTX "Software\Classes\Directory\Background\shell\Mindbase"
    DeleteRegKey SHCTX "Software\Classes\Drive\shell\Mindbase"
    !insertmacro mbPathScript remove
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  ${endif}
!macroend
