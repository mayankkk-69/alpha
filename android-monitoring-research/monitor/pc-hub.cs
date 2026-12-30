// PC Command Center — Native Zero-Dependency Windows Monitor Agent (C# / .NET Framework 4.x)
// Compiles to a single ~50 KB standalone .exe via Windows built-in csc.exe (no Node.js, no Python).
// Double-click to install to %LOCALAPPDATA%\PCCommandCenter\pc-hub.exe, register logon autostart,
// and run silently in the background. Supports: --run, --install, --uninstall, --status.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PCCommandCenter
{
    internal static class BuildConfig
    {
        // Replaced at build time by build.ps1 from .env or -ServerUrl (or overridden at runtime by env / .env)
        public const string Version = "3.1.4";
        public const string DefaultHost = "__PC_HUB_HOST__";
        public const string DefaultPort = "__PC_HUB_PORT__";
        public const string DefaultApiToken = "__PC_HUB_API_TOKEN__";
        public const string DefaultServerUrl = "__PC_HUB_SERVER_URL__";
        public const string DefaultUpdateUrl = "__PC_HUB_UPDATE_URL__";
        public const string DefaultAutoUpdate = "__PC_HUB_AUTO_UPDATE__";
        public const string DefaultUpdateIntervalSec = "__PC_HUB_UPDATE_INTERVAL_SEC__";
    }

    internal static class Program
    {
        private const string AppFolderName = "PCCommandCenter";
        private const string ExeName = "pc-hub.exe";
        private const string StateFileName = "agent.json";
        private const string RunRegKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunRegValueName = "PCCommandCenterAgent";

        private static string Host = "0.0.0.0";
        private static int Port = 3000;
        private static int ActivePort = 0;
        private static string ApiToken = "pc-hub-local-token-change-me";
        private static bool AutoUpdateEnabled = true;
        private static int UpdateIntervalSec = 60;
        private static string UpdateBaseUrl = "http://127.0.0.1/ALPHA/android-monitoring-research/frontend/update.php";
        private static string AgentApiUrl = "";
        private static string DeviceKey = "";
        private static string LastSyncError = "";
        private static long LastSyncOkAt = 0;

        private static volatile bool _running = true;
        private static TcpListener _listener;

        // CPU delta state
        private static readonly object CpuLock = new object();
        private static ulong _prevIdle;
        private static ulong _prevKernel;
        private static ulong _prevUser;
        private static string _cachedCpuModel;

        // Caches
        private static readonly object HardwareLock = new object();
        private static Dictionary<string, object> _hardwareCache;
        private static long _hardwareCacheAt;

        private static readonly object InstalledAppsLock = new object();
        private static List<Dictionary<string, object>> _installedAppsCache;
        private static long _installedAppsCacheAt;

        private static readonly object PreviewLock = new object();
        private static string _lastPreviewKey = "";
        private static byte[] _lastPreviewBuf;
        private static long _lastPreviewAt;

        // Update status
        private static readonly object UpdateLock = new object();
        private static string _currentSha256 = "";
        private static long? _lastUpdateCheckAt = null;
        private static string _lastUpdateStatus = "idle";
        private static string _lastUpdateError = "";
        private static Dictionary<string, object> _remoteManifest = null;
        private static bool _updateChecking = false;
        private static bool _restartPending = false;

        [STAThread]
        private static int Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12; } catch { }

            string mode = args.Length > 0 ? (args[0] ?? "").Trim().ToLowerInvariant() : "";
            string exePath = Process.GetCurrentProcess().MainModule.FileName;
            string installDir = ResolveInstallDir();
            string installedExe = Path.Combine(installDir, ExeName);

            if (mode == "--uninstall" || mode == "/uninstall")
            {
                Uninstall(installDir, installedExe);
                return 0;
            }

            if (mode == "--status" || mode == "/status")
            {
                LoadConfig();
                bool online = CheckAgentRunning(installDir);
                MessageBox.Show(
                    online
                        ? string.Format("PC Command Center Agent v{0} is ONLINE.\nServer: {1}", BuildConfig.Version, AgentApiUrl)
                        : string.Format("PC Command Center Agent is OFFLINE or has not synced recently.\nServer: {0}", AgentApiUrl),
                    "PC Command Center",
                    MessageBoxButtons.OK,
                    online ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
                return online ? 0 : 1;
            }

            if (mode == "--install" || mode == "/install" ||
                (string.IsNullOrEmpty(mode) && !PathsEqual(exePath, installedExe)))
            {
                bool silent = args.Any(a => string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase));
                InstallAndLaunch(exePath, installDir, installedExe, silent);
                return 0;
            }

            // Otherwise run the HTTP agent (--run, or double-clicked directly from the installed location)
            LoadConfig();
            RunServer();
            return 0;
        }

        private static bool PathsEqual(string a, string b)
        {
            try
            {
                return string.Equals(Path.GetFullPath(a), Path.GetFullPath(b), StringComparison.OrdinalIgnoreCase);
            }
            catch
            {
                return false;
            }
        }

        private static void StopOtherInstances(int currentPid)
        {
            try
            {
                string currentName = Path.GetFileNameWithoutExtension(ExeName);
                Process[] procs = Process.GetProcessesByName(currentName);
                foreach (Process p in procs)
                {
                    if (p.Id == currentPid) continue;
                    try { p.Kill(); p.WaitForExit(2000); } catch { }
                }
            }
            catch { }
        }

        private static void InstallAndLaunch(string sourceExe, string installDir, string installedExe, bool silent)
        {
            try
            {
                Directory.CreateDirectory(installDir);
                StopOtherInstances(Process.GetCurrentProcess().Id);
                Thread.Sleep(250);

                if (!PathsEqual(sourceExe, installedExe))
                {
                    File.Copy(sourceExe, installedExe, true);
                }

                // Register HKCU Run key for silent logon autostart (no UAC / Admin required)
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(RunRegKeyPath, true))
                {
                    if (rk != null)
                    {
                        rk.SetValue(RunRegValueName, string.Format("\"{0}\" --run", installedExe));
                    }
                }

                // Launch installed agent silently
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = installedExe;
                psi.Arguments = "--run";
                psi.WorkingDirectory = installDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);

                LoadConfig();
                Thread.Sleep(1500);
                bool online = CheckAgentRunning(installDir);

                if (!silent)
                {
                    string msg = online
                        ? string.Format(
                            "PC Command Center Agent (v{0}) is installed and connected in the background.\n\nIt will start automatically whenever you sign in to Windows (no open ports or firewall rules required).\n\nTo uninstall later, run:\n\"{1}\" --uninstall",
                            BuildConfig.Version, installedExe)
                        : string.Format(
                            "PC Command Center Agent was installed to:\n{0}\n\nAutostart is enabled and it is running in the background.",
                            installedExe);
                    MessageBox.Show(msg, "PC Command Center", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            }
            catch (Exception ex)
            {
                if (!silent)
                {
                    MessageBox.Show("Installation failed:\n" + ex.Message, "PC Command Center", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
        }

        private static void Uninstall(string installDir, string installedExe)
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(RunRegKeyPath, true))
                {
                    if (rk != null && rk.GetValue(RunRegValueName) != null)
                    {
                        rk.DeleteValue(RunRegValueName, false);
                    }
                }

                StopOtherInstances(Process.GetCurrentProcess().Id);

                string currentExe = Process.GetCurrentProcess().MainModule.FileName;
                if (!PathsEqual(currentExe, installedExe) && File.Exists(installedExe))
                {
                    try { File.Delete(installedExe); } catch { }
                }

                MessageBox.Show(
                    "PC Command Center Agent has been stopped and removed from Windows startup.",
                    "PC Command Center",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Uninstall error:\n" + ex.Message, "PC Command Center", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static bool CheckAgentRunning(string installDir)
        {
            try
            {
                string path = Path.Combine(installDir, StateFileName);
                if (!File.Exists(path)) return false;
                Dictionary<string, object> data = ParseJsonObject(File.ReadAllText(path, Encoding.UTF8));
                object pidObj;
                int pid;
                if (data.TryGetValue("pid", out pidObj) && pidObj != null && int.TryParse(pidObj.ToString(), out pid) && pid > 0)
                {
                    try { using (Process p = Process.GetProcessById(pid)) { if (!p.HasExited) return true; } } catch { }
                }
            }
            catch { }
            return false;
        }

        private static string ResolveInstallDir()
        {
            string programDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), AppFolderName);
            try
            {
                Directory.CreateDirectory(programDataDir);
                string probe = Path.Combine(programDataDir, ".write_test");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return programDataDir;
            }
            catch
            {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppFolderName);
            }
        }

        private static string GetStateFilePath()
        {
            string exeDir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
            if (!string.IsNullOrEmpty(exeDir) &&
                string.Equals(Path.GetFileName(exeDir), AppFolderName, StringComparison.OrdinalIgnoreCase))
            {
                return Path.Combine(exeDir, StateFileName);
            }
            return Path.Combine(ResolveInstallDir(), StateFileName);
        }

        private static void WriteAgentState(bool synced)
        {
            try
            {
                string path = GetStateFilePath();
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                JavaScriptSerializer ser = new JavaScriptSerializer();
                string json = ser.Serialize(new Dictionary<string, object>
                {
                    { "mode", "cloud-outbound" },
                    { "serverUrl", AgentApiUrl },
                    { "deviceKey", DeviceKey },
                    { "pid", Process.GetCurrentProcess().Id },
                    { "version", BuildConfig.Version },
                    { "hostname", Environment.MachineName },
                    { "synced", synced },
                    { "lastSyncOkAt", LastSyncOkAt },
                    { "lastError", LastSyncError }
                });
                File.WriteAllText(path, json, Encoding.UTF8);
            }
            catch { }
        }

        // --- Configuration (.env + process env + build-time defaults) ---
        private static void LoadConfig()
        {
            Dictionary<string, string> envMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            string exeDir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName) ?? ".";
            string parentDir = Directory.GetParent(exeDir) != null ? Directory.GetParent(exeDir).FullName : null;

            // Load .env files (parent first, then local overrides)
            if (!string.IsNullOrEmpty(parentDir)) LoadEnvFile(Path.Combine(parentDir, ".env"), envMap);
            LoadEnvFile(Path.Combine(exeDir, ".env"), envMap);

            Host = ResolveConfig("HOST", envMap, BuildConfig.DefaultHost, "0.0.0.0");
            string portStr = ResolveConfig("PORT", envMap, BuildConfig.DefaultPort, "0");
            int parsedPort;
            if (int.TryParse(portStr, out parsedPort) && parsedPort >= 0 && parsedPort <= 65535) Port = parsedPort;

            ApiToken = ResolveConfig("PC_HUB_API_TOKEN", envMap, BuildConfig.DefaultApiToken, "pc-hub-local-token-change-me");
            UpdateBaseUrl = ResolveConfig("PC_HUB_UPDATE_URL", envMap, BuildConfig.DefaultUpdateUrl, UpdateBaseUrl);

            string srvUrl = ResolveConfig("PC_HUB_SERVER_URL", envMap, BuildConfig.DefaultServerUrl, "");
            if (!string.IsNullOrEmpty(srvUrl))
            {
                srvUrl = srvUrl.TrimEnd('/');
                AgentApiUrl = srvUrl.EndsWith(".php", StringComparison.OrdinalIgnoreCase) ? srvUrl : (srvUrl + "/agent.php");
            }
            else if (!string.IsNullOrEmpty(UpdateBaseUrl))
            {
                int idx = UpdateBaseUrl.LastIndexOf("/update.php", StringComparison.OrdinalIgnoreCase);
                AgentApiUrl = idx >= 0 ? (UpdateBaseUrl.Substring(0, idx) + "/agent.php") : UpdateBaseUrl;
            }
            DeviceKey = ComputeDeviceKey();

            string autoStr = ResolveConfig("PC_HUB_AUTO_UPDATE", envMap, BuildConfig.DefaultAutoUpdate, "1");
            AutoUpdateEnabled = autoStr != "0";

            string intStr = ResolveConfig("PC_HUB_UPDATE_INTERVAL_SEC", envMap, BuildConfig.DefaultUpdateIntervalSec, "60");
            int parsedInt;
            if (int.TryParse(intStr, out parsedInt)) UpdateIntervalSec = Math.Max(15, parsedInt);

            _currentSha256 = ComputeFileSha256(Process.GetCurrentProcess().MainModule.FileName);
        }

        private static string ResolveConfig(string key, Dictionary<string, string> envFile, string buildDefault, string fallback)
        {
            string procVal = Environment.GetEnvironmentVariable(key);
            if (!string.IsNullOrEmpty(procVal)) return procVal.Trim();

            string fileVal;
            if (envFile.TryGetValue(key, out fileVal) && !string.IsNullOrEmpty(fileVal)) return fileVal.Trim();

            if (!string.IsNullOrEmpty(buildDefault) && !buildDefault.StartsWith("__PC_HUB_")) return buildDefault.Trim();

            return fallback;
        }

        private static void LoadEnvFile(string path, Dictionary<string, string> target)
        {
            try
            {
                if (!File.Exists(path)) return;
                foreach (string rawLine in File.ReadAllLines(path, Encoding.UTF8))
                {
                    string line = rawLine.Trim();
                    if (line.Length == 0 || line.StartsWith("#")) continue;
                    int eq = line.IndexOf('=');
                    if (eq <= 0) continue;
                    string k = line.Substring(0, eq).Trim();
                    string v = line.Substring(eq + 1).Trim();
                    if (v.Length >= 2 && ((v.StartsWith("\"") && v.EndsWith("\"")) || (v.StartsWith("'") && v.EndsWith("'"))))
                    {
                        v = v.Substring(1, v.Length - 2);
                    }
                    target[k] = v;
                }
            }
            catch { }
        }

        // --- Outbound HTTPS Push/Poll Engine (zero open ports, zero firewall prompts, works through any NAT) ---
        private static void RunServer()
        {
            string currentExe = Process.GetCurrentProcess().MainModule.FileName;

            // Clean up .old binary left over from a previous self-update
            try
            {
                string oldExe = currentExe + ".old";
                if (File.Exists(oldExe)) File.Delete(oldExe);
            }
            catch { }

            // One-time auto-migration: if running from old %LOCALAPPDATA%\PCCommandCenter, migrate to C:\ProgramData\PCCommandCenter
            try
            {
                string legacyDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppFolderName);
                string preferredDir = ResolveInstallDir();
                if (!PathsEqual(legacyDir, preferredDir) &&
                    PathsEqual(Path.GetDirectoryName(currentExe) ?? "", legacyDir))
                {
                    string targetExe = Path.Combine(preferredDir, ExeName);
                    File.Copy(currentExe, targetExe, true);
                    using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(RunRegKeyPath, true))
                    {
                        if (rk != null)
                        {
                            rk.SetValue(RunRegValueName, string.Format("\"{0}\" --run", targetExe));
                        }
                    }
                    ProcessStartInfo mpsi = new ProcessStartInfo();
                    mpsi.FileName = targetExe;
                    mpsi.Arguments = "--run";
                    mpsi.WorkingDirectory = preferredDir;
                    mpsi.UseShellExecute = false;
                    mpsi.CreateNoWindow = true;
                    Process.Start(mpsi);
                    return;
                }
            }
            catch { }

            // Retry acquiring mutex for up to 5s to allow clean handoff during self-update restart
            Mutex mutex = null;
            bool acquired = false;
            for (int attempt = 0; attempt < 20; attempt++)
            {
                bool createdNew;
                mutex = new Mutex(true, "Local\\PCCommandCenterAgent", out createdNew);
                if (createdNew)
                {
                    acquired = true;
                    break;
                }
                mutex.Close();
                mutex = null;
                Thread.Sleep(250);
            }
            if (!acquired || mutex == null) return;

            using (mutex)
            {
                // Prime CPU baseline
                GetCpuUsagePercent();
                WriteAgentState(false);

                long lastAutoUpdateCheck = ToUnixMs(DateTime.UtcNow) - ((long)UpdateIntervalSec * 1000L) + 12000L;

                while (_running)
                {
                    bool active = false;
                    try
                    {
                        active = PerformCloudSync();
                        LastSyncOkAt = ToUnixMs(DateTime.UtcNow);
                        LastSyncError = "";
                        WriteAgentState(true);
                    }
                    catch (Exception ex)
                    {
                        LastSyncError = ex.Message;
                        WriteAgentState(false);
                    }

                    if (_restartPending) break;

                    // Periodic verified .exe auto-update check
                    if (AutoUpdateEnabled && !string.IsNullOrEmpty(UpdateBaseUrl))
                    {
                        long nowMs = ToUnixMs(DateTime.UtcNow);
                        if ((nowMs - lastAutoUpdateCheck) >= ((long)UpdateIntervalSec * 1000L))
                        {
                            lastAutoUpdateCheck = nowMs;
                            try { CheckAndApplyUpdate(); } catch { }
                            if (_restartPending) break;
                        }
                    }

                    if (active)
                    {
                        // Active viewing mode: fast command polls (600ms x 4 = ~2.4s) between telemetry pushes
                        for (int i = 0; i < 4 && _running && !_restartPending; i++)
                        {
                            Thread.Sleep(600);
                            try
                            {
                                bool stillActive = PollPendingCommands();
                                if (!stillActive) break;
                            }
                            catch { break; }
                        }
                    }
                    else
                    {
                        // Idle mode: check again in 3 seconds so first interactive click never times out
                        for (int i = 0; i < 3 && _running && !_restartPending; i++)
                        {
                            Thread.Sleep(1000);
                        }
                    }
                }
            }

            if (_restartPending)
            {
                try
                {
                    string exePath = Process.GetCurrentProcess().MainModule.FileName;
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = exePath;
                    psi.Arguments = "--run";
                    psi.WorkingDirectory = Path.GetDirectoryName(exePath) ?? ".";
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    Process.Start(psi);
                }
                catch { }
            }
        }

        private static bool PerformCloudSync()
        {
            if (string.IsNullOrEmpty(AgentApiUrl)) throw new InvalidOperationException("PC_HUB_SERVER_URL is not configured");

            Dictionary<string, object> telemetry = new Dictionary<string, object>
            {
                { "system", GetSystemSummary() },
                { "disks", GetDisks() },
                { "apps", GetOpenedApps() },
                { "processes", GetTopProcesses() },
                { "ports", GetListeningPorts() },
                { "hardware", GetHardwareInfo() },
                { "updateStatus", GetUpdateStatus() }
            };

            Dictionary<string, object> payload = new Dictionary<string, object>
            {
                { "deviceKey", DeviceKey },
                { "hostname", Environment.MachineName },
                { "port", 0 },
                { "version", BuildConfig.Version },
                { "osInfo", "Windows " + Environment.OSVersion.Version.ToString() + (Environment.Is64BitOperatingSystem ? " (x64)" : " (x86)") },
                { "ips", GetLocalIps() },
                { "telemetry", telemetry }
            };

            Dictionary<string, object> resp = PostJson(AgentApiUrl + "?action=sync", payload, 12000);
            ProcessCommandsFromResponse(resp);

            object actObj;
            return resp.TryGetValue("active", out actObj) && actObj is bool && (bool)actObj;
        }

        private static bool PollPendingCommands()
        {
            if (string.IsNullOrEmpty(AgentApiUrl)) return false;
            Dictionary<string, object> resp = PostJson(AgentApiUrl + "?action=poll", new Dictionary<string, object>
            {
                { "deviceKey", DeviceKey }
            }, 6000);
            ProcessCommandsFromResponse(resp);

            object actObj;
            return resp.TryGetValue("active", out actObj) && actObj is bool && (bool)actObj;
        }

        private static void ProcessCommandsFromResponse(Dictionary<string, object> resp)
        {
            object cmdsObj;
            if (!resp.TryGetValue("commands", out cmdsObj) || cmdsObj == null) return;
            System.Collections.IEnumerable cmds = cmdsObj as System.Collections.IEnumerable;
            if (cmds == null || cmdsObj is string) return;

            foreach (object item in cmds)
            {
                Dictionary<string, object> cmd = item as Dictionary<string, object>;
                if (cmd == null) continue;
                int id = cmd.ContainsKey("id") && cmd["id"] != null ? Convert.ToInt32(cmd["id"]) : 0;
                string name = cmd.ContainsKey("command") && cmd["command"] != null ? cmd["command"].ToString() : "";
                Dictionary<string, object> p = cmd.ContainsKey("payload") ? (cmd["payload"] as Dictionary<string, object>) : null;
                if (p == null) p = new Dictionary<string, object>();
                if (id <= 0 || string.IsNullOrEmpty(name)) continue;

                ExecuteAndReportCommand(id, name, p);
            }
        }

        private static void ExecuteAndReportCommand(int cmdId, string command, Dictionary<string, object> p)
        {
            try
            {
                if (command == "preview")
                {
                    object pidObj, hwndObj;
                    p.TryGetValue("pid", out pidObj);
                    p.TryGetValue("hwnd", out hwndObj);
                    byte[] jpeg = CapturePreviewJpeg(
                        pidObj != null ? pidObj.ToString() : "screen",
                        hwndObj != null ? hwndObj.ToString() : "");
                    JavaScriptSerializer imgSer = new JavaScriptSerializer();
                    imgSer.MaxJsonLength = 8 * 1024 * 1024;
                    byte[] imgJson = Encoding.UTF8.GetBytes(imgSer.Serialize(new Dictionary<string, object>
                    {
                        { "imageBase64", Convert.ToBase64String(jpeg) },
                        { "mime", "image/jpeg" }
                    }));
                    PostRaw(string.Format("{0}?action=result&id={1}&status=done", AgentApiUrl, cmdId), "application/json; charset=utf-8", imgJson, 12000);
                    return;
                }

                object resultObj;
                if (command == "files")
                {
                    object pathObj;
                    p.TryGetValue("path", out pathObj);
                    resultObj = ListDirectory(pathObj != null ? pathObj.ToString() : "");
                }
                else if (command == "installed-apps")
                {
                    object refObj;
                    bool force = p.TryGetValue("refresh", out refObj) && refObj != null && refObj.ToString() == "1";
                    resultObj = GetInstalledApps(force);
                }
                else if (command == "app-action")
                {
                    object pidObj, actionObj, hwndObj;
                    p.TryGetValue("pid", out pidObj);
                    p.TryGetValue("action", out actionObj);
                    p.TryGetValue("hwnd", out hwndObj);
                    resultObj = ControlAppWindow(pidObj, actionObj != null ? actionObj.ToString() : "", hwndObj);
                }
                else if (command == "launch-app")
                {
                    object appIdObj;
                    p.TryGetValue("appId", out appIdObj);
                    resultObj = LaunchInstalledApp(appIdObj != null ? appIdObj.ToString() : "");
                }
                else if (command == "open")
                {
                    object pathObj, appObj;
                    p.TryGetValue("path", out pathObj);
                    p.TryGetValue("app", out appObj);
                    resultObj = OpenOnHost(pathObj != null ? pathObj.ToString() : "", appObj != null ? appObj.ToString() : "");
                }
                else if (command == "check-update")
                {
                    resultObj = CheckAndApplyUpdate();
                }
                else
                {
                    throw new InvalidOperationException("Unsupported command: " + command);
                }

                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 8 * 1024 * 1024;
                byte[] jsonBytes = Encoding.UTF8.GetBytes(ser.Serialize(resultObj));
                PostRaw(string.Format("{0}?action=result&id={1}&status=done", AgentApiUrl, cmdId), "application/json; charset=utf-8", jsonBytes, 10000);
                if (command == "app-action" || command == "launch-app")
                {
                    // Immediately push a fresh telemetry snapshot so the dashboard reflects closed/launched windows right away
                    try { Thread.Sleep(250); PerformCloudSync(); } catch { }
                }
            }
            catch (Exception ex)
            {
                try
                {
                    JavaScriptSerializer ser = new JavaScriptSerializer();
                    byte[] errBytes = Encoding.UTF8.GetBytes(ser.Serialize(new Dictionary<string, object> { { "error", ex.Message } }));
                    PostRaw(string.Format("{0}?action=result&id={1}&status=error", AgentApiUrl, cmdId), "application/json; charset=utf-8", errBytes, 6000);
                }
                catch { }
            }
        }

        private static Dictionary<string, object> PostJson(string url, object data, int timeoutMs)
        {
            JavaScriptSerializer ser = new JavaScriptSerializer();
            ser.MaxJsonLength = 8 * 1024 * 1024;
            byte[] bytes = Encoding.UTF8.GetBytes(ser.Serialize(data));
            string respText = PostRaw(url, "application/json; charset=utf-8", bytes, timeoutMs);
            return ParseJsonObject(respText);
        }

        private static byte[] GetRaw(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "GET";
            req.Headers["X-API-Token"] = ApiToken;
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
            using (Stream rs = res.GetResponseStream())
            using (MemoryStream ms = new MemoryStream())
            {
                rs.CopyTo(ms);
                return ms.ToArray();
            }
        }

        private static Dictionary<string, object> CheckAndApplyUpdate()
        {
            lock (UpdateLock)
            {
                if (_updateChecking)
                {
                    return new Dictionary<string, object> { { "updated", false }, { "status", "already-checking" } };
                }
                _updateChecking = true;
                _lastUpdateCheckAt = ToUnixMs(DateTime.UtcNow);
                _lastUpdateError = "";
            }

            string exePath = Process.GetCurrentProcess().MainModule.FileName;
            string tmpNew = exePath + ".new";
            string oldBak = exePath + ".old";

            try
            {
                if (string.IsNullOrEmpty(UpdateBaseUrl))
                {
                    throw new InvalidOperationException("Update URL is not configured");
                }

                string sep = UpdateBaseUrl.Contains("?") ? "&" : "?";
                byte[] manifestBytes = GetRaw(UpdateBaseUrl + sep + "action=manifest", 8000);
                Dictionary<string, object> parsed = ParseJsonObject(Encoding.UTF8.GetString(manifestBytes));

                bool avail = parsed.ContainsKey("available") && parsed["available"] is bool && (bool)parsed["available"];
                Dictionary<string, object> remote = parsed.ContainsKey("manifest") ? (parsed["manifest"] as Dictionary<string, object>) : null;
                string remoteSha = (remote != null && remote.ContainsKey("sha256") && remote["sha256"] != null) ? remote["sha256"].ToString().Trim().ToLowerInvariant() : "";
                string remoteFile = (remote != null && remote.ContainsKey("filename") && remote["filename"] != null) ? remote["filename"].ToString().Trim() : "";
                string remoteVer = (remote != null && remote.ContainsKey("version") && remote["version"] != null) ? remote["version"].ToString().Trim() : "unknown";

                if (!avail || remote == null || string.IsNullOrEmpty(remoteSha))
                {
                    lock (UpdateLock) { _remoteManifest = null; _lastUpdateStatus = "no-release"; }
                    return new Dictionary<string, object> { { "updated", false }, { "status", "no-release" } };
                }

                lock (UpdateLock) { _remoteManifest = remote; }

                if (!remoteFile.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                {
                    lock (UpdateLock) { _lastUpdateStatus = "skipped-non-exe"; }
                    return new Dictionary<string, object> { { "updated", false }, { "status", "skipped-non-exe" } };
                }

                _currentSha256 = ComputeFileSha256(exePath);
                if (string.Equals(remoteSha, _currentSha256, StringComparison.OrdinalIgnoreCase))
                {
                    lock (UpdateLock) { _lastUpdateStatus = "up-to-date"; }
                    return new Dictionary<string, object> { { "updated", false }, { "status", "up-to-date" }, { "version", BuildConfig.Version } };
                }

                // Download & verify SHA-256 + MZ PE header
                byte[] exeBytes = GetRaw(UpdateBaseUrl + sep + "action=download", 20000);
                if (exeBytes.Length < 1024 || exeBytes[0] != (byte)'M' || exeBytes[1] != (byte)'Z')
                {
                    throw new InvalidOperationException("Downloaded update is not a valid .exe");
                }

                string actualSha;
                using (SHA256 sha = SHA256.Create())
                {
                    actualSha = BitConverter.ToString(sha.ComputeHash(exeBytes)).Replace("-", "").ToLowerInvariant();
                }
                if (!string.Equals(actualSha, remoteSha, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("SHA-256 mismatch on downloaded update");
                }

                // Atomic Windows swap: write .new -> rename running .exe to .old -> move .new to .exe
                File.WriteAllBytes(tmpNew, exeBytes);
                if (File.Exists(oldBak))
                {
                    try { File.Delete(oldBak); } catch { }
                }
                File.Move(exePath, oldBak);
                File.Move(tmpNew, exePath);

                lock (UpdateLock)
                {
                    _currentSha256 = actualSha;
                    _lastUpdateStatus = "updated-restarting";
                }
                _restartPending = true;
                _running = false;

                return new Dictionary<string, object>
                {
                    { "updated", true },
                    { "status", "updated-restarting" },
                    { "newVersion", remoteVer },
                    { "sha256", actualSha }
                };
            }
            catch (Exception ex)
            {
                try { if (File.Exists(tmpNew)) File.Delete(tmpNew); } catch { }
                lock (UpdateLock)
                {
                    _lastUpdateStatus = "error";
                    _lastUpdateError = ex.Message;
                }
                return new Dictionary<string, object> { { "updated", false }, { "status", "error" }, { "error", ex.Message } };
            }
            finally
            {
                lock (UpdateLock) { _updateChecking = false; }
            }
        }

        private static string PostRaw(string url, string contentType, byte[] body, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = "POST";
            req.ContentType = contentType;
            req.Headers["X-API-Token"] = ApiToken;
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.ContentLength = body.Length;
            using (Stream s = req.GetRequestStream())
            {
                if (body.Length > 0) s.Write(body, 0, body.Length);
            }
            using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
            using (Stream rs = res.GetResponseStream())
            using (StreamReader sr = new StreamReader(rs, Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private static void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 8000;
                    client.SendTimeout = 10000;

                    IPEndPoint remoteEp = client.Client.RemoteEndPoint as IPEndPoint;
                    string remoteIp = remoteEp != null ? remoteEp.Address.ToString() : "";

                    NetworkStream stream = client.GetStream();

                    if (!IsPrivateOrLocalIp(remoteIp))
                    {
                        WriteJson(stream, 403, "Forbidden", new Dictionary<string, object> { { "error", "Forbidden: local/private network access only" } }, null);
                        return;
                    }

                    HttpRequest req = ReadHttpRequest(stream);
                    if (req == null) return;

                    string corsOrigin = GetAllowedCorsOrigin(req.Headers);

                    if (req.Method == "OPTIONS")
                    {
                        WriteEmpty(stream, 204, "No Content", corsOrigin);
                        return;
                    }

                    // Health endpoint (no auth required)
                    if (req.Method == "GET" && (req.Path == "/" || req.Path == "/health"))
                    {
                        WriteJson(stream, 200, "OK", new Dictionary<string, object>
                        {
                            { "status", "ok" },
                            { "service", "pc-hub-api" },
                            { "version", BuildConfig.Version },
                            { "runtime", "dotnet-native" },
                            { "deviceKey", DeviceKey },
                            { "port", ActivePort },
                            { "authRequired", true },
                            { "endpoints", new[] {
                                "/api/system", "/api/disks", "/api/apps", "/api/installed-apps",
                                "/api/processes", "/api/ports", "/api/hardware", "/api/files",
                                "/api/preview", "/api/update-status", "/api/open",
                                "/api/app-action", "/api/launch-app", "/api/check-update"
                            }}
                        }, corsOrigin);
                        return;
                    }

                    if (req.Path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
                    {
                        string token;
                        req.Headers.TryGetValue("x-api-token", out token);
                        if (!IsValidToken(token))
                        {
                            WriteJson(stream, 401, "Unauthorized", new Dictionary<string, object> { { "error", "Unauthorized: invalid or missing X-API-Token" } }, corsOrigin);
                            return;
                        }
                    }

                    try
                    {
                        RouteRequest(req, stream, corsOrigin);
                    }
                    catch (Exception ex)
                    {
                        WriteJson(stream, 500, "Internal Server Error", new Dictionary<string, object> { { "error", ex.Message } }, corsOrigin);
                    }
                }
                catch { }
            }
        }

        private static void RouteRequest(HttpRequest req, NetworkStream stream, string corsOrigin)
        {
            if (req.Method == "GET" && req.Path == "/api/system")
            {
                WriteJson(stream, 200, "OK", GetSystemSummary(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/disks")
            {
                WriteJson(stream, 200, "OK", GetDisks(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/apps")
            {
                WriteJson(stream, 200, "OK", GetOpenedApps(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/installed-apps")
            {
                string refreshVal;
                bool force = req.Query.TryGetValue("refresh", out refreshVal) && refreshVal == "1";
                WriteJson(stream, 200, "OK", GetInstalledApps(force), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/processes")
            {
                WriteJson(stream, 200, "OK", GetTopProcesses(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/ports")
            {
                WriteJson(stream, 200, "OK", GetListeningPorts(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/hardware")
            {
                WriteJson(stream, 200, "OK", GetHardwareInfo(), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/files")
            {
                string targetPath;
                req.Query.TryGetValue("path", out targetPath);
                WriteJson(stream, 200, "OK", ListDirectory(targetPath), corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/preview")
            {
                string pidParam;
                if (!req.Query.TryGetValue("pid", out pidParam) || string.IsNullOrEmpty(pidParam)) pidParam = "screen";
                string hwndParam;
                req.Query.TryGetValue("hwnd", out hwndParam);
                byte[] jpeg = CapturePreviewJpeg(pidParam, hwndParam);
                WriteBinary(stream, 200, "OK", "image/jpeg", jpeg, corsOrigin);
                return;
            }
            if (req.Method == "GET" && req.Path == "/api/update-status")
            {
                WriteJson(stream, 200, "OK", GetUpdateStatus(), corsOrigin);
                return;
            }
            if (req.Method == "POST" && req.Path == "/api/app-action")
            {
                Dictionary<string, object> body = ParseJsonObject(req.Body);
                object pidObj, actionObj, hwndObj;
                body.TryGetValue("pid", out pidObj);
                body.TryGetValue("action", out actionObj);
                body.TryGetValue("hwnd", out hwndObj);
                WriteJson(stream, 200, "OK", ControlAppWindow(pidObj, actionObj != null ? actionObj.ToString() : "", hwndObj), corsOrigin);
                return;
            }
            if (req.Method == "POST" && req.Path == "/api/launch-app")
            {
                Dictionary<string, object> body = ParseJsonObject(req.Body);
                object appIdObj;
                body.TryGetValue("appId", out appIdObj);
                WriteJson(stream, 200, "OK", LaunchInstalledApp(appIdObj != null ? appIdObj.ToString() : ""), corsOrigin);
                return;
            }
            if (req.Method == "POST" && req.Path == "/api/open")
            {
                Dictionary<string, object> body = ParseJsonObject(req.Body);
                object pathObj, appObj;
                body.TryGetValue("path", out pathObj);
                body.TryGetValue("app", out appObj);
                WriteJson(stream, 200, "OK", OpenOnHost(pathObj != null ? pathObj.ToString() : "", appObj != null ? appObj.ToString() : ""), corsOrigin);
                return;
            }
            if (req.Method == "POST" && req.Path == "/api/check-update")
            {
                WriteJson(stream, 200, "OK", new Dictionary<string, object>
                {
                    { "updated", false },
                    { "status", "up-to-date" },
                    { "version", BuildConfig.Version }
                }, corsOrigin);
                return;
            }

            WriteJson(stream, 404, "Not Found", new Dictionary<string, object> { { "error", "Not found" } }, corsOrigin);
        }

        // --- Minimal HTTP Request/Response Helpers ---
        private sealed class HttpRequest
        {
            public string Method;
            public string Path;
            public Dictionary<string, string> Query = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            public Dictionary<string, string> Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            public string Body = "";
        }

        private static HttpRequest ReadHttpRequest(NetworkStream stream)
        {
            MemoryStream headerBuf = new MemoryStream();
            byte[] one = new byte[1];
            int match = 0;
            while (headerBuf.Length < 16384)
            {
                int n = stream.Read(one, 0, 1);
                if (n <= 0) return null;
                headerBuf.WriteByte(one[0]);
                if ((match == 0 && one[0] == '\r') ||
                    (match == 1 && one[0] == '\n') ||
                    (match == 2 && one[0] == '\r') ||
                    (match == 3 && one[0] == '\n'))
                {
                    match++;
                    if (match == 4) break;
                }
                else
                {
                    match = (one[0] == '\r') ? 1 : 0;
                }
            }

            string headerText = Encoding.ASCII.GetString(headerBuf.ToArray());
            string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.None);
            if (lines.Length == 0) return null;

            string[] reqLine = lines[0].Split(' ');
            if (reqLine.Length < 2) return null;

            HttpRequest req = new HttpRequest();
            req.Method = reqLine[0].ToUpperInvariant();

            string rawUrl = reqLine[1];
            int qIdx = rawUrl.IndexOf('?');
            if (qIdx >= 0)
            {
                req.Path = rawUrl.Substring(0, qIdx);
                string qs = rawUrl.Substring(qIdx + 1);
                foreach (string pair in qs.Split('&'))
                {
                    if (string.IsNullOrEmpty(pair)) continue;
                    int eq = pair.IndexOf('=');
                    string k = eq >= 0 ? Uri.UnescapeDataString(pair.Substring(0, eq).Replace('+', ' ')) : Uri.UnescapeDataString(pair.Replace('+', ' '));
                    string v = eq >= 0 ? Uri.UnescapeDataString(pair.Substring(eq + 1).Replace('+', ' ')) : "";
                    req.Query[k] = v;
                }
            }
            else
            {
                req.Path = rawUrl;
            }

            for (int i = 1; i < lines.Length; i++)
            {
                if (string.IsNullOrEmpty(lines[i])) break;
                int colon = lines[i].IndexOf(':');
                if (colon <= 0) continue;
                string hk = lines[i].Substring(0, colon).Trim().ToLowerInvariant();
                string hv = lines[i].Substring(colon + 1).Trim();
                req.Headers[hk] = hv;
            }

            string clStr;
            int contentLength;
            if (req.Headers.TryGetValue("content-length", out clStr) && int.TryParse(clStr, out contentLength) && contentLength > 0)
            {
                if (contentLength > 65536) throw new InvalidOperationException("Request body too large");
                byte[] bodyBytes = new byte[contentLength];
                int readTotal = 0;
                while (readTotal < contentLength)
                {
                    int r = stream.Read(bodyBytes, readTotal, contentLength - readTotal);
                    if (r <= 0) break;
                    readTotal += r;
                }
                req.Body = Encoding.UTF8.GetString(bodyBytes, 0, readTotal);
            }

            return req;
        }

        private static string GetAllowedCorsOrigin(Dictionary<string, string> headers)
        {
            string origin;
            if (!headers.TryGetValue("origin", out origin) || string.IsNullOrEmpty(origin)) return null;
            if (origin.StartsWith("http://127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("https://127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("http://localhost", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("https://localhost", StringComparison.OrdinalIgnoreCase))
            {
                return origin;
            }
            return null;
        }

        private static void WriteEmpty(NetworkStream stream, int code, string reason, string corsOrigin)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendFormat("HTTP/1.1 {0} {1}\r\n", code, reason);
            AppendCorsHeaders(sb, corsOrigin);
            sb.Append("Content-Length: 0\r\nConnection: close\r\n\r\n");
            byte[] bytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(bytes, 0, bytes.Length);
        }

        private static void WriteJson(NetworkStream stream, int code, string reason, object data, string corsOrigin)
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 8 * 1024 * 1024;
            string json = serializer.Serialize(data);
            byte[] payload = Encoding.UTF8.GetBytes(json);
            WriteBinary(stream, code, reason, "application/json; charset=utf-8", payload, corsOrigin);
        }

        private static void WriteBinary(NetworkStream stream, int code, string reason, string contentType, byte[] payload, string corsOrigin)
        {
            StringBuilder sb = new StringBuilder();
            sb.AppendFormat("HTTP/1.1 {0} {1}\r\n", code, reason);
            sb.AppendFormat("Content-Type: {0}\r\n", contentType);
            sb.AppendFormat("Content-Length: {0}\r\n", payload.Length);
            sb.Append("Cache-Control: no-store\r\n");
            AppendCorsHeaders(sb, corsOrigin);
            sb.Append("Connection: close\r\n\r\n");

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (payload.Length > 0) stream.Write(payload, 0, payload.Length);
        }

        private static void AppendCorsHeaders(StringBuilder sb, string corsOrigin)
        {
            if (!string.IsNullOrEmpty(corsOrigin))
            {
                sb.AppendFormat("Access-Control-Allow-Origin: {0}\r\n", corsOrigin);
                sb.Append("Vary: Origin\r\n");
                sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
                sb.Append("Access-Control-Allow-Headers: Content-Type, X-API-Token\r\n");
            }
        }

        private static Dictionary<string, object> ParseJsonObject(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new Dictionary<string, object>();
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            Dictionary<string, object> obj = serializer.Deserialize<Dictionary<string, object>>(json);
            return obj ?? new Dictionary<string, object>();
        }

        // --- Security Helpers ---
        private static bool IsPrivateOrLocalIp(string rawIp)
        {
            if (string.IsNullOrEmpty(rawIp)) return false;
            string ip = rawIp.StartsWith("::ffff:", StringComparison.OrdinalIgnoreCase) ? rawIp.Substring(7) : rawIp;
            if (ip == "127.0.0.1" || ip == "::1") return true;
            if (ip.StartsWith("10.") || ip.StartsWith("192.168.")) return true;
            if (ip.StartsWith("172."))
            {
                string[] parts = ip.Split('.');
                int oct;
                if (parts.Length >= 2 && int.TryParse(parts[1], out oct) && oct >= 16 && oct <= 31) return true;
            }
            return false;
        }

        private static bool IsValidToken(string provided)
        {
            if (string.IsNullOrEmpty(provided)) return false;
            byte[] a = Encoding.UTF8.GetBytes(provided);
            byte[] b = Encoding.UTF8.GetBytes(ApiToken);
            if (a.Length != b.Length) return false;
            int diff = 0;
            for (int i = 0; i < a.Length; i++) diff |= (a[i] ^ b[i]);
            return diff == 0;
        }

        private static string ComputeFileSha256(string path)
        {
            try
            {
                using (SHA256 sha = SHA256.Create())
                using (FileStream fs = File.OpenRead(path))
                {
                    byte[] hash = sha.ComputeHash(fs);
                    return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant();
                }
            }
            catch
            {
                return "";
            }
        }

        private static string ComputeDeviceKey()
        {
            string seed = Environment.MachineName;
            try
            {
                using (RegistryKey rk = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Cryptography"))
                {
                    if (rk != null)
                    {
                        object mg = rk.GetValue("MachineGuid");
                        if (mg != null) seed = mg.ToString().Trim() + "|" + Environment.MachineName;
                    }
                }
            }
            catch { }

            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(seed));
                return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant().Substring(0, 24);
            }
        }

        private static long ToUnixMs(DateTime dt)
        {
            return (long)(dt.ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        // --- System Telemetry ---
        private static int GetCpuUsagePercent()
        {
            lock (CpuLock)
            {
                FILETIME idle, kernel, user;
                if (!GetSystemTimes(out idle, out kernel, out user)) return 0;
                ulong curIdle = FileTimeToUInt64(idle);
                ulong curKernel = FileTimeToUInt64(kernel);
                ulong curUser = FileTimeToUInt64(user);

                ulong idleDiff = curIdle - _prevIdle;
                ulong kernelDiff = curKernel - _prevKernel;
                ulong userDiff = curUser - _prevUser;

                _prevIdle = curIdle;
                _prevKernel = curKernel;
                _prevUser = curUser;

                ulong total = kernelDiff + userDiff;
                if (total == 0) return 0;
                double pct = (1.0 - ((double)idleDiff / (double)total)) * 100.0;
                return Math.Max(0, Math.Min(100, (int)Math.Round(pct)));
            }
        }

        private static string GetCpuModel()
        {
            if (!string.IsNullOrEmpty(_cachedCpuModel)) return _cachedCpuModel;
            try
            {
                using (RegistryKey rk = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0"))
                {
                    if (rk != null)
                    {
                        object val = rk.GetValue("ProcessorNameString");
                        if (val != null)
                        {
                            _cachedCpuModel = val.ToString().Trim();
                            return _cachedCpuModel;
                        }
                    }
                }
            }
            catch { }
            _cachedCpuModel = "Unknown CPU";
            return _cachedCpuModel;
        }

        private static List<Dictionary<string, object>> GetLocalIps()
        {
            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            try
            {
                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus != OperationalStatus.Up) continue;
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    foreach (UnicastIPAddressInformation ua in ni.GetIPProperties().UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ua.Address))
                        {
                            list.Add(new Dictionary<string, object>
                            {
                                { "interface", ni.Name },
                                { "address", ua.Address.ToString() }
                            });
                        }
                    }
                }
            }
            catch { }
            return list;
        }

        private static Dictionary<string, object> GetSystemSummary()
        {
            MEMORYSTATUSEX mem = new MEMORYSTATUSEX();
            mem.dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            GlobalMemoryStatusEx(ref mem);

            ulong totalMem = mem.ullTotalPhys;
            ulong freeMem = mem.ullAvailPhys;
            ulong usedMem = totalMem > freeMem ? totalMem - freeMem : 0;
            int memPct = totalMem > 0 ? (int)Math.Round(((double)usedMem / (double)totalMem) * 100.0) : 0;

            return new Dictionary<string, object>
            {
                { "hostname", Environment.MachineName },
                { "platform", "win32" },
                { "release", Environment.OSVersion.Version.ToString() },
                { "arch", Environment.Is64BitOperatingSystem ? "x64" : "ia32" },
                { "uptimeSec", (long)(GetTickCount64() / 1000UL) },
                { "homeDir", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) },
                { "cpuModel", GetCpuModel() },
                { "cpuCores", Environment.ProcessorCount },
                { "cpuUsagePercent", GetCpuUsagePercent() },
                { "totalMem", totalMem },
                { "freeMem", freeMem },
                { "usedMem", usedMem },
                { "memUsagePercent", memPct },
                { "ips", GetLocalIps() },
                { "timestamp", ToUnixMs(DateTime.UtcNow) }
            };
        }

        // --- Disks ---
        private static List<Dictionary<string, object>> GetDisks()
        {
            List<Dictionary<string, object>> disks = new List<Dictionary<string, object>>();
            foreach (DriveInfo d in DriveInfo.GetDrives())
            {
                try
                {
                    if (!d.IsReady) continue;
                    long total = d.TotalSize;
                    long free = d.AvailableFreeSpace;
                    long used = Math.Max(0, total - free);
                    int pct = total > 0 ? (int)Math.Round(((double)used / (double)total) * 100.0) : 0;
                    disks.Add(new Dictionary<string, object>
                    {
                        { "mount", d.Name },
                        { "used", used },
                        { "free", free },
                        { "total", total },
                        { "percent", pct }
                    });
                }
                catch { }
            }
            return disks;
        }

        // --- Top Processes ---
        private static List<Dictionary<string, object>> GetTopProcesses()
        {
            List<Dictionary<string, object>> items = new List<Dictionary<string, object>>();
            Process[] all = Process.GetProcesses();
            foreach (Process p in all)
            {
                try
                {
                    long mem = p.WorkingSet64;
                    double cpuSec = 0;
                    try { cpuSec = p.TotalProcessorTime.TotalSeconds; } catch { }
                    items.Add(new Dictionary<string, object>
                    {
                        { "pid", p.Id },
                        { "name", p.ProcessName },
                        { "memBytes", mem },
                        { "cpu", cpuSec.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) }
                    });
                }
                catch { }
                finally
                {
                    try { p.Dispose(); } catch { }
                }
            }
            items.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return Convert.ToInt64(b["memBytes"]).CompareTo(Convert.ToInt64(a["memBytes"]));
            });
            return items.Take(25).ToList();
        }

        // --- Opened Applications (EnumWindows — lists every top-level taskbar window, including multiple Chrome/IDE windows) ---
        private static List<Dictionary<string, object>> GetOpenedApps()
        {
            Process[] all = Process.GetProcesses();
            Dictionary<int, Process> procById = new Dictionary<int, Process>();
            Dictionary<string, long> groupMem = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
            Dictionary<string, int> groupCount = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

            foreach (Process p in all)
            {
                try
                {
                    procById[p.Id] = p;
                    long m = p.WorkingSet64;
                    if (!groupMem.ContainsKey(p.ProcessName)) { groupMem[p.ProcessName] = 0; groupCount[p.ProcessName] = 0; }
                    groupMem[p.ProcessName] += m;
                    groupCount[p.ProcessName] += 1;
                }
                catch { }
            }

            List<Dictionary<string, object>> apps = new List<Dictionary<string, object>>();
            Dictionary<int, Dictionary<string, object>> procMetaCache = new Dictionary<int, Dictionary<string, object>>();

            try
            {
                EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
                {
                    try
                    {
                        if (!IsTopLevelAppWindow(hwnd)) return true;

                        int len = GetWindowTextLength(hwnd);
                        if (len <= 0) return true;
                        StringBuilder sb = new StringBuilder(len + 1);
                        GetWindowText(hwnd, sb, sb.Capacity);
                        string title = sb.ToString().Trim();
                        if (string.IsNullOrWhiteSpace(title)) return true;

                        uint pidU;
                        GetWindowThreadProcessId(hwnd, out pidU);
                        int pid = (int)pidU;
                        Process p;
                        if (!procById.TryGetValue(pid, out p)) return true;

                        Dictionary<string, object> meta;
                        if (!procMetaCache.TryGetValue(pid, out meta))
                        {
                            bool isUwp = string.Equals(p.ProcessName, "ApplicationFrameHost", StringComparison.OrdinalIgnoreCase);
                            string exePath = "";
                            string desc = "";
                            string product = "";
                            string company = "";
                            try
                            {
                                exePath = p.MainModule.FileName ?? "";
                                FileVersionInfo fvi = p.MainModule.FileVersionInfo;
                                desc = fvi.FileDescription ?? "";
                                product = fvi.ProductName ?? "";
                                company = fvi.CompanyName ?? "";
                            }
                            catch { }

                            long? startTimeMs = null;
                            try { startTimeMs = ToUnixMs(p.StartTime); } catch { }
                            double cpuSec = 0;
                            try { cpuSec = Math.Round(p.TotalProcessorTime.TotalSeconds, 1); } catch { }
                            long mem = 0;
                            try { mem = p.WorkingSet64; } catch { }

                            long gMem = isUwp ? mem : (groupMem.ContainsKey(p.ProcessName) ? groupMem[p.ProcessName] : mem);
                            int gCount = isUwp ? 1 : (groupCount.ContainsKey(p.ProcessName) ? groupCount[p.ProcessName] : 1);

                            meta = new Dictionary<string, object>
                            {
                                { "isUwp", isUwp },
                                { "name", p.ProcessName },
                                { "friendly", !string.IsNullOrWhiteSpace(desc) ? desc : (!string.IsNullOrWhiteSpace(product) ? product : p.ProcessName) },
                                { "company", company },
                                { "exePath", exePath },
                                { "responding", p.Responding },
                                { "startTimeMs", startTimeMs },
                                { "memBytes", mem },
                                { "groupMemBytes", gMem },
                                { "instances", gCount },
                                { "cpu", cpuSec }
                            };
                            procMetaCache[pid] = meta;
                        }

                        bool uwp = (bool)meta["isUwp"];
                        string appName = uwp ? title : (string)meta["friendly"];

                        apps.Add(new Dictionary<string, object>
                        {
                            { "pid", pid },
                            { "hwnd", hwnd.ToInt64().ToString() },
                            { "name", meta["name"] },
                            { "appName", appName },
                            { "company", meta["company"] },
                            { "windowTitle", title },
                            { "exePath", meta["exePath"] },
                            { "responding", meta["responding"] },
                            { "startTimeMs", meta["startTimeMs"] },
                            { "memBytes", meta["memBytes"] },
                            { "groupMemBytes", meta["groupMemBytes"] },
                            { "instances", meta["instances"] },
                            { "cpu", meta["cpu"] }
                        });
                    }
                    catch { }
                    return true;
                }, IntPtr.Zero);
            }
            finally
            {
                foreach (Process p in all)
                {
                    try { p.Dispose(); } catch { }
                }
            }

            apps.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                int cmp = Convert.ToInt64(b["groupMemBytes"]).CompareTo(Convert.ToInt64(a["groupMemBytes"]));
                if (cmp != 0) return cmp;
                return string.Compare((string)a["windowTitle"], (string)b["windowTitle"], StringComparison.OrdinalIgnoreCase);
            });
            return apps;
        }

        private static bool IsTopLevelAppWindow(IntPtr hwnd)
        {
            if (!IsWindowVisible(hwnd)) return false;

            int exStyle = GetWindowLong(hwnd, GWL_EXSTYLE);
            bool isAppWindow = (exStyle & WS_EX_APPWINDOW) != 0;
            bool isToolWindow = (exStyle & WS_EX_TOOLWINDOW) != 0;
            if (isToolWindow && !isAppWindow) return false;

            if (!isAppWindow && GetWindow(hwnd, GW_OWNER) != IntPtr.Zero) return false;

            // Exclude cloaked UWP / virtual desktop background windows (Windows 10/11)
            int cloaked = 0;
            try
            {
                if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int))) == 0 && cloaked != 0)
                {
                    return false;
                }
            }
            catch { }

            return true;
        }

        // --- Listening TCP Ports (Native iphlpapi.dll GetExtendedTcpTable) ---
        private static List<Dictionary<string, object>> GetListeningPorts()
        {
            Dictionary<int, string> procNames = new Dictionary<int, string>();
            foreach (Process p in Process.GetProcesses())
            {
                try { procNames[p.Id] = p.ProcessName; } catch { }
                finally { try { p.Dispose(); } catch { } }
            }

            HashSet<int> seen = new HashSet<int>();
            List<Dictionary<string, object>> result = new List<Dictionary<string, object>>();

            int buffSize = 0;
            GetExtendedTcpTable(IntPtr.Zero, ref buffSize, true, 2, TCP_TABLE_OWNER_PID_LISTENER, 0);
            IntPtr buffPtr = Marshal.AllocHGlobal(buffSize);
            try
            {
                if (GetExtendedTcpTable(buffPtr, ref buffSize, true, 2, TCP_TABLE_OWNER_PID_LISTENER, 0) == 0)
                {
                    int rowCount = Marshal.ReadInt32(buffPtr);
                    IntPtr rowPtr = new IntPtr(buffPtr.ToInt64() + 4);
                    int rowSize = Marshal.SizeOf(typeof(MIB_TCPROW_OWNER_PID));
                    for (int i = 0; i < rowCount; i++)
                    {
                        MIB_TCPROW_OWNER_PID row = (MIB_TCPROW_OWNER_PID)Marshal.PtrToStructure(rowPtr, typeof(MIB_TCPROW_OWNER_PID));
                        int port = ((row.localPort & 0xFF) << 8) | ((row.localPort >> 8) & 0xFF);
                        if (port > 0 && !seen.Contains(port))
                        {
                            seen.Add(port);
                            int pid = (int)row.owningPid;
                            string pname;
                            if (!procNames.TryGetValue(pid, out pname)) pname = "pid-" + pid;
                            IPAddress addr = new IPAddress(row.localAddr);
                            result.Add(new Dictionary<string, object>
                            {
                                { "port", port },
                                { "address", addr.ToString() },
                                { "pid", pid },
                                { "process", pname }
                            });
                        }
                        rowPtr = new IntPtr(rowPtr.ToInt64() + rowSize);
                    }
                }
            }
            finally
            {
                Marshal.FreeHGlobal(buffPtr);
            }

            result.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return Convert.ToInt32(a["port"]).CompareTo(Convert.ToInt32(b["port"]));
            });
            return result.Take(40).ToList();
        }

        // --- Hardware Info (WMI, cached 30s) ---
        private static Dictionary<string, object> GetHardwareInfo()
        {
            long now = ToUnixMs(DateTime.UtcNow);
            lock (HardwareLock)
            {
                if (_hardwareCache != null && (now - _hardwareCacheAt) < 30000) return _hardwareCache;
            }

            Dictionary<string, object> battery = null;
            List<Dictionary<string, object>> gpus = new List<Dictionary<string, object>>();
            Dictionary<string, object> device = null;

            try
            {
                using (ManagementObjectSearcher s = new ManagementObjectSearcher("SELECT EstimatedChargeRemaining, BatteryStatus, EstimatedRunTime FROM Win32_Battery"))
                {
                    foreach (ManagementObject mo in s.Get())
                    {
                        int pct = mo["EstimatedChargeRemaining"] != null ? Convert.ToInt32(mo["EstimatedChargeRemaining"]) : 0;
                        int status = mo["BatteryStatus"] != null ? Convert.ToInt32(mo["BatteryStatus"]) : 0;
                        int runTime = mo["EstimatedRunTime"] != null ? Convert.ToInt32(mo["EstimatedRunTime"]) : 0;
                        bool charging = status == 2 || status == 6 || status == 7 || status == 8 || status == 9;
                        battery = new Dictionary<string, object>
                        {
                            { "percent", pct },
                            { "charging", charging },
                            { "statusCode", status },
                            { "estMinutes", (runTime > 0 && runTime < 10000) ? (object)runTime : null }
                        };
                        break;
                    }
                }
            }
            catch { }

            try
            {
                using (ManagementObjectSearcher s = new ManagementObjectSearcher("SELECT Name, AdapterRAM, DriverVersion FROM Win32_VideoController"))
                {
                    foreach (ManagementObject mo in s.Get())
                    {
                        string name = mo["Name"] != null ? mo["Name"].ToString().Trim() : "";
                        if (string.IsNullOrEmpty(name)) continue;
                        long vram = mo["AdapterRAM"] != null ? Convert.ToInt64(mo["AdapterRAM"]) : 0;
                        string drv = mo["DriverVersion"] != null ? mo["DriverVersion"].ToString().Trim() : "";
                        gpus.Add(new Dictionary<string, object>
                        {
                            { "name", name },
                            { "vramBytes", vram },
                            { "driver", drv }
                        });
                    }
                }
            }
            catch { }

            try
            {
                using (ManagementObjectSearcher s = new ManagementObjectSearcher("SELECT Manufacturer, Model FROM Win32_ComputerSystem"))
                {
                    foreach (ManagementObject mo in s.Get())
                    {
                        device = new Dictionary<string, object>
                        {
                            { "manufacturer", mo["Manufacturer"] != null ? mo["Manufacturer"].ToString().Trim() : "" },
                            { "model", mo["Model"] != null ? mo["Model"].ToString().Trim() : "" }
                        };
                        break;
                    }
                }
            }
            catch { }

            Dictionary<string, object> data = new Dictionary<string, object>
            {
                { "battery", battery },
                { "gpus", gpus },
                { "device", device }
            };

            lock (HardwareLock)
            {
                _hardwareCache = data;
                _hardwareCacheAt = now;
            }
            return data;
        }

        // --- Directory Explorer (Read-Only) ---
        private static Dictionary<string, object> ListDirectory(string targetPath)
        {
            string resolved = string.IsNullOrWhiteSpace(targetPath)
                ? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)
                : Path.GetFullPath(targetPath);

            DirectoryInfo dir = new DirectoryInfo(resolved);
            List<Dictionary<string, object>> items = new List<Dictionary<string, object>>();

            foreach (FileSystemInfo entry in dir.EnumerateFileSystemInfos())
            {
                try
                {
                    bool isDir = (entry.Attributes & FileAttributes.Directory) == FileAttributes.Directory;
                    long size = 0;
                    if (!isDir)
                    {
                        FileInfo fi = entry as FileInfo;
                        if (fi != null) size = fi.Length;
                    }
                    items.Add(new Dictionary<string, object>
                    {
                        { "name", entry.Name },
                        { "path", entry.FullName },
                        { "isDir", isDir },
                        { "ext", isDir ? "" : entry.Extension.ToLowerInvariant() },
                        { "size", size },
                        { "mtime", ToUnixMs(entry.LastWriteTimeUtc) }
                    });
                }
                catch { }
            }

            items.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                bool aDir = (bool)a["isDir"];
                bool bDir = (bool)b["isDir"];
                if (aDir != bDir) return aDir ? -1 : 1;
                return string.Compare((string)a["name"], (string)b["name"], StringComparison.OrdinalIgnoreCase);
            });

            string parent = dir.Parent != null ? dir.Parent.FullName : resolved;
            return new Dictionary<string, object>
            {
                { "current", resolved },
                { "parent", parent },
                { "items", items.Take(300).ToList() }
            };
        }

        private static Dictionary<string, object> OpenOnHost(string targetPath, string app)
        {
            if (string.IsNullOrWhiteSpace(targetPath)) throw new ArgumentException("Missing path");
            string resolved = Path.GetFullPath(targetPath);
            if (!File.Exists(resolved) && !Directory.Exists(resolved)) throw new FileNotFoundException("Path does not exist");

            if (app == "explorer")
            {
                Process.Start(new ProcessStartInfo("explorer.exe", string.Format("\"{0}\"", resolved)) { UseShellExecute = false });
                return new Dictionary<string, object> { { "opened", resolved }, { "app", "explorer" } };
            }
            if (app == "vscode")
            {
                Process.Start(new ProcessStartInfo("cmd.exe", string.Format("/c code \"{0}\"", resolved)) { UseShellExecute = false, CreateNoWindow = true });
                return new Dictionary<string, object> { { "opened", resolved }, { "app", "vscode" } };
            }
            throw new ArgumentException("Unsupported app target (use \"explorer\" or \"vscode\")");
        }

        // --- Installed Apps & Launcher ---
        private static List<Dictionary<string, object>> GetInstalledApps(bool forceRefresh)
        {
            long now = ToUnixMs(DateTime.UtcNow);
            lock (InstalledAppsLock)
            {
                if (!forceRefresh && _installedAppsCache != null && (now - _installedAppsCacheAt) < 300000)
                {
                    return _installedAppsCache;
                }
            }

            List<Dictionary<string, object>> list = new List<Dictionary<string, object>>();
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -NonInteractive -Command \"$apps = @(Get-StartApps | Where-Object { $_.Name -and $_.AppID } | Sort-Object Name | ForEach-Object { [PSCustomObject]@{ name = $_.Name; appId = $_.AppID } }); ConvertTo-Json -InputObject $apps -Compress\"";
                psi.UseShellExecute = false;
                psi.RedirectStandardOutput = true;
                psi.CreateNoWindow = true;
                psi.StandardOutputEncoding = Encoding.UTF8;

                using (Process p = Process.Start(psi))
                {
                    string json = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(8000);
                    if (!string.IsNullOrWhiteSpace(json))
                    {
                        JavaScriptSerializer ser = new JavaScriptSerializer();
                        ser.MaxJsonLength = 4 * 1024 * 1024;
                        object parsed = ser.DeserializeObject(json);
                        object[] arr = parsed as object[];
                        if (arr != null)
                        {
                            foreach (object item in arr)
                            {
                                Dictionary<string, object> dict = item as Dictionary<string, object>;
                                if (dict != null) list.Add(dict);
                            }
                        }
                        else if (parsed is Dictionary<string, object>)
                        {
                            list.Add((Dictionary<string, object>)parsed);
                        }
                    }
                }
            }
            catch { }

            lock (InstalledAppsLock)
            {
                _installedAppsCache = list;
                _installedAppsCacheAt = now;
            }
            return list;
        }

        private static Dictionary<string, object> LaunchInstalledApp(string appId)
        {
            if (string.IsNullOrWhiteSpace(appId)) throw new ArgumentException("Missing appId");
            List<Dictionary<string, object>> apps = GetInstalledApps(false);
            Dictionary<string, object> match = apps.FirstOrDefault(a => a.ContainsKey("appId") && string.Equals(a["appId"].ToString(), appId, StringComparison.Ordinal));
            if (match == null) throw new InvalidOperationException("App not found in installed apps list");

            Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + appId) { UseShellExecute = false });
            return new Dictionary<string, object>
            {
                { "ok", true },
                { "name", match["name"] },
                { "appId", appId }
            };
        }

        // --- Window Control (Native Win32 user32.dll) ---
        private static Dictionary<string, object> ControlAppWindow(object pidObj, string action, object hwndObj)
        {
            int pid;
            if (pidObj == null || !int.TryParse(pidObj.ToString(), out pid) || pid <= 4 || pid == Process.GetCurrentProcess().Id)
            {
                throw new ArgumentException("Invalid or protected PID");
            }

            if (action == "kill")
            {
                using (Process p = Process.GetProcessById(pid)) { p.Kill(); }
                return new Dictionary<string, object> { { "ok", true }, { "pid", pid }, { "action", action } };
            }

            IntPtr hwnd = IntPtr.Zero;
            long parsedHwnd;
            if (hwndObj != null && long.TryParse(hwndObj.ToString(), out parsedHwnd) && parsedHwnd != 0)
            {
                IntPtr cand = new IntPtr(parsedHwnd);
                if (IsWindow(cand)) hwnd = cand;
            }
            if (hwnd == IntPtr.Zero) hwnd = FindHwndForPid(pid);
            if (hwnd == IntPtr.Zero) throw new InvalidOperationException("No visible window found for PID " + pid);

            if (action == "minimize") ShowWindow(hwnd, 6);
            else if (action == "maximize") ShowWindow(hwnd, 3);
            else if (action == "restore") ShowWindow(hwnd, 9);
            else if (action == "focus")
            {
                if (IsIconic(hwnd)) ShowWindow(hwnd, 9);
                SetForegroundWindow(hwnd);
            }
            else if (action == "close") PostMessage(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero);
            else throw new ArgumentException("Unsupported action");

            return new Dictionary<string, object> { { "ok", true }, { "pid", pid }, { "hwnd", hwnd.ToInt64().ToString() }, { "action", action } };
        }

        // --- Live Desktop & Window JPEG Preview (Native GDI/PrintWindow + System.Drawing) ---
        private static byte[] CapturePreviewJpeg(string pidParam, string hwndParam)
        {
            bool isScreen = (string.IsNullOrEmpty(pidParam) || pidParam == "screen" || pidParam == "0") && string.IsNullOrEmpty(hwndParam);
            int pid = 0;
            long parsedHwnd = 0;
            if (!isScreen)
            {
                if (!string.IsNullOrEmpty(hwndParam)) long.TryParse(hwndParam, out parsedHwnd);
                if (parsedHwnd == 0 && (!int.TryParse(pidParam, out pid) || pid <= 0))
                {
                    throw new ArgumentException("Invalid PID or HWND");
                }
            }

            string cacheKey = isScreen ? "screen" : (parsedHwnd != 0 ? ("hwnd:" + parsedHwnd) : ("pid:" + pid));
            long now = ToUnixMs(DateTime.UtcNow);
            lock (PreviewLock)
            {
                if (_lastPreviewKey == cacheKey && _lastPreviewBuf != null && (now - _lastPreviewAt) < 450)
                {
                    return _lastPreviewBuf;
                }
            }

            Bitmap bmp = null;
            try
            {
                if (isScreen)
                {
                    Rectangle bounds = Screen.PrimaryScreen.Bounds;
                    bmp = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format24bppRgb);
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);
                    }
                }
                else
                {
                    IntPtr hwnd = (parsedHwnd != 0 && IsWindow(new IntPtr(parsedHwnd)))
                        ? new IntPtr(parsedHwnd)
                        : FindHwndForPid(pid);
                    if (hwnd == IntPtr.Zero) throw new InvalidOperationException("No visible window found for PID " + pid);
                    if (IsIconic(hwnd)) throw new InvalidOperationException("Window is minimized — click Focus or Restore to preview");

                    RECT rect;
                    if (!GetWindowRect(hwnd, out rect)) throw new InvalidOperationException("Could not read window bounds");
                    int w = Math.Max(1, rect.Right - rect.Left);
                    int h = Math.Max(1, rect.Bottom - rect.Top);

                    bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb);
                    bool captured = false;
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        IntPtr hdc = g.GetHdc();
                        try
                        {
                            captured = PrintWindow(hwnd, hdc, 2); // PW_RENDERFULLCONTENT
                            if (!captured) captured = PrintWindow(hwnd, hdc, 0);
                        }
                        finally
                        {
                            g.ReleaseHdc(hdc);
                        }
                        if (!captured)
                        {
                            g.CopyFromScreen(rect.Left, rect.Top, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
                        }
                    }
                }

                // Resize down to max width 1280
                const int maxW = 1280;
                if (bmp.Width > maxW)
                {
                    int newH = Math.Max(1, (int)Math.Round(bmp.Height * ((double)maxW / bmp.Width)));
                    Bitmap resized = new Bitmap(maxW, newH, PixelFormat.Format24bppRgb);
                    using (Graphics g = Graphics.FromImage(resized))
                    {
                        g.InterpolationMode = InterpolationMode.Bilinear;
                        g.DrawImage(bmp, 0, 0, maxW, newH);
                    }
                    bmp.Dispose();
                    bmp = resized;
                }

                byte[] jpeg = EncodeJpeg(bmp, 70L);
                lock (PreviewLock)
                {
                    _lastPreviewKey = cacheKey;
                    _lastPreviewBuf = jpeg;
                    _lastPreviewAt = ToUnixMs(DateTime.UtcNow);
                }
                return jpeg;
            }
            finally
            {
                if (bmp != null) bmp.Dispose();
            }
        }

        private static byte[] EncodeJpeg(Bitmap bmp, long quality)
        {
            ImageCodecInfo codec = ImageCodecInfo.GetImageEncoders().FirstOrDefault(c => c.FormatID == ImageFormat.Jpeg.Guid);
            using (MemoryStream ms = new MemoryStream())
            {
                if (codec != null)
                {
                    using (EncoderParameters ep = new EncoderParameters(1))
                    {
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
                        bmp.Save(ms, codec, ep);
                    }
                }
                else
                {
                    bmp.Save(ms, ImageFormat.Jpeg);
                }
                return ms.ToArray();
            }
        }

        private static Dictionary<string, object> GetUpdateStatus()
        {
            lock (UpdateLock)
            {
                return new Dictionary<string, object>
                {
                    { "version", BuildConfig.Version },
                    { "currentSha256", _currentSha256 },
                    { "updateUrl", UpdateBaseUrl },
                    { "autoUpdateEnabled", AutoUpdateEnabled },
                    { "intervalSec", UpdateIntervalSec },
                    { "lastCheckAt", _lastUpdateCheckAt },
                    { "lastStatus", _lastUpdateStatus },
                    { "lastError", _lastUpdateError },
                    { "remoteManifest", _remoteManifest }
                };
            }
        }

        // --- Win32 P/Invoke ---
        private static IntPtr FindHwndForPid(int targetPid)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                if (!IsWindowVisible(hwnd)) return true;
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if ((int)pid == targetPid && GetWindowTextLength(hwnd) > 0)
                {
                    found = hwnd;
                    return false;
                }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        private static ulong FileTimeToUInt64(FILETIME ft)
        {
            return ((ulong)ft.dwHighDateTime << 32) | ft.dwLowDateTime;
        }

        private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MEMORYSTATUSEX
        {
            public uint dwLength;
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MIB_TCPROW_OWNER_PID
        {
            public uint state;
            public uint localAddr;
            public int localPort;
            public uint remoteAddr;
            public int remotePort;
            public uint owningPid;
        }

        private const int TCP_TABLE_OWNER_PID_LISTENER = 3;
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_APPWINDOW = 0x00040000;
        private const uint GW_OWNER = 4;
        private const int DWMWA_CLOAKED = 14;

        [DllImport("kernel32.dll")]
        private static extern bool GetSystemTimes(out FILETIME idleTime, out FILETIME kernelTime, out FILETIME userTime);

        [DllImport("kernel32.dll")]
        private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

        [DllImport("kernel32.dll")]
        private static extern ulong GetTickCount64();

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern IntPtr GetWindow(IntPtr hwnd, uint uCmd);

        [DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr hwnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint lpdwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern int GetWindowTextLength(IntPtr hwnd);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern int GetWindowText(IntPtr hwnd, StringBuilder lpString, int nMaxCount);

        [DllImport("dwmapi.dll")]
        private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hwnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hwnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hwnd);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("iphlpapi.dll", SetLastError = true)]
        private static extern uint GetExtendedTcpTable(IntPtr pTcpTable, ref int dwOutBufLen, bool sort, int ipVersion, int tblClass, uint reserved);
    }
}
