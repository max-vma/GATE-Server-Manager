using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;

namespace Gate.Launcher
{
    internal sealed class BackendProcess : IDisposable
    {
        private readonly Process process;
        private readonly string token;
        private readonly ManualResetEvent ready = new ManualResetEvent(false);
        private readonly ManualResetEvent configured = new ManualResetEvent(false);
        private readonly object inputLock = new object();
        private StreamWriter input;
        private volatile bool verified;
        private volatile bool stopping;
        internal string Origin { get; private set; }
        internal string DataDirectory { get; private set; }
        internal bool AdminConfigured { get; private set; }
        internal bool HasExited { get { return process.HasExited; } }
        internal int ExitCode { get { return process.ExitCode; } }

        internal BackendProcess(string root, string config)
        {
            byte[] bytes = new byte[32];
            using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
            token = BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
            process = new Process();
            process.StartInfo = new ProcessStartInfo
            {
                FileName = Path.Combine(root, "runtime", "node.exe"),
                Arguments = Quote(Path.Combine(root, "out", "backend", "index.js")) + " --launcher --config " + Quote(config),
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = new System.Text.UTF8Encoding(false),
                StandardErrorEncoding = new System.Text.UTF8Encoding(false)
            };
        }

        internal void Start()
        {
            process.Start();
            input = new StreamWriter(process.StandardInput.BaseStream, new System.Text.UTF8Encoding(false));
            // Reads are bounded; neither stderr nor the private handshake is written to disk.
            ThreadPool.QueueUserWorkItem(delegate { ReadOutput(); });
            ThreadPool.QueueUserWorkItem(delegate { DrainErrors(); });
            Send("initialize");
        }

        private void ReadOutput()
        {
            try
            {
                var line = new System.Text.StringBuilder();
                int next;
                while ((next = process.StandardOutput.Read()) != -1)
                {
                    if (next == '\n')
                    {
                        HandleReady(line.ToString());
                        line.Clear();
                    }
                    else if (line.Length < 8192) line.Append((char)next);
                    else { RequestShutdown(); break; }
                }
            }
            catch (Exception) { }
            finally { ready.Set(); configured.Set(); }
        }

        private void DrainErrors()
        {
            try { while (process.StandardError.Read() != -1) { } }
            catch (Exception) { }
        }

        private void HandleReady(string line)
        {
            if (stopping) return;
            var message = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(line);
            if ((string)message["token"] != token)
                throw new InvalidDataException("Invalid backend identity.");
            if (verified)
            {
                if ((string)message["type"] != "admin-configured")
                    throw new InvalidDataException("Unexpected backend response.");
                if ((bool)message["ok"]) AdminConfigured = true;
                configured.Set();
                return;
            }
            if ((string)message["type"] != "ready") throw new InvalidDataException("Missing backend identity.");
            string origin = (string)message["origin"];
            Uri uri = new Uri(origin);
            if (uri.Scheme != "http" || uri.Host != "127.0.0.1" || uri.AbsolutePath != "/" ||
                uri.UserInfo != "" || uri.Query != "" || uri.Fragment != "")
                throw new InvalidDataException("Tray requires a loopback HTTP origin.");
            var request = (HttpWebRequest)WebRequest.Create(origin + "/health");
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.Timeout = 5000;
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
            {
                char[] buffer = new char[4097];
                int count = reader.ReadBlock(buffer, 0, buffer.Length);
                if (count > 4096) throw new InvalidDataException("Health response too large.");
                var health = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(new string(buffer, 0, count));
                if ((string)health["service"] != "gate-backend" || !(bool)health["ready"] ||
                    (string)health["instance"] != (string)message["instance"])
                    throw new InvalidDataException("Health identity mismatch.");
            }
            Origin = origin;
            DataDirectory = (string)message["dataDirectory"];
            AdminConfigured = (bool)message["adminConfigured"];
            verified = true;
            ready.Set();
        }

        internal bool WaitUntilReady(int milliseconds) { return ready.WaitOne(milliseconds) && verified && !process.HasExited; }
        internal bool WaitForExit(int milliseconds) { return process.WaitForExit(milliseconds); }

        internal bool SetupAdmin(string password)
        {
            if (!verified || stopping || AdminConfigured) return false;
            configured.Reset();
            SendMessage(new { type = "setup-admin", token = token, password = password });
            return configured.WaitOne(10000) && AdminConfigured && !process.HasExited;
        }

        internal void RequestShutdown()
        {
            if (stopping) return;
            stopping = true;
            try { Send("shutdown"); }
            catch (Exception) { }
        }

        private void Send(string type)
        {
            SendMessage(new { type = type, token = token });
        }

        private void SendMessage(object message)
        {
            lock (inputLock)
            {
                input.WriteLine(new JavaScriptSerializer().Serialize(message));
                input.Flush();
            }
        }

        // Windows argv quoting; never routed through cmd.exe or PowerShell.
        private static string Quote(string value)
        {
            var result = new System.Text.StringBuilder("\"");
            int slashes = 0;
            foreach (char character in value)
            {
                if (character == '\\') { slashes++; continue; }
                if (character == '"') result.Append('\\', slashes * 2 + 1);
                else result.Append('\\', slashes);
                result.Append(character);
                slashes = 0;
            }
            result.Append('\\', slashes * 2);
            return result.Append('"').ToString();
        }

        public void Dispose()
        {
            RequestShutdown();
            // Closing stdin requests drain even if the tray dies. Never force-kill the backend.
            try { process.StandardInput.Close(); }
            catch (Exception) { }
            process.Dispose();
            // Output worker may still signal ready during a slow drain.
        }
    }
}
