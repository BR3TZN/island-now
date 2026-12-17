using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class WebViewRuntime {
    internal const string RuntimeId = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    internal static readonly Uri Bootstrapper = new Uri("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
    internal static Version InstalledVersion() {
        foreach (RegistryHive hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine }) {
            foreach (RegistryView view in new[] { RegistryView.Registry32, RegistryView.Registry64 }) {
                try {
                    using (RegistryKey root = RegistryKey.OpenBaseKey(hive, view))
                    using (RegistryKey key = root.OpenSubKey(@"Software\Microsoft\EdgeUpdate\Clients\" + RuntimeId)) {
                        Version version;
                        if (Version.TryParse(key == null ? null : key.GetValue("pv") as string, out version) && version > new Version(0, 0, 0, 0)) return version;
                    }
                } catch (System.Security.SecurityException) { } catch (UnauthorizedAccessException) { }
            }
        }
        return null;
    }
    internal static void CheckPackagedFiles(string root) {
        foreach (string file in new[] { "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", @"x86\WebView2Loader.dll", @"x64\WebView2Loader.dll", @"arm64\WebView2Loader.dll" }) {
            if (!File.Exists(Path.Combine(root, "windows", "webview2", file)))
                throw new FileNotFoundException("WebView2-Dateien fehlen. Das Windows-ZIP vollstaendig entpacken und Island-Now.exe im entpackten Ordner starten. Fehlende Dateien koennen ueber START-WINDOWS.cmd wiederhergestellt werden.", file);
        }
    }
    internal static bool EnsureAvailable(string root) {
        CheckPackagedFiles(root);
        if (InstalledVersion() != null) return true;
        using (var setup = new WebViewSetupForm()) return setup.ShowDialog() == DialogResult.OK;
    }
    internal static bool AllowedDownload(Uri url) {
        return url != null && url.Scheme == "https" && String.IsNullOrEmpty(url.UserInfo) && url.IsDefaultPort &&
            (url.Host == "go.microsoft.com" || url.Host.EndsWith(".microsoft.com", StringComparison.OrdinalIgnoreCase));
    }
    internal static async Task VerifyMicrosoftSignature(string path, CancellationToken cancellation) {
        cancellation.ThrowIfCancellationRequested();
        string code = "$s=Get-AuthenticodeSignature -LiteralPath '" + path.Replace("'", "''") + "'; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(^|,\\s*)CN=Microsoft Corporation(,|$)') { exit 1 }";
        string command = Convert.ToBase64String(Encoding.Unicode.GetBytes(code));
        string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe");
        using (var process = Process.Start(new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -EncodedCommand " + command) { UseShellExecute = false, CreateNoWindow = true })) {
            try {
                DateTime until = DateTime.UtcNow.AddSeconds(30);
                while (!process.HasExited) { cancellation.ThrowIfCancellationRequested(); if (DateTime.UtcNow > until) throw new TimeoutException("Microsoft-Signatur konnte nicht rechtzeitig geprueft werden."); await Task.Delay(100, cancellation); }
                if (process.ExitCode != 0) throw new InvalidDataException("Der WebView2-Installer hat keine gueltige Microsoft-Signatur. Es wurde nichts ausgefuehrt.");
            } finally { if (!process.HasExited) { try { process.Kill(); } catch { } } }
        }
    }
    internal static async Task InstallAsync(Action<string> status, CancellationToken cancellation) {
        cancellation.ThrowIfCancellationRequested();
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        string scratch = Path.Combine(Path.GetTempPath(), "island-webview-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(scratch);
        try {
            string installer = Path.Combine(scratch, "MicrosoftEdgeWebview2Setup.exe");
            Uri url = Bootstrapper;
            bool downloaded = false;
            status("WebView2 wird von Microsoft heruntergeladen ...");
            for (int hop = 0; hop < 6; hop++) {
                if (!AllowedDownload(url)) throw new InvalidDataException("Unerwartete WebView2-Downloadadresse.");
                var request = (HttpWebRequest)WebRequest.Create(url);
                request.AllowAutoRedirect = false; request.Timeout = 30000; request.ReadWriteTimeout = 30000; request.UserAgent = "Island-Now-Setup";
                using (cancellation.Register(request.Abort))
                using (var response = (HttpWebResponse)await request.GetResponseAsync()) {
                    int code = (int)response.StatusCode;
                    if (code >= 300 && code < 400) { url = new Uri(url, response.Headers["Location"]); continue; }
                    if (code != 200 || response.ContentLength > 8 * 1024 * 1024) throw new InvalidDataException("Ungueltiger WebView2-Download.");
                    using (Stream input = response.GetResponseStream()) using (var output = File.Create(installer)) {
                        byte[] buffer = new byte[32768]; int count, total = 0;
                        while ((count = await input.ReadAsync(buffer, 0, buffer.Length, cancellation)) > 0) {
                            total += count; if (total > 8 * 1024 * 1024) throw new InvalidDataException("WebView2-Installer ist unerwartet gross.");
                            await output.WriteAsync(buffer, 0, count, cancellation);
                        }
                        if (total < 1024) throw new InvalidDataException("WebView2-Download ist unvollstaendig.");
                    }
                    downloaded = true; break;
                }
            }
            if (!downloaded) throw new InvalidDataException("Zu viele WebView2-Weiterleitungen.");
            status("Microsoft-Signatur wird geprueft ...");
            await VerifyMicrosoftSignature(installer, cancellation);
            cancellation.ThrowIfCancellationRequested(); status("WebView2 wird eingerichtet. Das kann einige Minuten dauern ...");
            using (var process = Process.Start(new ProcessStartInfo(installer, "/silent /install") { UseShellExecute = false, CreateNoWindow = true })) {
                try {
                    while (!process.HasExited) { await Task.Delay(250, cancellation); }
                    if (InstalledVersion() == null) throw new InvalidOperationException("WebView2 wurde nicht eingerichtet. Installer-Code: " + process.ExitCode + ". Island Now erneut starten oder die Microsoft WebView2 Runtime manuell installieren.");
                } finally { if (!process.HasExited) { try { process.Kill(); } catch { } } }
            }
        } finally { try { Directory.Delete(scratch, true); } catch { } }
    }
}

internal sealed class WebViewSetupForm : Form {
    private readonly Label status;
    private readonly Button cancel;
    private CancellationTokenSource cancellation;
    private bool finished;
    internal WebViewSetupForm() {
        Text = "Island Now - WebView2 einrichten"; ClientSize = new Size(480, 220);
        FormBorderStyle = FormBorderStyle.FixedDialog; StartPosition = FormStartPosition.CenterScreen;
        MaximizeBox = false; MinimizeBox = false; Font = new Font("Segoe UI", 9);
        BackColor = Color.FromArgb(23, 24, 28); ForeColor = Color.FromArgb(241, 241, 244);
        var heading = new Label { Text = "Programmfenster wird vorbereitet", Location = new Point(24, 22), Size = new Size(432, 28), Font = new Font("Segoe UI", 13, FontStyle.Bold) };
        var detail = new Label { Text = "Die Microsoft WebView2 Runtime fehlt. Sie wird jetzt installiert.\nDanach oeffnet sich Island Now automatisch.", Location = new Point(24, 61), Size = new Size(432, 42) };
        var progress = new ProgressBar { Location = new Point(24, 116), Size = new Size(432, 12), Style = ProgressBarStyle.Marquee };
        status = new Label { Location = new Point(24, 139), Size = new Size(432, 25), Text = "Abhaengigkeiten werden geprueft ..." };
        cancel = new Button { Text = "Abbrechen", Location = new Point(351, 175), Size = new Size(105, 30) };
        cancel.Click += delegate { cancel.Enabled = false; if (cancellation != null) cancellation.Cancel(); };
        Controls.AddRange(new Control[] { heading, detail, progress, status, cancel });
        FormClosing += delegate(object sender, FormClosingEventArgs args) { if (!finished) { args.Cancel = true; cancel.PerformClick(); } };
        Shown += StartSetup;
    }
    private async void StartSetup(object sender, EventArgs args) {
        using (cancellation = new CancellationTokenSource(300000)) {
            try {
                await WebViewRuntime.InstallAsync(text => status.Text = text, cancellation.Token);
                finished = true; DialogResult = DialogResult.OK; Close();
            } catch (Exception error) {
                if (!cancellation.IsCancellationRequested) MessageBox.Show(this, "WebView2 konnte nicht eingerichtet werden. Internetverbindung pruefen und Island Now erneut starten.\n\n" + error.Message, "Island Now", MessageBoxButtons.OK, MessageBoxIcon.Error);
                finished = true; DialogResult = DialogResult.Cancel; Close();
            }
        }
    }
}
