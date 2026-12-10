@echo off
rem `mindbase` command, like `code`: opens Mindbase, optionally with a folder or file.
rem   mindbase            open Mindbase
rem   mindbase .          open the current folder
rem   mindbase <path>     open a folder (as a project) or a file
start "" "%~dp0..\Mindbase.exe" %*
