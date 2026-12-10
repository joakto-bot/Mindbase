# Adds or removes one folder in the user or system PATH. Used by the Mindbase installer and uninstaller.
# Reads and writes the registry directly so %VARIABLES% in PATH stay unexpanded and the value type is kept.
param(
  [Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action,
  [Parameter(Mandatory)][string]$Dir,
  [ValidateSet('User', 'Machine')][string]$Scope = 'User'
)
$ErrorActionPreference = 'Stop'

if ($Scope -eq 'User') {
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
} else {
  $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\CurrentControlSet\Control\Session Manager\Environment', $true)
}
try {
  $old = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  $kind = [Microsoft.Win32.RegistryValueKind]::ExpandString
  if ($key.GetValueNames() -contains 'Path') { $kind = $key.GetValueKind('Path') }

  $same = { param($a) $a.Trim().TrimEnd('\').ToLowerInvariant() -eq $Dir.Trim().TrimEnd('\').ToLowerInvariant() }
  $parts = @($old -split ';' | Where-Object { $_ -ne '' -and -not (& $same $_) })
  if ($Action -eq 'add') { $parts += $Dir }
  $new = $parts -join ';'

  if ($new -ne $old) {
    if ($new -eq '') { $key.DeleteValue('Path', $false) } else { $key.SetValue('Path', $new, $kind) }
  }
} finally {
  $key.Close()
}
