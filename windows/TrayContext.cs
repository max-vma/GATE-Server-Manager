using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Gate.Launcher
{
    internal sealed class TrayContext : ApplicationContext
    {
        private readonly BackendProcess backend;
        private readonly NotifyIcon icon;
        private readonly System.Windows.Forms.Timer timer;
        private readonly EventWaitHandle reopen;
        private readonly ToolStripMenuItem status;
        private readonly ToolStripMenuItem open;
        private readonly ToolStripMenuItem logs;
        private bool pendingOpen;
        private bool initialized;
        private bool exiting;
        private bool configuring;
        private int ticks;

        internal TrayContext(string root, EventWaitHandle reopenEvent, bool openPanel)
        {
            reopen = reopenEvent;
            pendingOpen = openPanel;
            backend = new BackendProcess(root, Path.Combine(root, "backend.json"));
            status = new ToolStripMenuItem("Backend: starting") { Enabled = false };
            open = new ToolStripMenuItem("Открыть панель", null, delegate { OpenPanel(); }) { Enabled = false };
            logs = new ToolStripMenuItem("Журналы менеджера", null, delegate { OpenLogs(); }) { Enabled = false };
            var startup = CreateStartupItem(root);
            var menu = new ContextMenuStrip();
            menu.Items.AddRange(new ToolStripItem[] { status, open, logs, startup, new ToolStripSeparator(),
                new ToolStripMenuItem("Выход из менеджера…", null, delegate { Shutdown(); }) });
            icon = new NotifyIcon { Icon = SystemIcons.Application, Text = "GATE — starting", ContextMenuStrip = menu, Visible = true };
            icon.DoubleClick += delegate { OpenPanel(); };
            timer = new System.Windows.Forms.Timer { Interval = 250 };
            timer.Tick += delegate { Tick(); };
            try { backend.Start(); timer.Start(); }
            catch { Dispose(); throw; }
        }

        private void Tick()
        {
            if (reopen.WaitOne(0)) pendingOpen = true;
            if (backend.HasExited)
            {
                status.Text = "Backend: stopped (code " + backend.ExitCode + ")";
                icon.Text = "GATE — backend stopped";
                open.Enabled = false;
                if (exiting) { ExitThread(); return; }
                if (!initialized) FailStartup();
                return;
            }
            if (exiting) return;
            if (!initialized && backend.WaitUntilReady(0))
            {
                initialized = true;
                open.Enabled = logs.Enabled = true;
                status.Text = "Backend: ready (not game readiness)";
                icon.Text = "GATE — backend ready";
            }
            if (!initialized && ++ticks >= 120) { FailStartup(); return; }
            if (initialized && pendingOpen) { pendingOpen = false; OpenPanel(); }
        }

        private void FailStartup()
        {
            exiting = true;
            backend.RequestShutdown();
            status.Text = "Backend: failed; waiting for cleanup";
            MessageBox.Show("Backend не подтвердил готовность. Проверьте backend.json, права на каталоги и занятость порта. Чужая панель не будет открыта.",
                "GATE", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private void OpenPanel()
        {
            if (!initialized || exiting || configuring || backend.HasExited) return;
            configuring = true;
            try
            {
                if (!backend.AdminConfigured && !PasswordSetup.Show(backend)) return;
                Open(backend.Origin + "/");
            }
            finally { configuring = false; }
        }

        private void OpenLogs()
        {
            if (!initialized) return;
            Open(Path.Combine(backend.DataDirectory, "logs"));
        }

        private static void Open(string target)
        {
            try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
            catch (Exception) { MessageBox.Show("Не удалось открыть браузер или каталог.", "GATE"); }
        }

        private void Shutdown()
        {
            if (exiting) return;
            if (MessageBox.Show("Выйти из менеджера? Игра НЕ будет остановлена или сохранена. Мониторинг, автоперезапуск и продление UPnP прекратятся. Сначала сохраните мир в игре.",
                "GATE", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            exiting = true;
            open.Enabled = false;
            status.Text = "Backend: draining; game is not stopped";
            backend.RequestShutdown();
        }

        private static ToolStripMenuItem CreateStartupItem(string root)
        {
            string executable = Path.Combine(root, "GATE.exe");
            string command = "\"" + executable + "\" --autostart";
            var item = new ToolStripMenuItem("Запускать менеджер при входе в Windows") { CheckOnClick = false };
            using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                item.Checked = key != null && Object.Equals(key.GetValue("GATEServerManager"), command);
            item.Click += delegate
            {
                try
                {
                    using (var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                    {
                        object current = key.GetValue("GATEServerManager");
                        if (current != null && !Object.Equals(current, command))
                            throw new InvalidOperationException("Autostart belongs to another installation.");
                        if (item.Checked) key.DeleteValue("GATEServerManager", false);
                        else key.SetValue("GATEServerManager", command, RegistryValueKind.String);
                    }
                    item.Checked = !item.Checked;
                }
                catch (Exception) { MessageBox.Show("Не удалось изменить автозапуск. Возможно, запись принадлежит другой установке GATE.", "GATE"); }
            };
            return item;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                timer.Stop(); timer.Dispose();
                icon.Visible = false; icon.Dispose();
                backend.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
