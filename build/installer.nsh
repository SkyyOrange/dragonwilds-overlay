; Tells the installed app how the installer was started. If an older single .exe started it with
; --replaces=<its own path>, the app deletes that .exe and this installer (src/update.js).
!macro customInstall
  FileOpen $R9 "$INSTDIR\started-as.txt" w
  FileWriteUTF16LE $R9 "$EXEPATH$\r$\n$CMDLINE$\r$\n"
  FileClose $R9
!macroend

; The app adds that file after the installer listed its own, so it is removed here.
!macro customUnInstall
  Delete "$INSTDIR\started-as.txt"
!macroend
