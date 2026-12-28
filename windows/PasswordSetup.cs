using System;
using System.Drawing;
using System.Windows.Forms;

namespace Gate.Launcher
{
    internal static class PasswordSetup
    {
        internal static bool Show(BackendProcess backend)
        {
            using (var form = new Form())
            using (var password = new TextBox())
            using (var confirmation = new TextBox())
            {
                form.Text = "GATE — первый запуск";
                form.ClientSize = new Size(450, 240);
                form.FormBorderStyle = FormBorderStyle.FixedDialog;
                form.StartPosition = FormStartPosition.CenterScreen;
                form.MaximizeBox = form.MinimizeBox = false;
                form.Controls.Add(new Label { Text = "Придумайте пароль веб-панели (12–256 символов).\nЭто не пароль игрового сервера.", AutoSize = true, Location = new Point(16, 16) });
                form.Controls.Add(new Label { Text = "Пароль администратора", AutoSize = true, Location = new Point(16, 64) });
                password.Location = new Point(16, 84);
                password.Width = 414;
                password.UseSystemPasswordChar = true;
                password.MaxLength = 256;
                form.Controls.Add(password);
                form.Controls.Add(new Label { Text = "Повторите пароль", AutoSize = true, Location = new Point(16, 118) });
                confirmation.Location = new Point(16, 138);
                confirmation.Width = 414;
                confirmation.UseSystemPasswordChar = true;
                confirmation.MaxLength = 256;
                form.Controls.Add(confirmation);
                var save = new Button { Text = "Создать", Location = new Point(226, 192), Width = 96 };
                var cancel = new Button { Text = "Отмена", DialogResult = DialogResult.Cancel, Location = new Point(334, 192), Width = 96 };
                form.Controls.Add(save);
                form.Controls.Add(cancel);
                form.AcceptButton = save;
                form.CancelButton = cancel;
                save.Click += delegate
                {
                    if (password.Text.Length < 12 || password.Text != confirmation.Text)
                    {
                        MessageBox.Show(form, "Нужно от 12 символов; пароли должны совпадать.", "GATE");
                        return;
                    }
                    save.Enabled = false;
                    try
                    {
                        if (!backend.SetupAdmin(password.Text))
                            throw new InvalidOperationException("Setup rejected.");
                        form.DialogResult = DialogResult.OK;
                        form.Close();
                    }
                    catch (Exception)
                    {
                        MessageBox.Show(form, "Не удалось создать администратора. Проверьте состояние backend. Секрет не записан в журнал.", "GATE", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }
                    finally
                    {
                        password.Clear();
                        confirmation.Clear();
                        save.Enabled = true;
                    }
                };
                return form.ShowDialog() == DialogResult.OK;
            }
        }
    }
}
