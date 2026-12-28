using System;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;

namespace Gate.Launcher
{
    internal sealed class SingleInstance : IDisposable
    {
        private readonly Mutex mutex;
        internal EventWaitHandle Reopen { get; private set; }
        internal bool IsOwner { get; private set; }

        internal SingleInstance(string root)
        {
            SecurityIdentifier user = WindowsIdentity.GetCurrent().User;
            string name;
            using (SHA256 hash = SHA256.Create())
                name = "Local\\GATE-" + user.Value + "-" + BitConverter.ToString(
                    hash.ComputeHash(Encoding.UTF8.GetBytes(System.IO.Path.GetFullPath(root).ToUpperInvariant()))).Replace("-", "");
            var mutexSecurity = new MutexSecurity();
            mutexSecurity.AddAccessRule(new MutexAccessRule(user, MutexRights.FullControl, AccessControlType.Allow));
            var eventSecurity = new EventWaitHandleSecurity();
            eventSecurity.AddAccessRule(new EventWaitHandleAccessRule(user, EventWaitHandleRights.FullControl, AccessControlType.Allow));
            bool created;
            mutex = new Mutex(false, name, out created, mutexSecurity);
            try
            {
                Reopen = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-open", out created, eventSecurity);
                try { IsOwner = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { IsOwner = true; }
            }
            catch { mutex.Dispose(); throw; }
        }

        public void Dispose()
        {
            if (IsOwner) mutex.ReleaseMutex();
            Reopen.Dispose();
            mutex.Dispose();
        }
    }
}
