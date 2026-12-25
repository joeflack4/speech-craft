# Real mouse and keyboard input for the play tests. Reads one command per line and answers "ok" to each:
#   move <dx> <dy> <count> <delayMs>   the mouse moves by (dx, dy) <count> times, as a hand would
#   at <x> <y>                         puts the cursor at a place on the screen (real pixels)
#   click                              left click where the cursor is
#   key <virtual key code>             presses and lets go of a key
#   where                              answers "x y", the cursor's place
Add-Type -Namespace Play -Name Input -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
'@ -ReferencedAssemblies System.Drawing
[void][Play.Input]::SetProcessDPIAware()
$none = [UIntPtr]::Zero
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Trim().Split(' ')
  $answer = 'ok'
  switch ($p[0]) {
    'move' { for ($i = 0; $i -lt [int]$p[3]; $i++) { [Play.Input]::mouse_event(1, [int]$p[1], [int]$p[2], 0, $none); Start-Sleep -Milliseconds ([int]$p[4]) } }
    'at' { [void][Play.Input]::SetCursorPos([int]$p[1], [int]$p[2]); Start-Sleep -Milliseconds 80 }
    'click' { [Play.Input]::mouse_event(2, 0, 0, 0, $none); Start-Sleep -Milliseconds 40; [Play.Input]::mouse_event(4, 0, 0, 0, $none) }
    'key' { [Play.Input]::keybd_event([byte]$p[1], 0, 0, $none); Start-Sleep -Milliseconds 50; [Play.Input]::keybd_event([byte]$p[1], 0, 2, $none) }
    'where' { $pt = New-Object System.Drawing.Point; [void][Play.Input]::GetCursorPos([ref]$pt); $answer = "$($pt.X) $($pt.Y)" }
    'quit' { [Console]::Out.WriteLine('ok'); exit }
  }
  [Console]::Out.WriteLine($answer)
}
