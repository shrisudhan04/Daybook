// Opens Windows' own Share window (Nearby sharing, Outlook, WhatsApp, Teams...) for files or text from
// Onedesk. Electron has no way to open it, and Windows only opens it for a window of the program
// that asks, so this small program makes a tiny window over Onedesk and asks for it there.
//
//   share-file.exe <x> <y> <title> file <path> [<path>...]
//   share-file.exe <x> <y> <title> text        (the text comes on its input, so it never shows in
//                                              the list of running programs: it may hold a password)
//
// Writes one line, "shared", "closed" or "error <why>", and stops. Started by share.cjs.
// Built by scripts/build-desktop-key.mjs.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using Windows.Foundation;
using System.Windows.Forms;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;

static class ShareFile
{
    [ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDataTransferManagerInterop
    {
        IntPtr GetForWindow(IntPtr appWindow, [In] ref Guid riid);
        void ShowShareUIForWindow(IntPtr appWindow);
    }

    static readonly Guid DataTransferManagerId = new Guid("A5CAEE9B-8708-49D1-8D36-67D25A8DA00C");
    static bool answered;
    static Form window;

    static void Answer(string line)
    {
        if (answered) return;
        answered = true;
        Console.Out.WriteLine(line);
        Console.Out.Flush();
    }

    [STAThread]
    static int Main(string[] args)
    {
        bool files = args.Length >= 5 && args[3] == "file";
        bool text = args.Length >= 4 && args[3] == "text";
        if (!files && !text)
        {
            Answer("error Nothing to share.");
            return 2;
        }
        int x, y;
        int.TryParse(args[0], out x);
        int.TryParse(args[1], out y);
        string title = args[2];
        var rest = new List<string>();
        if (text)
        {
            using (var input = new System.IO.StreamReader(Console.OpenStandardInput(), new System.Text.UTF8Encoding(false)))
                rest.Add(input.ReadToEnd());
        }
        else for (int i = 4; i < args.Length; i++) rest.Add(args[i]);

        window = new Form
        {
            FormBorderStyle = FormBorderStyle.None,
            ShowInTaskbar = false,
            StartPosition = FormStartPosition.Manual,
            Location = new Point(x, y),
            Size = new Size(1, 1),
            TopMost = true,
            Opacity = 0.01,
        };
        window.Shown += delegate
        {
            try
            {
                var interop = (IDataTransferManagerInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
                Guid id = DataTransferManagerId;
                IntPtr pointer = interop.GetForWindow(window.Handle, ref id);
                var manager = (DataTransferManager)Marshal.GetObjectForIUnknown(pointer);
                Marshal.Release(pointer);
                manager.DataRequested += (sender, e) => Fill(e.Request, title, files, rest);
                interop.ShowShareUIForWindow(window.Handle);
                Console.Error.WriteLine("asked");
            }
            catch (Exception e)
            {
                Answer("error " + e.Message.Replace('\n', ' '));
                window.Close();
            }
        };
        // Never left behind: the Share window closes on its own long before this.
        var timer = new Timer { Interval = 30 * 60 * 1000 };
        timer.Tick += delegate { Answer("closed"); window.Close(); };
        timer.Start();
        Application.Run(window);
        Answer("closed");
        return 0;
    }

    static void Fill(DataRequest request, string title, bool files, List<string> rest)
    {
        Console.Error.WriteLine("requested");
        DataPackage package = request.Data;
        package.Properties.Title = title;
        package.ShareCompleted += (sender, e) => Done("shared");
        package.ShareCanceled += (sender, e) => Done("closed");
        if (!files)
        {
            package.SetText(rest[0]);
            return;
        }
        DataRequestDeferral later = request.GetDeferral();
        try
        {
            var items = new List<IStorageItem>();
            foreach (string path in rest) items.Add(Wait(StorageFile.GetFileFromPathAsync(path)));
            package.SetStorageItems(items);
            Console.Error.WriteLine("filled " + items.Count);
        }
        catch (Exception e)
        {
            request.FailWithDisplayText("The file couldn't be shared: " + e.Message);
        }
        finally
        {
            later.Complete();
        }
    }

    /** Waits for Windows to find the file (quick: it is on this computer). */
    static T Wait<T>(IAsyncOperation<T> work)
    {
        var until = DateTime.UtcNow.AddSeconds(20);
        while (work.Status == AsyncStatus.Started)
        {
            if (DateTime.UtcNow > until) throw new TimeoutException("Windows took too long to find the file.");
            System.Threading.Thread.Sleep(10);
        }
        if (work.Status != AsyncStatus.Completed) throw new InvalidOperationException("Windows couldn't find the file.");
        return work.GetResults();
    }

    static void Done(string line)
    {
        Answer(line);
        // The app it went to may still be reading the file: stay a little, then go.
        window.BeginInvoke((MethodInvoker)delegate
        {
            var wait = new Timer { Interval = line == "shared" ? 5000 : 200 };
            wait.Tick += delegate { Application.Exit(); };
            wait.Start();
        });
    }
}
