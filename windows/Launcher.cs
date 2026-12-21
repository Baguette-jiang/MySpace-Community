using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Launcher {
    const string Name = "自留地通用版";
    const int DefaultPort = 4328;
    static string AppDir = AppDomain.CurrentDomain.BaseDirectory;

    // Keep the browser bound to a single origin across upgrades.
    static string Url(int port) { return "http://127.0.0.1:" + port; }

    static string Read(int port, string path) {
        var req = (HttpWebRequest)WebRequest.Create(Url(port)+path);
        req.Proxy = null;
        req.AllowAutoRedirect = false;
        req.Timeout = req.ReadWriteTimeout = 800;
        using (var response = req.GetResponse())
        using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            return reader.ReadToEnd();
    }

    static bool Ready(int port) {
        try { return Read(port, "/api/health") == "{\"app\":\"myspace-community\",\"ok\":true}"; }
        catch (WebException) { return false; }
    }

    sealed class Service : IDisposable {
        Process child;
        public bool Running { get { return child!=null && !child.HasExited; } }
        public void Start(string profile, int port, bool test) {
            Directory.CreateDirectory(profile);
            var start = new ProcessStartInfo(Path.Combine(AppDir,"runtime","node.exe"),"runtime/server.cjs");
            start.UseShellExecute = false;
            start.WorkingDirectory = AppDir;
            start.CreateNoWindow = true;
            start.RedirectStandardInput = true;
            var env = start.EnvironmentVariables;
            env.Remove("NODE_OPTIONS");
            env.Remove("NODE_PATH");
            env.Remove("MYSPACE_DEV");
            env.Remove("MYSPACE_SYNC_TEST");
            env["NODE_ENV"] = test ? "test" : "production";
            env["MYSPACE_COMMUNITY_PARENT"] = "1";
            env["MYSPACE_COMMUNITY_DATA"] = Path.Combine(profile, "data");
            env["MYSPACE_COMMUNITY_BACKUPS"] = Path.Combine(profile, "backups");
            env["MYSPACE_COMMUNITY_PORT"] = port.ToString();
            child = Process.Start(start);
            for(int retry=0; retry<100 && Running; retry++) {
                if (Ready(port) && Running) return;
                Thread.Sleep(120);
            }
            throw new Exception("本机服务未启动。请检查端口 "+port+" 是否被占用、文件是否完整，以及数据目录是否可写。");
        }
        public void Dispose() {
            if (child == null) return;
            try {
                if (Running) {
                    child.StandardInput.Close();
                    if (!child.WaitForExit(7000) && Running) child.Kill();
                }
            }
            finally { child.Dispose(); }
        }
    }

    static void Open(string target) {
        try { Process.Start(new ProcessStartInfo(target){ UseShellExecute=true }); }
        catch { MessageBox.Show("请手动打开 "+target, Name); }
    }

    // This command only creates a fresh test profile under the extracted package.
    static int CheckPackage() {
        var listener = new TcpListener(IPAddress.Loopback,0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        string profile = Path.Combine(AppDir, ".check-"+Guid.NewGuid().ToString("N"));
        using(var service = new Service()) {
            service.Start(profile,port,true);
            if (!Read(port,"/").Contains("自留地通用版")) return 5;
            var main=Read(port,"/api/main/state");
            if (!main.Contains("\"items\":[]") || !main.Contains("\"edition\":\"community\"")) return 6;
            if (!Read(port,"/api/demo/state").Contains("整理周末出行清单")) return 7;
            if (!File.Exists(Path.Combine(profile,"data","main.sqlite"))) return 8;
        }
        return Ready(port) ? 9 : 0;
    }

    static void Run() {
        var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MySpaceCommunity");
        bool first;
        using(var mutex = new Mutex(true, @"Local\MySpaceCommunity_4328", out first)) {
            if (!first) {
                for (int i=0; i<40; i++) {
                    if (Ready(DefaultPort)) { Open(Url(DefaultPort)); return; }
                    Thread.Sleep(150);
                }
                throw new Exception("自留地正在启动，请稍后再试。");
            }
            using(var service = new Service())
            using(var tray = new NotifyIcon())
            using(var menu = new ContextMenuStrip())
            using(var timer = new System.Windows.Forms.Timer())
            using(var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath)) {
                service.Start(root,DefaultPort,false);
                menu.Items.Add("打开自留地通用版",null,delegate { Open(Url(DefaultPort)); });
                menu.Items.Add("打开数据与备份目录",null,delegate { Open(root); });
                menu.Items.Add("使用说明",null,delegate { Open(Path.Combine(AppDir,"使用说明.txt")); });
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("退出自留地",null,delegate { Application.ExitThread(); });
                tray.ContextMenuStrip = menu;
                tray.Icon = icon;
                tray.Text = Name+" · 双击打开，右键退出";
                tray.DoubleClick += delegate { Open(Url(DefaultPort)); };
                tray.Visible = true;
                timer.Interval = 2000;
                timer.Tick += delegate {
                    if (!service.Running) {
                        timer.Stop();
                        MessageBox.Show("本机服务已停止，请重新启动应用。",Name);
                        Application.ExitThread();
                    }
                };
                timer.Start();
                Open(Url(DefaultPort));
                try { Application.Run(); } finally { tray.Visible = false; }
            }
        }
    }

    [STAThread] public static int Main(string[] args) {
        bool check = args.Length==1 && args[0]=="--check";
        try {
            if (check) return CheckPackage();
            Application.EnableVisualStyles();
            Run();
            return 0;
        } catch(Exception e) {
            if (!check) MessageBox.Show(e.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
