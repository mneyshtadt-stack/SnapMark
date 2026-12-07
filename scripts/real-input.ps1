# Real mouse/keyboard input to a SnapForge window for tests: -Do click -X -Y (client px) or -Do keys -Keys '^a'.
param([string]$Title, [string]$Do, [double]$X = 0, [double]$Y = 0, [string]$Keys = '')
Add-Type @'
using System;using System.Runtime.InteropServices;
public class R{
public delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll", CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,System.Text.StringBuilder s,int n);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
public static IntPtr Find(string t){IntPtr r=IntPtr.Zero;EnumWindows((h,l)=>{if(IsWindowVisible(h)){var s=new System.Text.StringBuilder(512);GetWindowText(h,s,512);if(s.ToString()==t){r=h;return false;}}return true;},IntPtr.Zero);return r;}
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref POINT p);
[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")]public static extern void mouse_event(int f,int x,int y,int d,int e);
[DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,int f,int e);
public struct POINT{public int X;public int Y;}}
'@
$h = [R]::Find($Title)
if ($h -eq [IntPtr]::Zero) { 'NOWIN'; exit 1 }
[R]::keybd_event(0x12,0,0,0); [R]::keybd_event(0x12,0,2,0) # Alt tap lets SetForegroundWindow work
[void][R]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300
if ($Do -eq 'click') {
  $p = New-Object R+POINT; $p.X = [int]$X; $p.Y = [int]$Y; [void][R]::ClientToScreen($h, [ref]$p)
  [void][R]::SetCursorPos($p.X, $p.Y); Start-Sleep -Milliseconds 100
  [R]::mouse_event(2,0,0,0,0); Start-Sleep -Milliseconds 60; [R]::mouse_event(4,0,0,0,0)
}
if ($Do -eq 'keys') { (New-Object -ComObject WScript.Shell).SendKeys($Keys) }
'ok'
