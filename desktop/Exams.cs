using System;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly:System.Reflection.AssemblyCompany("Skilltimate")]
[assembly:System.Reflection.AssemblyProduct("Skilltimate Exams")]
[assembly:System.Reflection.AssemblyTitle("Skilltimate Exams")]

internal sealed class Exams : Form
{
    const string Origin = "https://learn.skilltimate.com";
    readonly WebView2 view = new WebView2();
    readonly Panel cover = new Panel { Dock=DockStyle.Fill, BackColor=Color.FromArgb(234,227,255) };
    readonly Label message = new Label { Text="Connecting to Skilltimate Exams...", TextAlign=ContentAlignment.MiddleCenter,
        Dock=DockStyle.Fill, Font=new Font("Segoe UI",17,FontStyle.Bold) };
    readonly Button resume = new Button { Text="Return to exam", Width=200, Height=48, Visible=false,
        FlatStyle=FlatStyle.Flat, ForeColor=Color.White, BackColor=Color.FromArgb(22,22,25) };
    readonly RSACryptoServiceProvider key = new RSACryptoServiceProvider(2048,
        new CspParameters(24) { Flags=CspProviderFlags.CreateEphemeralKey });
    readonly string modulus;
    readonly Label status = new Label { Dock=DockStyle.Fill, TextAlign=ContentAlignment.MiddleLeft,
        Padding=new Padding(16,0,0,0), ForeColor=Color.White };
    bool ready, hidden, failed, closing;
    string retryUrl=Origin+"/";

