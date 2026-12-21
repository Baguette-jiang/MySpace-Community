using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

static class Installer {
    const string Name = "自留地通用版";
    static readonly string Build = FileVersionInfo.GetVersionInfo(Application.ExecutablePath).ProductVersion;
    static string Executable(string root) { return Path.Combine(root,"MySpace.exe"); }

    static byte[] Digest(Stream stream) {
        using (var hash=SHA256.Create()) return hash.ComputeHash(stream);
    }
    // Install each version in its own directory. Never merge into or replace existing files.
    static void Install(string target) {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("package.zip"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)) {
            if (Directory.Exists(target)) {
                foreach(var entry in zip.Entries) {
                    var file=Path.Combine(target,entry.FullName);
                    using(var source=entry.Open())
                    using(var disk=File.OpenRead(file)) {
                        if (Convert.ToBase64String(Digest(source))!=Convert.ToBase64String(Digest(disk)))
                            throw new IOException("相同版本的程序文件已变化。请先退出自留地，重命名原程序目录后重试。");
                    }
                }
                return;
            }
            string tmp=target+".install-"+Guid.NewGuid().ToString("N");
            zip.ExtractToDirectory(tmp);
            if(!File.Exists(Executable(tmp))) throw new IOException("安装包不完整。");
            Directory.Move(tmp,target);
        }
    }

    static void Shortcut(string folder, string target) {
        Directory.CreateDirectory(folder);
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        dynamic link=shell.CreateShortcut(Path.Combine(folder,Name+".lnk"));
        link.TargetPath=Executable(target);
        link.WorkingDirectory=target;
        link.IconLocation=Executable(target)+",0";
        link.Save();
    }

    [STAThread] public static int Main(string[] args) {
        // Offline verification unpacks in a new directory, without shortcuts or shell changes.
        if(args.Length==1 && args[0]=="--extract") {
            try { Install(Path.Combine(Environment.CurrentDirectory,"MySpace")); return 0; }
            catch { return 2; }
        }
        Application.EnableVisualStyles();
        string destination=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                        "Programs","MySpaceCommunity",Build);
        using(var f=new Form()) {
            f.Text="安装"+Name;
            f.Font=new Font("Microsoft YaHei UI",10f);
            f.StartPosition=FormStartPosition.CenterScreen;
            f.FormBorderStyle=FormBorderStyle.FixedDialog;
            f.MaximizeBox=false;
            f.MinimizeBox=false;
            f.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            f.AutoScaleMode=AutoScaleMode.Dpi;
            f.AutoScaleDimensions=new SizeF(96,96);
            f.ClientSize=new Size(516,342);
            f.BackColor=Color.White;
            var logo=new PictureBox{Image=Icon.ExtractAssociatedIcon(Application.ExecutablePath).ToBitmap(),
                Location=new Point(28,32), Size=new Size(40,40),SizeMode=PictureBoxSizeMode.Zoom};
            var title=new Label{Text=Name,AutoSize=true,Location=new Point(78,20),
                Font=new Font(f.Font.FontFamily,16,FontStyle.Bold),ForeColor=Color.FromArgb(17,103,106)};
            var version=new Label{Text="Windows x64   ·   "+Build,AutoSize=true,Location=new Point(80,56),ForeColor=Color.DimGray};
            var intro=new Label{Text="安装到当前用户的程序目录，打开后在默认浏览器使用。\r\n数据保存在这台电脑上，安装和升级都会保留原有记录。",
                Location=new Point(28,96), Size=new Size(456,56)};
            var path=new TextBox{Text=destination,ReadOnly=true,Location=new Point(32,156),Width=450,
                BackColor=Color.White,BorderStyle=BorderStyle.FixedSingle,AccessibleName="程序目录"};
            var desktop=new CheckBox{Text="创建桌面快捷方式(&D)",Checked=true,AutoSize=true,Location=new Point(32,200)};
            var open=new CheckBox{Text="安装后打开自留地(&O)",Checked=true,AutoSize=true,Location=new Point(32,232)};
            var cancel=new Button{Text="取消",DialogResult=DialogResult.Cancel,Location=new Point(251,282),Size=new Size(96,38)};
            var go=new Button{Text="安装(&I)",Location=new Point(359,282),Size=new Size(124,38),BackColor=Color.FromArgb(17,107,114),ForeColor=Color.White,FlatStyle=FlatStyle.Flat};
            f.Controls.AddRange(new Control[]{logo,title,version,intro,path,desktop,open,cancel,go});
            f.AcceptButton=go;
            f.CancelButton=cancel;
            go.Click+=delegate {
                go.Enabled=cancel.Enabled=false;
                go.Text="正在安装…";
                f.Refresh();
                try {
                    Install(destination);
                    try {
                        Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.Programs),destination);
                        if(desktop.Checked) Shortcut(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),destination);
                    } catch {
                        MessageBox.Show("程序已安装。无法创建快捷方式，请直接运行\r\n"+Executable(destination),Name);
                    }
                    if(open.Checked) Process.Start(Executable(destination));
                    else MessageBox.Show("安装成功。可从开始菜单打开自留地通用版。",Name);
                    f.DialogResult=DialogResult.OK;
                    f.Close();
                } catch(Exception e) {
                    MessageBox.Show("未能完成安装。请检查磁盘空间和目录权限。\r\n"+e.Message,Name,
                        MessageBoxButtons.OK,MessageBoxIcon.Warning);
                    go.Text="重试";
                    go.Enabled=cancel.Enabled=true;
                }
            };
            return f.ShowDialog()==DialogResult.OK ? 0 : 1;
        }
    }
}
