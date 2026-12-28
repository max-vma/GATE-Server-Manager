using System;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace Gate.Launcher
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            string root = AppDomain.CurrentDomain.BaseDirectory;
            try
            {
                if (args.Length == 1 && args[0] == "--test-single-instance")
                    return TestSingleInstance(root);
                if (args.Length == 2 && args[0] == "--instance-client")
                {
                    using (var instance = new SingleInstance(args[1]))
                    {
                        if (instance.IsOwner) return 4;
                        instance.Reopen.Set();
                        return 0;
                    }
                }
                if (args.Length == 2 && args[0] == "--smoke-test")
                    return SmokeTest(root, args[1]);
                if (args.Length > 1 || (args.Length == 1 && args[0] != "--autostart"))
                    throw new InvalidOperationException("Unsupported launcher arguments.");
                return Run(root, args.Length == 0);
            }
            catch (Exception)
            {
                if (args.Length > 0 && (args[0] == "--smoke-test" || args[0] == "--test-single-instance" || args[0] == "--instance-client"))
                    return 1;
                MessageBox.Show("GATE could not start. Check the portable files, backend.json, permissions and port. No game was started by the launcher.",
                    "GATE", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        private static int Run(string root, bool openPanel)
        {
            using (var instance = new SingleInstance(root))
            {
                if (!instance.IsOwner) { instance.Reopen.Set(); return 0; }
                EnsureConfiguration(root);
                using (var tray = new TrayContext(root, instance.Reopen, openPanel))
                    Application.Run(tray);
            }
            return 0;
        }

        private static void EnsureConfiguration(string root)
        {
            string file = Path.Combine(root, "backend.json");
            if (File.Exists(file)) return;
            string json = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(
                new { dataDirectory = Path.Combine(root, "data") });
            using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write))
            using (var writer = new StreamWriter(stream, new UTF8Encoding(false))) writer.Write(json);
        }

        private static int SmokeTest(string root, string config)
        {
            using (var backend = new BackendProcess(root, Path.GetFullPath(config)))
            {
                backend.Start();
                bool success = backend.WaitUntilReady(30000);
                success = success && Directory.Exists(backend.DataDirectory);
                if (success && !backend.AdminConfigured)
                {
                    // Synthetic first-run setup only in explicit smoke mode; never print this password.
                    byte[] bytes = new byte[24];
                    using (var random = System.Security.Cryptography.RandomNumberGenerator.Create()) random.GetBytes(bytes);
                    success = backend.SetupAdmin(Convert.ToBase64String(bytes) + "-пароль");
                }
                backend.RequestShutdown();
                bool stopped = backend.WaitForExit(30000);
                if (!success) return 2;
                return stopped && backend.ExitCode == 0 ? 0 : 3;
            }
        }

        private static int TestSingleInstance(string root)
        {
            string key = Path.Combine(root, Guid.NewGuid().ToString("N"));
            using (var owner = new SingleInstance(key))
            {
                if (!owner.IsOwner) return 5;
                var start = new System.Diagnostics.ProcessStartInfo
                {
                    FileName = Path.Combine(root, "GATE.exe"),
                    Arguments = "--instance-client \"" + key + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                using (var client = System.Diagnostics.Process.Start(start))
                {
                    if (!owner.Reopen.WaitOne(10000) || !client.WaitForExit(10000)) return 6;
                    return client.ExitCode;
                }
            }
        }
    }
}
