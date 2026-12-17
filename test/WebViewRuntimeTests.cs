using System;
using System.IO;
using System.Threading;

internal static class WebViewRuntimeTests {
    private static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }
    private static int Main(string[] args) {
        string root = Path.Combine(Path.GetTempPath(), "island-webview-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            Check(WebViewRuntime.AllowedDownload(WebViewRuntime.Bootstrapper), "Offizieller Download abgelehnt.");
            Check(WebViewRuntime.AllowedDownload(new Uri("https://msedge.sf.dl.delivery.mp.microsoft.com/installer.exe")), "Microsoft-CDN abgelehnt.");
            foreach (string url in new[] { "http://go.microsoft.com/installer.exe", "https://go.microsoft.com.evil.example/file", "https://user:password@go.microsoft.com/file", "https://go.microsoft.com:444/file", "https://127.0.0.1/file" })
                Check(!WebViewRuntime.AllowedDownload(new Uri(url)), "Unsichere Adresse akzeptiert: " + url);
            bool missing = false;
            try { WebViewRuntime.CheckPackagedFiles(root); } catch (FileNotFoundException) { missing = true; }
            Check(missing, "Unvollstaendiges Paket wurde akzeptiert.");
            bool rejected = false;
            try { WebViewRuntime.VerifyMicrosoftSignature(typeof(WebViewRuntimeTests).Assembly.Location, CancellationToken.None).GetAwaiter().GetResult(); }
            catch (InvalidDataException) { rejected = true; }
            Check(rejected, "Nicht signierter Installer wurde akzeptiert.");
            bool cancelled = false;
            try { WebViewRuntime.InstallAsync(Console.WriteLine, new CancellationToken(true)).GetAwaiter().GetResult(); }
            catch (OperationCanceledException) { cancelled = true; }
            Check(cancelled, "Abgebrochene Einrichtung wurde gestartet.");
            if (Array.IndexOf(args, "--download") >= 0) {
                using (var cancellation = new CancellationTokenSource(300000)) WebViewRuntime.InstallAsync(Console.WriteLine, cancellation.Token).GetAwaiter().GetResult();
                Check(WebViewRuntime.InstalledVersion() != null, "Runtime fehlt nach Installer-Aufruf.");
            }
            Console.WriteLine("WebView2: Paketpruefung, Downloadbegrenzung auf Microsoft, Signaturpruefung, Abbruch und Runtime-Erkennung geprueft.");
            return 0;
        } catch (Exception error) { Console.Error.WriteLine(error); return 1; }
        finally { Directory.Delete(root, true); }
    }
}
