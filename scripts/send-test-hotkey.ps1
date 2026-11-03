# Test-only Ctrl+Alt+Shift+F13..F24 input; never send keys to another foreground app.
param([Int64]$WindowHandle, [int]$FixtureProcessId, [string]$Keys, [switch]$Probe)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ShortcutTestInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk, wScan;
    public uint dwFlags, time;
    public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx, dy;
    public uint mouseData, dwFlags, time;
    public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION {
    [FieldOffset(0)] public KEYBDINPUT keyboard;
    [FieldOffset(0)] public MOUSEINPUT mouse;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT { public uint type; public INPUTUNION data; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint count, INPUT[] inputs, int size);
  public static INPUT Key(ushort key, bool up) {
    return new INPUT { type = 1, data = new INPUTUNION {
      keyboard = new KEYBDINPUT { wVk = key, dwFlags = up ? 2u : 0u }
    }};
  }
}
'@
[uint32]$fixtureOwner = 0
[void][ShortcutTestInput]::GetWindowThreadProcessId([IntPtr]$WindowHandle, [ref]$fixtureOwner)
if ($fixtureOwner -ne $FixtureProcessId) { throw 'The target is not owned by the test process; no input was sent.' }
if ([ShortcutTestInput]::GetForegroundWindow().ToInt64() -ne $WindowHandle) {
  throw 'FOREGROUND_REQUIRED: the test fixture is not foreground; no input was sent.'
}
if ($Probe) { exit 0 }
$events = New-Object 'System.Collections.Generic.List[ShortcutTestInput+INPUT]'
foreach ($modifier in @(0x11, 0x12, 0x10)) {
  $events.Add([ShortcutTestInput]::Key($modifier, $false))
}
foreach ($value in $Keys.Split(',')) {
  $key = [int]$value
  if ($key -lt 0x7c -or $key -gt 0x87) { throw 'Only test function keys F13..F24 are allowed.' }
  $events.Add([ShortcutTestInput]::Key($key, $false))
  $events.Add([ShortcutTestInput]::Key($key, $true))
}
foreach ($modifier in @(0x10, 0x12, 0x11)) {
  $events.Add([ShortcutTestInput]::Key($modifier, $true))
}
$count = [ShortcutTestInput]::SendInput($events.Count, $events.ToArray(), [Runtime.InteropServices.Marshal]::SizeOf([type][ShortcutTestInput+INPUT]))
if ($count -ne $events.Count) { throw 'Windows did not accept all test input events.' }