    [STAThread]
    static void Main()
    {
        bool first;
        using (var guard=new Mutex(true,@"Local\SkilltimateExams-v1",out first)) {
            if(!first) { MessageBox.Show("Skilltimate Exams is already open. Switch back to its window."); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try { using (var window=new Exams()) Application.Run(window); }
            catch(Exception) { MessageBox.Show("Cannot start Skilltimate Exams. Extract the complete ZIP and check the Microsoft Edge WebView2 Runtime."); }
        }
    }

    Exams()
    {
        key.PersistKeyInCsp=false;
        modulus=Encode(key.ExportParameters(false).Modulus);
        Text="Skilltimate Exams";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font("Segoe UI",10);
        StartPosition=FormStartPosition.Manual;
        Size=new Size(1120,780);
        MinimumSize=new Size(720,530);
        FormBorderStyle=FormBorderStyle.None;
        Bounds=Screen.PrimaryScreen.Bounds;
        var bar=new Panel { BackColor=Color.FromArgb(28,27,37), Dock=DockStyle.Top, Height=44 };
        status.Text="Skilltimate Exams    /    Switching away hides the paper. The timer keeps running.";
        var exit=new Button { Text="Exit app", Dock=DockStyle.Right, Width=120, FlatStyle=FlatStyle.Flat, ForeColor=Color.White };
        exit.FlatAppearance.BorderSize=0;
        exit.Click+=(s,e)=>Close();
        bar.Controls.Add(status); bar.Controls.Add(exit);
        view.Dock=DockStyle.Fill;
        view.AllowExternalDrop=false;
        cover.Controls.Add(resume); cover.Controls.Add(message);
        cover.Resize+=(s,e)=>resume.Location=new Point((cover.Width-resume.Width)/2,cover.Height/2+64);
        Controls.Add(view); Controls.Add(cover); Controls.Add(bar);
        // Dock the bar before both fill controls so it never covers the timer.
        cover.BringToFront();
        resume.Click+=(s,e)=>{
            if(failed) { failed=false; hidden=false; resume.Visible=false; message.Text="Reconnecting..."; view.CoreWebView2.Navigate(retryUrl); }
            else { hidden=false; cover.Hide(); view.Show(); view.Focus(); }
        };
        Deactivate+=(s,e)=>{
            if (!ready || failed || closing || !InSession(view.CoreWebView2.Source)) return;
            hidden=true;
            Shield();
        };
        FormClosing+=(s,e)=>{
            if (e.CloseReason!=CloseReason.UserClosing || !ready || !IsExam(view.CoreWebView2.Source)) return;
            closing=true;
            if (MessageBox.Show(this,"Exit Skilltimate Exams? Saved answers stay on the server. Unsent changes may be lost and the timer will keep running.","Exit exam session",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) {
                closing=false; e.Cancel=true;
            }
        };
        FormClosed+=(s,e)=>{view.Dispose();key.Dispose();};
        Shown+=Start;
    }

    void Cover(string text,string action)
    {
        view.Hide(); message.Text=text; resume.Text=action; resume.Visible=true;
        cover.Show(); resume.Focus();
    }

    static string Encode(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
    }

    string Proof(string method,string path)
    {
        var now=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString(System.Globalization.CultureInfo.InvariantCulture);
        var nonce=Guid.NewGuid().ToString("N");
        var bytes=Encoding.UTF8.GetBytes(String.Join("\n","skilltimate-exams-v1",method,path,now,nonce));
        return String.Join(".","v1",now,nonce,modulus,Encode(key.SignData(bytes,"SHA256")));
    }

    static bool Trusted(string raw,out Uri u)
    {
        return Uri.TryCreate(raw,UriKind.Absolute,out u) && u.GetLeftPart(UriPartial.Authority)==Origin && u.UserInfo=="";
    }
    static bool IsExam(string raw) { Uri u; return Trusted(raw,out u) && u.AbsolutePath.StartsWith("/exam/",StringComparison.Ordinal); }
    static bool InSession(string raw)
    {
        Uri u;
        return Trusted(raw,out u) && (IsExam(raw) || u.AbsolutePath=="/learn/exams" || u.AbsolutePath.StartsWith("/learn/results/",StringComparison.Ordinal));
    }
    void Shield()
    {
        if(IsExam(view.CoreWebView2.Source)) Cover("Exam hidden while you were away.\nYour timer is still running.","Return to exam");
        else Cover("Your exam workspace is hidden.","Continue");
    }
    static bool Page(string path)
    {
        return path=="/" || path=="/first-password" || path=="/learn/exams" || Regex.IsMatch(path,@"^/(exam|learn/results)/[A-Za-z0-9_-]+$");
    }
    static bool Api(string path)
    {
        return Regex.IsMatch(path,@"^/api/(auth/(get-session|sign-in/email|sign-out)|student-password|account/first-password(/code)?|attempts(/[A-Za-z0-9_-]+(/(answer|check|flag|submit))?)?)$");
    }
    static bool StaticAsset(string path)
    {
        return path.StartsWith("/_next/static/",StringComparison.Ordinal) || path.StartsWith("/brand/",StringComparison.Ordinal) ||
               path.StartsWith("/friends/",StringComparison.Ordinal) || path=="/icon.svg" || path=="/favicon.ico";
    }

    async void Start(object sender,EventArgs args)
    {
        try {
            view.CreationProperties=new CoreWebView2CreationProperties {
                UserDataFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Skilltimate","Exams","WebView2"),
                IsInPrivateModeEnabled=true
            };
            await view.EnsureCoreWebView2Async();
            var core=view.CoreWebView2;
            var settings=core.Settings;
            settings.AreDevToolsEnabled=false; settings.AreHostObjectsAllowed=false;
            settings.IsWebMessageEnabled=false; settings.AreDefaultContextMenusEnabled=false;
            settings.AreBrowserAcceleratorKeysEnabled=false; settings.IsStatusBarEnabled=false;
            settings.AreDefaultScriptDialogsEnabled=false; settings.IsBuiltInErrorPageEnabled=false;
            settings.IsPasswordAutosaveEnabled=false; settings.IsGeneralAutofillEnabled=false;
            settings.IsSwipeNavigationEnabled=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.DownloadStarting+=(s,e)=>e.Cancel=true;
            core.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
            core.FrameNavigationStarting+=(s,e)=>e.Cancel=true;
            core.NavigationStarting+=(s,e)=>{
                Uri u;
                if (!Trusted(e.Uri,out u) || !Page(u.AbsolutePath)) {
                    e.Cancel=true;
                    if (u!=null && (u.AbsolutePath=="/learn" || u.AbsolutePath=="/studio")) {
                        failed=true;retryUrl=Origin+"/";
                        Cover("Desktop exams are not available on this server yet.\nPlease contact your instructor.","Retry");
                    }
                    return;
                }
                retryUrl=e.Uri;
            };
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested+=(s,e)=>{
                var r=e.Request;
                Uri u;
                if(!Trusted(r.Uri,out u) || !(Page(u.AbsolutePath) || Api(u.AbsolutePath) || StaticAsset(u.AbsolutePath))) {
                    e.Response=core.Environment.CreateWebResourceResponse(null,403,"Unavailable in exam mode","");return;
                }
                var p=u.AbsolutePath;
                if(Page(p) || p=="/api/auth/sign-in/email" || p.StartsWith("/api/attempts",StringComparison.Ordinal))
                    r.Headers.SetHeader("X-Skilltimate-Exam",Proof(r.Method,p));
            };
            core.NavigationCompleted+=(s,e)=>{
                if (!e.IsSuccess && e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled) return;
                if (!e.IsSuccess || e.HttpStatusCode>=400) {
                    failed=true;Cover("Cannot open Skilltimate Exams. Check your connection.\nAn active exam timer keeps running.","Retry");return;
                }
                failed=false;ready=true;
                if(!hidden){ cover.Hide();view.Show();view.Focus(); }
                if(InSession(core.Source) && !ContainsFocus && Form.ActiveForm!=this) {
                    hidden=true;Shield();
                }
            };
            core.ProcessFailed+=(s,e)=>{
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) {failed=true;Cover("The exam view stopped. Reconnect to continue.","Reconnect");}
            };
            core.Navigate(Origin+"/");
        } catch(Exception) {
            if(!IsDisposed) message.Text="Could not start the exam window.\nCheck that Microsoft Edge WebView2 Runtime is installed and up to date.";
        }
    }
}