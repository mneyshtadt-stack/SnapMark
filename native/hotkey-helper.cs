// SnapMark hotkey helper. A low-level keyboard hook sees keys before other apps, so a hotkey
// another app owns (e.g. PrintScreen) still reaches SnapMark; matching keys are swallowed.
// stdin : set <edit|quick|full> <mods> <vk> | pause | resume | rect <x> <y> [skip pid] | grab <png path> | grabc <png path> | app
//         (mods: Alt=1 Ctrl=2 Shift=4 Win=8; grabc also draws the mouse pointer; app = the foreground window's program name)
// stdout: hotkey <name> | rect <left> <top> <right> <bottom> | rect none | grabbed <left> <top> <width> <height> | app <name>
//         (all physical pixels; grab saves the whole virtual screen, exact size, as PNG)
// Exits when stdin closes, i.e. when SnapMark exits.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

static class HotkeyHelper
{
    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }

    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr mod, uint thread);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint min, uint max);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
    [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string name);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);

    static readonly object Gate = new object();
    static readonly Dictionary<string, int[]> Keys = new Dictionary<string, int[]>();
    static readonly HashSet<int> Swallowed = new HashSet<int>();
    static bool paused;
    static HookProc proc; // field keeps the delegate alive for the GC

    static void Send(string line) { lock (Gate) { Console.Out.WriteLine(line); Console.Out.Flush(); } }

    static int Mods()
    {
        Func<int, bool> down = vk => (GetAsyncKeyState(vk) & 0x8000) != 0;
        return (down(0x11) ? 2 : 0) | (down(0x12) ? 1 : 0) | (down(0x10) ? 4 : 0) | (down(0x5B) || down(0x5C) ? 8 : 0);
    }

    static IntPtr Hook(int code, IntPtr wParam, IntPtr lParam)
    {
        if (code == 0)
        {
            int vk = Marshal.ReadInt32(lParam);
            int msg = wParam.ToInt32();
            if (msg == 0x100 || msg == 0x104) // WM_KEYDOWN, WM_SYSKEYDOWN
            {
                if (Swallowed.Contains(vk)) return (IntPtr)1;
                string hit = null;
                lock (Gate)
                {
                    if (!paused)
                    {
                        int mods = Mods();
                        foreach (var kv in Keys)
                            if (kv.Value[0] == mods && kv.Value[1] == vk) { hit = kv.Key; break; }
                    }
                }
                if (hit != null) { Swallowed.Add(vk); Send("hotkey " + hit); return (IntPtr)1; }
            }
            else if (Swallowed.Remove(vk)) return (IntPtr)1; // key-up (PrintScreen acts on key-up)
        }
        return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
    }

    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);

    // Topmost visible top-level window at (x, y), walking the z-order (EnumWindows is top to bottom)
    // and skipping windows of skipPid (SnapMark's own overlays, which may still be closing).
    static string WindowRect(int x, int y, uint skipPid)
    {
        string found = null;
        EnumWindows((h, l) =>
        {
            uint pid; int cloaked; RECT r;
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            GetWindowThreadProcessId(h, out pid);
            if (pid == skipPid) return true;
            if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true; // DWMWA_CLOAKED
            if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(h, out r);
            if (r.Right - r.Left < 2 || r.Bottom - r.Top < 2) return true;
            if (x < r.Left || x >= r.Right || y < r.Top || y >= r.Bottom) return true;
            found = string.Format("rect {0} {1} {2} {3}", r.Left, r.Top, r.Right, r.Bottom);
            return false;
        }, IntPtr.Zero);
        return found ?? "rect none";
    }

    [StructLayout(LayoutKind.Sequential)] struct CURSORINFO { public int cbSize, flags; public IntPtr hCursor; public POINT pt; }
    [StructLayout(LayoutKind.Sequential)] struct ICONINFO { public bool fIcon; public int xHotspot, yHotspot; public IntPtr hbmMask, hbmColor; }
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO ci);
    [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr h, out ICONINFO ii);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr icon, int w, int h, int step, IntPtr brush, int flags);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

    static string Grab(string path, bool cursor)
    {
        int l = GetSystemMetrics(76), t = GetSystemMetrics(77), w = GetSystemMetrics(78), h = GetSystemMetrics(79);
        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppRgb))
        {
            using (var g = Graphics.FromImage(bmp))
            {
                g.CopyFromScreen(l, t, 0, 0, new Size(w, h));
                var ci = new CURSORINFO { cbSize = Marshal.SizeOf(typeof(CURSORINFO)) };
                ICONINFO ii;
                if (cursor && GetCursorInfo(ref ci) && ci.flags == 1 && GetIconInfo(ci.hCursor, out ii))
                {
                    IntPtr hdc = g.GetHdc();
                    DrawIconEx(hdc, ci.pt.X - l - ii.xHotspot, ci.pt.Y - t - ii.yHotspot, ci.hCursor, 0, 0, 0, IntPtr.Zero, 3); // DI_NORMAL
                    g.ReleaseHdc(hdc);
                    if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
                    if (ii.hbmColor != IntPtr.Zero) DeleteObject(ii.hbmColor);
                }
            }
            bmp.Save(path, ImageFormat.Png);
        }
        return string.Format("grabbed {0} {1} {2} {3}", l, t, w, h);
    }

    // the program in front when the capture starts, for the file name ("Outlook")
    static string ForegroundApp()
    {
        try
        {
            uint pid;
            GetWindowThreadProcessId(GetForegroundWindow(), out pid);
            var p = System.Diagnostics.Process.GetProcessById((int)pid);
            string name = null;
            try { name = p.MainModule.FileVersionInfo.FileDescription; } catch { }
            if (string.IsNullOrWhiteSpace(name)) name = p.ProcessName;
            return "app " + name.Replace('\n', ' ').Replace('\r', ' ').Trim();
        }
        catch { return "app "; }
    }

    static void ReadCommands()
    {
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            string[] p = line.Trim().Split(' ');
            try
            {
                if (p[0] == "set" && p.Length == 4) lock (Gate) Keys[p[1]] = new[] { int.Parse(p[2]), int.Parse(p[3]) };
                else if (p[0] == "pause") lock (Gate) paused = true;
                else if (p[0] == "resume") lock (Gate) paused = false;
                else if (p[0] == "rect" && p.Length >= 3)
                    Send(WindowRect(int.Parse(p[1]), int.Parse(p[2]), p.Length > 3 ? uint.Parse(p[3]) : 0));
                else if (p[0] == "grab" && p.Length >= 2) Send(Grab(line.Trim().Substring(5), false));
                else if (p[0] == "grabc" && p.Length >= 2) Send(Grab(line.Trim().Substring(6), true));
                else if (p[0] == "app") Send(ForegroundApp());
            }
            catch (Exception e) { Send("error " + p[0] + " " + e.Message.Replace('\n', ' ')); }
        }
        Environment.Exit(0);
    }

    static void Main()
    {
        SetProcessDpiAwarenessContext((IntPtr)(-4)); // per-monitor v2: rects in physical pixels
        new Thread(ReadCommands) { IsBackground = true }.Start();
        proc = Hook;
        if (SetWindowsHookEx(13, proc, GetModuleHandle(null), 0) == IntPtr.Zero) { Send("error hook"); return; }
        Send("ready");
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { } // LL hooks need a message loop
    }
}
