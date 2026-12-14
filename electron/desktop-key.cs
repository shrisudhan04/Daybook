// Opens Daybook with the D key while the Windows desktop is in front. Electron can't see which window
// is in front, so this small program does: Windows tells it when that changes, and only while it is
// the desktop does it claim D. It never sees any other key, or D in another program.
//
// Started by desktop-key.cjs with Daybook's process id. Writes a line for each press, and stops when
// its input closes, so it never outlives Daybook. Built by scripts/build-desktop-key.mjs.
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class DesktopKey
{
    const int WM_HOTKEY = 0x0312, WM_TIMER = 0x0113, HOTKEY_ID = 1;
    const uint MOD_NOREPEAT = 0x4000, VK_D = 0x44;
    const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_OBJECT_FOCUS = 0x8005;

    delegate void WinEventProc(IntPtr hook, uint evt, IntPtr window, int idObject, int idChild, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)]
    struct Msg { public IntPtr window; public uint message; public IntPtr wParam, lParam; public uint time; public int x, y; }

    [StructLayout(LayoutKind.Sequential)]
    struct GuiThreadInfo
    {
        public int size, flags;
        public IntPtr active, focus, capture, menuOwner, moveSize, caret;
        public int left, top, right, bottom;
    }

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window, int id);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg msg, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref Msg msg);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GuiThreadInfo info);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module, WinEventProc proc, uint process, uint thread, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr window, IntPtr id, uint ms, IntPtr proc);
    [DllImport("user32.dll")] static extern bool KillTimer(IntPtr window, IntPtr id);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int process);

    // Kept here, so they aren't cleaned up while in use.
    static readonly WinEventProc onFront = delegate(IntPtr hook, uint evt, IntPtr window, int idObject, int idChild, uint thread, uint time)
    {
        Claim(OnDesktop(window)); // GetForegroundWindow can still give the window before this one
        CheckSoon();
    };
    static readonly WinEventProc onFocus = delegate { CheckSoon(); };
    static IntPtr timer;
    static bool claimed;
    static IntPtr focusHook;

    static string ClassOf(IntPtr window)
    {
        var name = new StringBuilder(64);
        GetClassName(window, name, name.Capacity);
        return name.ToString();
    }

    /// The desktop is in front and no icon is being renamed. Also follows the focus there, to notice renaming.
    static bool OnDesktop(IntPtr front)
    {
        var cls = front == IntPtr.Zero ? "" : ClassOf(front);
        var desktop = cls == "Progman" || cls == "WorkerW";
        uint process = 0, thread = desktop ? GetWindowThreadProcessId(front, out process) : 0;
        if (desktop && focusHook == IntPtr.Zero) focusHook = SetWinEventHook(EVENT_OBJECT_FOCUS, EVENT_OBJECT_FOCUS, IntPtr.Zero, onFocus, process, 0, 0);
        else if (!desktop && focusHook != IntPtr.Zero)
        {
            UnhookWinEvent(focusHook);
            focusHook = IntPtr.Zero;
        }
        if (!desktop) return false;
        var info = new GuiThreadInfo();
        info.size = Marshal.SizeOf(info);
        return !GetGUIThreadInfo(thread, ref info) || info.focus == IntPtr.Zero || ClassOf(info.focus) != "Edit";
    }

    /// Looks again once things have settled.
    static void CheckSoon() { timer = SetTimer(IntPtr.Zero, timer, 100, IntPtr.Zero); }

    static void Claim(bool want)
    {
        if (want == claimed) return;
        if (want) claimed = RegisterHotKey(IntPtr.Zero, HOTKEY_ID, MOD_NOREPEAT, VK_D);
        else claimed = !UnregisterHotKey(IntPtr.Zero, HOTKEY_ID);
    }

    static void Main(string[] args)
    {
        int daybook;
        if (args.Length == 0 || !int.TryParse(args[0], out daybook)) return;

        var input = Console.OpenStandardInput();
        var output = Console.OpenStandardOutput();
        var watch = new Thread(() =>
        {
            var buffer = new byte[16];
            try { while (input.Read(buffer, 0, buffer.Length) > 0) { } } catch { }
            Environment.Exit(0);
        });
        watch.IsBackground = true;
        watch.Start();

        SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, onFront, 0, 0, 0);
        CheckSoon();

        Msg msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
        {
            if (msg.message == WM_TIMER)
            {
                KillTimer(IntPtr.Zero, timer);
                timer = IntPtr.Zero;
                Claim(OnDesktop(GetForegroundWindow()));
            }
            else if (msg.message == WM_HOTKEY && claimed)
            {
                AllowSetForegroundWindow(daybook); // so its window may come to the front
                Claim(false); // D belongs to Daybook's window now, whatever happens next
                // On its own thread: waiting here would keep Windows from telling that another window came to the front.
                ThreadPool.QueueUserWorkItem(delegate { try { output.WriteByte((byte)'\n'); } catch { } });
            }
            DispatchMessage(ref msg);
        }
    }
}
