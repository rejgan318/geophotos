; Additions to the installer of electron-builder (tz.md, п. 2.5); electron-builder.yml, nsis.include.

; Only the current user, without administrator rights: the page "all users or only me" is skipped.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; The first page: welcome (electron-builder has none by default).
!macro customWelcomePage
  !insertmacro MUI_PAGE_WELCOME
!macroend

; After the folder page: the desktop shortcut, ticked. Not shown when updating (the updater installs
; silently; electron-builder then keeps the shortcuts as they are).
!macro customPageAfterChangeDir
  Page custom DesktopShortcutPage DesktopShortcutLeave
!macroend

!ifndef BUILD_UNINSTALLER
  !macro customHeader
    !include nsDialogs.nsh
    Var DesktopCheckbox
    ; "0" — unticked; anything else (also a silent install, without the page) — the shortcut stays.
    Var WantDesktopShortcut
    Var DemoCheckbox
    ; "1" — the demo photos go to Pictures (tz.md, п. 9.3); a silent install (without the page) — not.
    Var WantDemo

    LangString demoBox ${LANG_ENGLISH} "Demo photos (about 3.5 MB)"
    LangString demoBox ${LANG_RUSSIAN} "Демо-снимки (≈ 3,5 МБ)"
    LangString demoBox ${LANG_UKRAINIAN} "Демо-знімки (≈ 3,5 МБ)"
    LangString demoNote ${LANG_ENGLISH} "Folder $\"GeoPhotos Demo$\" in $\"Pictures$\""
    LangString demoNote ${LANG_RUSSIAN} "Папка «GeoPhotos Demo» в «Изображениях»"
    LangString demoNote ${LANG_UKRAINIAN} "Папка «GeoPhotos Demo» у «Зображеннях»"

    LangString desktopTitle ${LANG_ENGLISH} "Shortcuts"
    LangString desktopTitle ${LANG_RUSSIAN} "Ярлыки"
    LangString desktopTitle ${LANG_UKRAINIAN} "Ярлики"
    LangString desktopSubtitle ${LANG_ENGLISH} "GeoPhotos is always added to the Start menu."
    LangString desktopSubtitle ${LANG_RUSSIAN} "GeoPhotos всегда добавляется в меню «Пуск»."
    LangString desktopSubtitle ${LANG_UKRAINIAN} "GeoPhotos завжди додається в меню «Пуск»."
    LangString desktopShortcut ${LANG_ENGLISH} "Create a shortcut on the desktop"
    LangString desktopShortcut ${LANG_RUSSIAN} "Создать ярлык на рабочем столе"
    LangString desktopShortcut ${LANG_UKRAINIAN} "Створити ярлик на робочому столі"

    Function DesktopShortcutPage
      ${if} ${isUpdated}
        Abort
      ${endIf}
      !insertmacro MUI_HEADER_TEXT "$(desktopTitle)" "$(desktopSubtitle)"
      nsDialogs::Create 1018
      Pop $0
      ${NSD_CreateCheckbox} 0 0 100% 12u "$(desktopShortcut)"
      Pop $DesktopCheckbox
      ${if} $WantDesktopShortcut != "0"
        ${NSD_Check} $DesktopCheckbox
      ${endIf}
      ${NSD_CreateCheckbox} 0 22u 100% 12u "$(demoBox)"
      Pop $DemoCheckbox
      ${if} $WantDemo != "0"
        ${NSD_Check} $DemoCheckbox
      ${endIf}
      ${NSD_CreateLabel} 12u 35u 100% 10u "$(demoNote)"
      Pop $0
      nsDialogs::Show
    FunctionEnd

    Function DesktopShortcutLeave
      ${NSD_GetState} $DesktopCheckbox $0
      ${if} $0 == ${BST_CHECKED}
        StrCpy $WantDesktopShortcut "1"
      ${else}
        StrCpy $WantDesktopShortcut "0"
      ${endIf}
      ${NSD_GetState} $DemoCheckbox $0
      ${if} $0 == ${BST_CHECKED}
        StrCpy $WantDemo "1"
      ${else}
        StrCpy $WantDemo "0"
      ${endIf}
    FunctionEnd
  !macroend

  ; electron-builder creates the desktop shortcut; unticked — it is removed at once.
  ; The demo photos (tz.md, п. 9.3): ticked — copied to Pictures; the installed program does not
  ; keep them in its own folder (the zip does). An update never touches them.
  !macro customInstall
    ${ifNot} ${isUpdated}
      ${if} $WantDesktopShortcut == "0"
        Delete "$newDesktopLink"
        System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
      ${endIf}
      ${if} $WantDemo == "1"
        CreateDirectory "$PICTURES\GeoPhotos Demo"
        CopyFiles /SILENT "$INSTDIR\Demo\*.*" "$PICTURES\GeoPhotos Demo"
      ${endIf}
    ${endIf}
    RMDir /r "$INSTDIR\Demo"
  !macroend
!endif

!ifdef BUILD_UNINSTALLER
  !macro customHeader
    LangString demoRemove ${LANG_ENGLISH} "Delete the demo photos as well (folder $\"GeoPhotos Demo$\" in $\"Pictures$\")?"
    LangString demoRemove ${LANG_RUSSIAN} "Удалить и демо-снимки (папку «GeoPhotos Demo» в «Изображениях»)?"
    LangString demoRemove ${LANG_UKRAINIAN} "Видалити й демо-знімки (папку «GeoPhotos Demo» у «Зображеннях»)?"
  !macroend
!endif

; Uninstalling (not the uninstall that is part of an update): the downloads of the updater go too.
; Settings and logs (%APPDATA%\GeoPhotos) stay (tz.md, п. 2.5).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\geophotos-updater"
    ; The demo photos (tz.md, п. 9.3): asked about, removed by default; a silent uninstall leaves them.
    ${ifNot} ${Silent}
      ${if} ${FileExists} "$PICTURES\GeoPhotos Demo\*.*"
        MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON1 "$(demoRemove)" IDNO +2
        RMDir /r "$PICTURES\GeoPhotos Demo"
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
