Option Explicit

Dim shell, fso, folder, scheduler, command
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

folder = fso.GetParentFolderName(WScript.ScriptFullName)
scheduler = folder & "\news-scheduler.mjs"
command = "cmd.exe /d /c cd /d " & Chr(34) & folder & Chr(34) & " && node " & Chr(34) & scheduler & Chr(34)

shell.Run command, 0, False