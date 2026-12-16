// Skilltimate exam guard. User-mode only: no service, driver, admin rights or registry policy.
// The exam app it starts shows the live LMS; this program only owns the Windows desktop and keys.
// run:     creates a separate Windows desktop, starts the exam app on it, switches to it once the
//          app reports ready, blocks task-switching keys there and switches back when the app ends.
// watch:   independent safety net that returns to the normal desktop if the guard itself dies.
// restore: manual return to the normal desktop.
// status:  exit code 0 = normal desktop showing, 10 = exam desktop, 11 = Windows secure screen.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Guard
{
    const string Prefix = "SkilltimateExam-";

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr devmode, uint flags, uint access, IntPtr sa);
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr OpenDesktopW(string name, uint flags, bool inherit, uint access);
    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool SwitchDesktop(IntPtr desktop);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool SetThreadDesktop(IntPtr desktop);
    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr GetThreadDesktop(uint threadId);
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool GetUserObjectInformationW(IntPtr handle, int index, StringBuilder buffer, int bytes, out int needed);
    [DllImport("kernel32.dll")]
    static extern uint GetCurrentThreadId();

    delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr SetWindowsHookExW(int id, HookProc proc, IntPtr module, uint threadId);
    [DllImport("user32.dll")]
    static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")]
    static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll")]
    static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")]
    static extern int GetMessageW(out MSG message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")]
    static extern bool PostThreadMessageW(uint threadId, uint message, IntPtr w, IntPtr l);
    [DllImport("user32.dll")]
    static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")]
    static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")]
    static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr GetModuleHandleW(string name);

    delegate bool EnumProc(IntPtr window, IntPtr l);
    [DllImport("user32.dll")]
    static extern bool EnumDesktopWindows(IntPtr desktop, EnumProc proc, IntPtr l);
    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")]
    static extern bool PostMessageW(IntPtr window, uint message, IntPtr w, IntPtr l);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcessW(string app, StringBuilder command, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
    [DllImport("kernel32.dll")]
    static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll")]
    static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll")]
    static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, uint processId);
    [DllImport("kernel32.dll")]
    static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObjectW(IntPtr sa, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int kind, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll")]
    static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);

    [StructLayout(LayoutKind.Sequential)]
    struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
    [StructLayout(LayoutKind.Sequential)]
    struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct STARTUPINFO
    {
        public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit;
        public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS { public ulong a, b, c, d, e, f; }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION Basic; public IO_COUNTERS Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    static readonly object logLock = new object(), switchLock = new object();
    static string logFile;
    static IntPtr desk, job, hook;
    static string deskName;
    static uint hookThreadId;
    static HookProc hookProc;
    static EnumProc enumProc;
    static volatile bool stop, emergency, switched;
    static int blocked, silent, intruders;
    static readonly BlockingCollection<string> outbox = new BlockingCollection<string>();
    static readonly ManualResetEvent ready = new ManualResetEvent(false);
    static readonly ManualResetEvent splashUp = new ManualResetEvent(false);
    static readonly HashSet<uint> ours = new HashSet<uint>();
    static readonly Dictionary<uint, int> foreign = new Dictionary<uint, int>();
    static readonly string[] system = { "csrss", "dwm", "winlogon", "ctfmon", "textinputhost", "osk", "fontdrvhost" };
    static Form splash;
    static bool selfTest;

    static void Log(string text)
    {
        if (logFile == null) return;
        try { lock (logLock) File.AppendAllText(logFile, DateTime.Now.ToString("HH:mm:ss.fff") + " " + text + "\r\n"); } catch { }
    }

    static string Name(IntPtr handle)
    {
        if (handle == IntPtr.Zero) return null;
        StringBuilder buffer = new StringBuilder(260);
        int needed;
        return GetUserObjectInformationW(handle, 2, buffer, 520, out needed) ? buffer.ToString() : null;
    }

    // Null while Windows shows its own secure screen (Ctrl+Alt+Del, UAC, lock).
    static string InputName()
    {
        IntPtr handle = OpenInputDesktop(0, false, 0x0001);
        if (handle == IntPtr.Zero) return null;
        string name = Name(handle);
        CloseDesktop(handle);
        return name;
    }

    static bool SwitchTo(string name)
    {
        IntPtr handle = OpenDesktopW(name, 0, false, 0x0100 | 0x0001);
        if (handle == IntPtr.Zero) return false;
        bool ok = SwitchDesktop(handle);
        CloseDesktop(handle);
        return ok;
    }

    static bool Restore(string original)
    {
        for (int i = 0; i < 240; i++)
        {
            string now = InputName();
            if (now != null && !now.StartsWith(Prefix)) return true;
            if (SwitchTo(original)) return true;
            Thread.Sleep(250);
        }
        return false;
    }

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length >= 1 && args[0] == "restore") return Restore("Default") ? 0 : 1;
            if (args.Length >= 1 && args[0] == "status") { string now = InputName(); return now == null ? 11 : now.StartsWith(Prefix) ? 10 : 0; }
            if (args.Length >= 3 && args[0] == "watch") return Watch(int.Parse(args[1]), args[2]);
            if (args.Length >= 3 && args[0] == "run") return Run(args);
            return 2;
        }
        catch (Exception error) { Log("fatal " + error); return 1; }
    }

    static int Watch(int processId, string original)
    {
        try { Process.GetProcessById(processId).WaitForExit(); } catch { }
        return Restore(original) ? 0 : 1;
    }

    static string Quote(string value)
    {
        return value.Length > 0 && value.IndexOfAny(new[] { ' ', '\t', '"' }) < 0 ? value : "\"" + value.Replace("\"", "\\\"") + "\"";
    }

    static int Fail(bool quiet, string text)
    {
        Log("fail " + text);
        CloseSplash();
        if (!quiet) MessageBox.Show(text, "Skilltimate Exams", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        return 3;
    }

    static int Run(string[] args)
    {
        bool noSwitch = false, quiet = false; int maxSeconds = 0, i = 1;
        for (; i < args.Length && args[i] != "--"; i++)
        {
            if (args[i] == "--no-switch") noSwitch = true;
            else if (args[i] == "--quiet") quiet = true;
            else if (args[i] == "--selftest") selfTest = true;
            else if (args[i] == "--max-seconds" && i + 1 < args.Length) maxSeconds = int.Parse(args[++i]);
            else return 2;
        }
        if (++i >= args.Length) return 2;
        StringBuilder command = new StringBuilder();
        for (int k = i; k < args.Length; k++) command.Append(k > i ? " " : "").Append(Quote(args[k]));

        bool first;
        Mutex mutex = new Mutex(true, "Local\\SkilltimateExamsSecureGuard", out first);
        if (!first) return 0;
        try
        {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Skilltimate Exams");
            Directory.CreateDirectory(folder);
            logFile = Path.Combine(folder, "guard.log");
            File.WriteAllText(logFile, "");
        }
        catch { logFile = null; }

        int self = Process.GetCurrentProcess().Id;
        string original = Name(GetThreadDesktop(GetCurrentThreadId())) ?? "Default";
        deskName = Prefix + self;
        Log("start windows=" + Environment.OSVersion.Version + " original=" + original + " noSwitch=" + noSwitch);
        desk = CreateDesktopW(deskName, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
        if (desk == IntPtr.Zero) return Fail(quiet, "Windows could not create the exam desktop (error " + Marshal.GetLastWin32Error() + "). Restart the PC and try again.");

        IntPtr process = IntPtr.Zero;
        uint exit = 0;
        bool timedOut = false, hung = false, started = false;
        try
        {
            string pipeName = "skilltimate-guard-" + Guid.NewGuid().ToString("N");
            NamedPipeServerStream pipe = new NamedPipeServerStream(pipeName, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
            Environment.SetEnvironmentVariable("SKILLTIMATE_GUARD", pipeName);

            job = CreateJobObjectW(IntPtr.Zero, null);
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            limits.Basic.LimitFlags = 0x2000; // end the exam app if the guard ends
            if (job == IntPtr.Zero || !SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)))
                return Fail(quiet, "Windows could not prepare the exam session (error " + Marshal.GetLastWin32Error() + ").");

            if (!noSwitch)
            {
                if (!quiet) ShowSplash();
                ProcessStartInfo watch = new ProcessStartInfo(Application.ExecutablePath, "watch " + self + " " + Quote(original));
                watch.UseShellExecute = false; watch.CreateNoWindow = true;
                Process.Start(watch);
            }

            STARTUPINFO si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
            si.lpDesktop = "WinSta0\\" + deskName;
            PROCESS_INFORMATION pi;
            if (!CreateProcessW(null, command, IntPtr.Zero, IntPtr.Zero, false, 0x4, IntPtr.Zero, null, ref si, out pi))
                return Fail(quiet, "Skilltimate Exams could not start (error " + Marshal.GetLastWin32Error() + "). Reinstall the app.");
            process = pi.hProcess;
            if (!AssignProcessToJobObject(job, process)) Log("job assign failed " + Marshal.GetLastWin32Error());
            ResumeThread(pi.hThread);
            CloseHandle(pi.hThread);
            Log("app pid=" + pi.dwProcessId);

            IAsyncResult waiting = pipe.BeginWaitForConnection(null, null);
            bool connected = false;
            Stopwatch clock = Stopwatch.StartNew();
            while (!ready.WaitOne(0))
            {
                if (WaitForSingleObject(process, 100) == 0)
                {
                    GetExitCodeProcess(process, out exit);
                    return Fail(quiet, "Skilltimate Exams closed before the exam room opened (code " + exit + "). Open it again.");
                }
                if (!connected && waiting.IsCompleted)
                {
                    pipe.EndWaitForConnection(waiting);
                    connected = true;
                    Start(delegate { Reader(pipe); });
                    Start(delegate { Sender(pipe); });
                }
                if (clock.ElapsedMilliseconds > 45000)
                    return Fail(quiet, "The exam room did not open in time. Close other heavy apps and open Skilltimate Exams again.");
            }
            started = true;
            if (!noSwitch)
            {
                if (!SwitchDesktop(desk))
                    return Fail(quiet, "Windows refused to open the exam desktop (error " + Marshal.GetLastWin32Error() + ").");
                switched = true;
            }
            CloseSplash();
            Log("locked input=" + InputName());
            Start(Keys);
            Start(Monitor);
            outbox.Add("locked");

            clock.Restart();
            while (WaitForSingleObject(process, 100) != 0)
            {
                if (emergency)
                {
                    Log("emergency exit");
                    outbox.Add("emergency");
                    WaitForSingleObject(process, 4000);
                    break;
                }
                if (maxSeconds > 0 && clock.ElapsedMilliseconds > maxSeconds * 1000L) { timedOut = true; Log("test limit reached"); break; }
                if (Interlocked.Increment(ref silent) > 300) { hung = true; Log("app stopped responding"); break; }
            }
            GetExitCodeProcess(process, out exit);
            Log("end exit=" + exit + " blocked=" + blocked);
        }
        finally
        {
            lock (switchLock) stop = true;
            if (hookThreadId != 0) PostThreadMessageW(hookThreadId, 0x0012, IntPtr.Zero, IntPtr.Zero);
            if (switched) Log("restore " + Restore(original) + " input=" + InputName());
            if (job != IntPtr.Zero) TerminateJobObject(job, 1);
            if (process != IntPtr.Zero) { WaitForSingleObject(process, 3000); CloseHandle(process); }
            CloseDesktop(desk);
            CloseSplash();
            GC.KeepAlive(mutex);
        }
        if (started && !quiet && (hung || (exit != 0 && exit != 259 && !timedOut && !emergency)))
            MessageBox.Show("Skilltimate Exams closed unexpectedly. Answers saved before this are kept. Open the app again to continue.", "Skilltimate Exams", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        return timedOut ? 4 : 0;
    }

    static void Start(ThreadStart work)
    {
        Thread thread = new Thread(delegate () { try { work(); } catch (Exception error) { Log("thread " + error.Message); } });
        thread.IsBackground = true;
        thread.Start();
    }

    static void Reader(Stream pipe)
    {
        StreamReader reader = new StreamReader(pipe, new UTF8Encoding(false));
        string line;
        while ((line = reader.ReadLine()) != null)
        {
            Interlocked.Exchange(ref silent, 0);
            if (line == "ready") ready.Set();
            else if (line.StartsWith("note ") && line.Length < 200) Log(line);
            else if (line == "selftest" && selfTest) Start(SelfTest);
            else if (selfTest && (line.StartsWith("click ") || line.StartsWith("press ") || line.StartsWith("chord "))) { string order = line; Start(delegate { Real(order); }); }
        }
    }

    static void Sender(Stream pipe)
    {
        byte[] bytes;
        foreach (string line in outbox.GetConsumingEnumerable())
        {
            bytes = Encoding.UTF8.GetBytes(line + "\n");
            pipe.Write(bytes, 0, bytes.Length);
            pipe.Flush();
        }
    }

    static IntPtr OnKey(int code, IntPtr w, IntPtr l)
    {
        if (code == 0)
        {
            KBDLLHOOKSTRUCT key = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(l, typeof(KBDLLHOOKSTRUCT));
            bool alt = (key.flags & 0x20) != 0 || (GetAsyncKeyState(0x12) & 0x8000) != 0;
            bool ctrl = (GetAsyncKeyState(0x11) & 0x8000) != 0;
            bool shift = (GetAsyncKeyState(0x10) & 0x8000) != 0;
            string label = null;
            switch (key.vkCode)
            {
                case 0x5B: case 0x5C: label = "Windows key"; break;
                case 0x2C: label = "Print Screen"; break;
                case 0x09: if (alt) label = "Alt+Tab"; break;
                case 0x1B: if (alt) label = "Alt+Esc"; else if (ctrl) label = shift ? "Ctrl+Shift+Esc" : "Ctrl+Esc"; break;
                case 0x73: if (alt) label = "Alt+F4"; break;
                case 0x20: if (alt) label = "Alt+Space"; break;
                case 0x51: if (ctrl && alt && shift) { emergency = true; return (IntPtr)1; } break;
            }
            if (label != null)
            {
                int message = w.ToInt32();
                if (message == 0x0100 || message == 0x0104) { Interlocked.Increment(ref blocked); outbox.Add("key " + label); }
                return (IntPtr)1;
            }
        }
        return CallNextHookEx(hook, code, w, l);
    }

    static void Keys()
    {
        if (!SetThreadDesktop(desk)) { Log("keys: desktop error " + Marshal.GetLastWin32Error()); outbox.Add("nokeys"); return; }
        hookProc = OnKey;
        hook = SetWindowsHookExW(13, hookProc, GetModuleHandleW(null), 0);
        if (hook == IntPtr.Zero) { Log("keys: hook error " + Marshal.GetLastWin32Error()); outbox.Add("nokeys"); return; }
        hookThreadId = GetCurrentThreadId();
        Log("keys blocked on " + Name(GetThreadDesktop(hookThreadId)));
        MSG message;
        while (GetMessageW(out message, IntPtr.Zero, 0, 0) > 0) { }
        UnhookWindowsHookEx(hook);
    }

    static void Tap(byte key, bool up)
    {
        keybd_event(key, 0, up ? 2u : 0u, UIntPtr.Zero);
        Thread.Sleep(40);
    }

    // Presses Alt+Tab and the Windows key on the exam desktop and reports how many were swallowed.
    static void SelfTest()
    {
        int before = blocked;
        string input = InputName();
        if (switched && input == deskName && SetThreadDesktop(desk))
        {
            Tap(0x12, false); Tap(0x09, false); Tap(0x09, true); Tap(0x12, true);
            Tap(0x5B, false); Tap(0x5B, true);
            Thread.Sleep(300);
        }
        Log("selftest input=" + input + " blocked=" + (blocked - before));
        outbox.Add("selftest " + (blocked - before));
    }

    // QA only (--selftest): a real mouse click or key press on the exam desktop, as a student would make.
    static void Real(string order)
    {
        string[] part = order.Split(' ');
        string input = InputName();
        bool done = false;
        if (switched && input == deskName && SetThreadDesktop(desk))
        {
            if (part[0] == "click")
            {
                SetCursorPos(int.Parse(part[1]), int.Parse(part[2]));
                Thread.Sleep(120);
                mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
                Thread.Sleep(60);
                mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
            }
            else if (part[0] == "chord")
            {
                for (int k = 1; k < part.Length; k++) Tap(byte.Parse(part[k]), false);
                for (int k = part.Length - 1; k >= 1; k--) Tap(byte.Parse(part[k]), true);
            }
            else { Tap(byte.Parse(part[1]), false); Tap(byte.Parse(part[1]), true); }
            done = true;
        }
        Log("real " + order + " done=" + done);
    }

    static bool OnWindow(IntPtr window, IntPtr l)
    {
        if (!IsWindowVisible(window)) return true;
        uint id;
        GetWindowThreadProcessId(window, out id);
        if (id == 0 || id == (uint)Process.GetCurrentProcess().Id || ours.Contains(id)) return true;
        bool inside = false;
        IntPtr handle = OpenProcess(0x1000, false, id);
        if (handle != IntPtr.Zero) { IsProcessInJob(handle, job, out inside); CloseHandle(handle); }
        if (inside) { ours.Add(id); return true; }
        string name = "another app";
        try { name = Process.GetProcessById((int)id).ProcessName; } catch { }
        if (Array.IndexOf(system, name.ToLowerInvariant()) >= 0) { ours.Add(id); return true; }
        intruders++;
        int seen;
        foreign.TryGetValue(id, out seen);
        foreign[id] = ++seen;
        if (seen == 1) { Log("foreign window " + name); outbox.Add("foreign " + name); }
        PostMessageW(window, 0x0010, IntPtr.Zero, IntPtr.Zero);
        if (seen == 6)
        {
            handle = OpenProcess(0x0001, false, id);
            if (handle != IntPtr.Zero) { Log("closed " + name + " " + TerminateProcess(handle, 1)); CloseHandle(handle); }
        }
        return true;
    }

    static void Monitor()
    {
        bool away = false, intruder = false; int strikes = 0;
        enumProc = OnWindow;
        while (!stop)
        {
            Thread.Sleep(300);
            // Anything that is not the exam app and shows a window on the exam desktop is closed;
            // the app keeps the paper hidden until the desktop is clear again.
            intruders = 0;
            EnumDesktopWindows(desk, enumProc, IntPtr.Zero);
            if (intruders > 0 != intruder) { intruder = !intruder; Log(intruder ? "intruder" : "clear"); outbox.Add(intruder ? "intruder" : "clear"); }
            if (!switched) continue;
            string input = InputName();
            if (stop) break;
            if (input == deskName)
            {
                if (away) { away = false; Log("back"); outbox.Add("back"); }
                strikes = 0;
                continue;
            }
            if (!away) { away = true; Log("away " + (input ?? "windows-secure-screen")); outbox.Add("away"); }
            // Another ordinary desktop is showing: bring the exam back. Never fight Windows' own secure screen.
            if (input != null && ++strikes >= 2) lock (switchLock) { if (!stop) Log("return to exam " + SwitchDesktop(desk)); }
        }
    }

    static void ShowSplash()
    {
        Thread thread = new Thread(delegate ()
        {
            Form form = new Form();
            form.FormBorderStyle = FormBorderStyle.None; form.StartPosition = FormStartPosition.CenterScreen;
            form.Size = new Size(470, 150); form.BackColor = Color.FromArgb(234, 227, 255);
            form.TopMost = true; form.ShowInTaskbar = false;
            Label title = new Label();
            title.Text = "Opening your exam room…"; title.Font = new Font("Segoe UI", 15f, FontStyle.Bold);
            title.ForeColor = Color.FromArgb(25, 25, 42); title.SetBounds(30, 36, 420, 36);
            Label note = new Label();
            note.Text = "Other apps stay open in the background. Use Exit secure mode or Finish & exit to return to Windows.";
            note.Font = new Font("Segoe UI", 9.5f); note.ForeColor = Color.FromArgb(51, 53, 78); note.SetBounds(31, 80, 420, 44);
            form.Controls.Add(title); form.Controls.Add(note);
            form.Shown += delegate { splashUp.Set(); };
            splash = form;
            Application.Run(form);
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.IsBackground = true;
        thread.Start();
    }

    static void CloseSplash()
    {
        Form form = splash;
        if (form == null) return;
        splash = null;
        splashUp.WaitOne(2000);
        try { form.BeginInvoke((MethodInvoker)delegate { form.Close(); }); } catch { }
    }
}