using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace JiangDingDesktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.ThreadException += (_, e) => WriteCrashLog("Thread", e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (_, e) => WriteCrashLog("Domain", e.ExceptionObject as Exception);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                Application.Run(new DesktopWindow(args));
            }
            catch (Exception ex)
            {
                WriteCrashLog("Main", ex);
                MessageBox.Show("僵顶之战桌面版启动失败：\n" + ex.Message, "僵顶之战", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void WriteCrashLog(string area, Exception ex)
        {
            try
            {
                string dir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".jiangding-data");
                Directory.CreateDirectory(dir);
                File.AppendAllText(
                    Path.Combine(dir, "crash.log"),
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " [" + area + "]\n" + (ex == null ? "unknown" : ex.ToString()) + "\n\n",
                    Encoding.UTF8);
            }
            catch
            {
                // 无法写入时保持静默，避免二次崩溃。
            }
        }
    }

    internal sealed class DesktopWindow : Form
    {
        private const string AppTitle = "僵顶之战";
        private const string GameUrl = "http://127.0.0.1:3000/";
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;
        private readonly string[] args;
        private readonly string logDir;
        private readonly string logPath;
        private WebView2 webView;
        private Process serverProcess;
        private bool ownsServer;
        private bool webReady;
        private string currentMode = "windowed";
        private Rectangle windowedBounds;
        private readonly object logLock = new object();

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        public DesktopWindow(string[] args)
        {
            this.args = args ?? Array.Empty<string>();
            logDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".jiangding-data");
            try
            {
                Directory.CreateDirectory(logDir);
            }
            catch
            {
                logDir = Path.Combine(Path.GetTempPath(), "JiangDingLawn");
                Directory.CreateDirectory(logDir);
            }
            logPath = Path.Combine(logDir, "desktop.log");

            Text = AppTitle;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(1440, 900);
            MinimumSize = new Size(960, 600);
            BackColor = Color.FromArgb(7, 16, 10);
            KeyPreview = true;
            WindowState = FormWindowState.Normal;
            windowedBounds = Bounds;

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(7, 16, 10),
            };
            Controls.Add(webView);

            Load += async (_, __) => await InitializeAsync();
            FormClosing += OnFormClosing;
            KeyDown += OnKeyDown;
        }

        private async Task InitializeAsync()
        {
            try
            {
                string root = FindProjectRoot();
                if (root == null)
                {
                    MessageBox.Show("没有找到游戏目录。\n请把桌面版放在项目根目录或 release 目录中。", AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    Close();
                    return;
                }
                Log("Project root: " + root);
                await EnsureServerAsync(root);

                string userDataFolder = Path.Combine(logDir, "WebView2");
                Directory.CreateDirectory(userDataFolder);
                string browserArguments =
                    "--disable-features=CalculateNativeWinOcclusion " +
                    "--disable-background-timer-throttling " +
                    "--disable-renderer-backgrounding " +
                    "--disable-backgrounding-occluded-windows " +
                    "--enable-gpu-rasterization " +
                    "--enable-zero-copy " +
                    "--ignore-gpu-blocklist " +
                    "--autoplay-policy=no-user-gesture-required";
                if (Array.IndexOf(args, "--debug") >= 0)
                {
                    browserArguments += " --remote-debugging-port=9223";
                }
                var envOptions = new CoreWebView2EnvironmentOptions
                {
                    AdditionalBrowserArguments = browserArguments,
                };
                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userDataFolder, envOptions);
                await webView.EnsureCoreWebView2Async(environment);

                var settings = webView.CoreWebView2.Settings;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.AreDevToolsEnabled = args.Length > 0 && Array.IndexOf(args, "--debug") >= 0;

                webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
                webView.CoreWebView2.NavigationCompleted += (_, e) =>
                {
                    if (!e.IsSuccess)
                    {
                        Log("Navigation failed: " + e.WebErrorStatus);
                    }
                };
                webView.CoreWebView2.NewWindowRequested += (_, e) => e.Handled = true;

                webView.CoreWebView2.Navigate(GameUrl);
                Log("Navigated to " + GameUrl);
            }
            catch (Exception ex)
            {
                Log("Fatal: " + ex);
                MessageBox.Show(
                    "桌面窗口启动失败：\n" + ex.Message + "\n\n请确认已安装 Microsoft Edge WebView2 Runtime，并且 Node.js 可用。",
                    AppTitle,
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Close();
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var json = e.WebMessageAsJson;
                if (string.IsNullOrWhiteSpace(json)) return;
                var serializer = new JavaScriptSerializer();
                var message = serializer.Deserialize<Dictionary<string, object>>(json);
                if (message == null || !message.ContainsKey("type")) return;
                string type = Convert.ToString(message["type"]);
                switch (type)
                {
                    case "window-ready":
                        webReady = true;
                        SendWindowMode();
                        break;
                    case "window-mode":
                        if (message.ContainsKey("mode")) ApplyWindowMode(Convert.ToString(message["mode"]), true);
                        break;
                    case "drag-window":
                        if (currentMode != "windowed")
                        {
                            ReleaseCapture();
                            SendMessage(Handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
                        }
                        break;
                }
            }
            catch (Exception ex)
            {
                Log("WebMessage error: " + ex.Message);
            }
        }

        private void ApplyWindowMode(string mode, bool notifyPage)
        {
            if (mode != "windowed" && mode != "borderless" && mode != "fullscreen") mode = "windowed";
            if (currentMode == "windowed" && WindowState == FormWindowState.Normal)
            {
                windowedBounds = Bounds;
            }

            SuspendLayout();
            WindowState = FormWindowState.Normal;
            switch (mode)
            {
                case "fullscreen":
                    FormBorderStyle = FormBorderStyle.None;
                    TopMost = true;
                    Bounds = Screen.FromControl(this).Bounds;
                    break;
                case "borderless":
                    FormBorderStyle = FormBorderStyle.None;
                    TopMost = false;
                    Bounds = Screen.FromControl(this).WorkingArea;
                    break;
                default:
                    FormBorderStyle = FormBorderStyle.Sizable;
                    TopMost = false;
                    if (windowedBounds.Width > 200 && windowedBounds.Height > 200)
                    {
                        Bounds = windowedBounds;
                    }
                    else
                    {
                        ClientSize = new Size(1440, 900);
                        CenterToScreen();
                    }
                    break;
            }
            currentMode = mode;
            ResumeLayout(true);
            webView.BringToFront();
            if (notifyPage) SendWindowMode();
            Log("Window mode: " + mode);
        }

        private void SendWindowMode()
        {
            if (!webReady || webView == null || webView.CoreWebView2 == null) return;
            try
            {
                string safeMode = currentMode.Replace("\\", "\\\\").Replace("\"", "\\\"");
                webView.CoreWebView2.PostWebMessageAsJson("{\"type\":\"window-mode-changed\",\"mode\":\"" + safeMode + "\"}");
            }
            catch (Exception ex)
            {
                Log("SendWindowMode error: " + ex.Message);
            }
        }

        private void OnKeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11)
            {
                ApplyWindowMode(currentMode == "fullscreen" ? "windowed" : "fullscreen", true);
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Escape && (currentMode == "fullscreen" || currentMode == "borderless"))
            {
                ApplyWindowMode("windowed", true);
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Enter && e.Alt)
            {
                string next = currentMode == "windowed" ? "borderless" : currentMode == "borderless" ? "fullscreen" : "windowed";
                ApplyWindowMode(next, true);
                e.Handled = true;
            }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            try
            {
                if (ownsServer && serverProcess != null && !serverProcess.HasExited)
                {
                    serverProcess.Kill();
                }
            }
            catch (Exception ex)
            {
                Log("Server shutdown error: " + ex.Message);
            }
        }

        private async Task EnsureServerAsync(string root)
        {
            if (await HealthOkAsync()) return;
            string node = FindNode(root);
            if (node == null) throw new Exception("没有找到 Node.js，请安装 Node.js 20 或更高版本。");
            Log("Starting server with node: " + node);
            var psi = new ProcessStartInfo
            {
                FileName = node,
                Arguments = "server/index.js",
                WorkingDirectory = root,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };
            serverProcess = new Process { StartInfo = psi, EnableRaisingEvents = true };
            serverProcess.OutputDataReceived += (_, e) => { if (!string.IsNullOrEmpty(e.Data)) Log("[server] " + e.Data); };
            serverProcess.ErrorDataReceived += (_, e) => { if (!string.IsNullOrEmpty(e.Data)) Log("[server:err] " + e.Data); };
            serverProcess.Start();
            serverProcess.BeginOutputReadLine();
            serverProcess.BeginErrorReadLine();
            ownsServer = true;
            for (int i = 0; i < 60; i++)
            {
                await Task.Delay(250);
                if (await HealthOkAsync()) return;
                if (serverProcess.HasExited) throw new Exception("本地服务器启动失败，请查看 desktop.log。");
            }
            throw new Exception("本地服务器启动超时，请查看 desktop.log。");
        }

        private static async Task<bool> HealthOkAsync()
        {
            try
            {
                using (var client = new HttpClient { Timeout = TimeSpan.FromMilliseconds(1200) })
                {
                    var text = await client.GetStringAsync("http://127.0.0.1:3000/api/health");
                    return text.Contains("\"ok\":true");
                }
            }
            catch
            {
                return false;
            }
        }

        private static string FindNode(string root = null)
        {
            // Prefer the Node.js runtime bundled next to the game (offline installer).
            if (!string.IsNullOrEmpty(root))
            {
                string bundled = Path.Combine(root, "nodejs", "node.exe");
                if (File.Exists(bundled)) return bundled;
                string bundledAlt = Path.Combine(root, "node", "node.exe");
                if (File.Exists(bundledAlt)) return bundledAlt;
            }
            string[] candidates =
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
                "node.exe",
            };
            foreach (string candidate in candidates)
            {
                if (candidate == "node.exe" || File.Exists(candidate)) return candidate;
            }
            return null;
        }

        private static string FindProjectRoot()
        {
            string dir = AppDomain.CurrentDomain.BaseDirectory;
            for (int i = 0; i < 8 && !string.IsNullOrEmpty(dir); i++)
            {
                if (File.Exists(Path.Combine(dir, "server", "index.js")) && Directory.Exists(Path.Combine(dir, "public")))
                {
                    return dir;
                }
                var parent = Directory.GetParent(dir);
                dir = parent == null ? null : parent.FullName;
            }
            return null;
        }

        private void Log(string message)
        {
            try
            {
                lock (logLock)
                {
                    File.AppendAllText(logPath, DateTime.Now.ToString("HH:mm:ss") + " " + message + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch
            {
                // 日志失败不影响游戏启动。
            }
        }
    }
}
