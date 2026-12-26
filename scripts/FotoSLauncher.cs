using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("FotoS")]
[assembly: System.Reflection.AssemblyProduct("FotoS")]
[assembly: System.Reflection.AssemblyDescription("FotoS — редактор изображений")]
[assembly: System.Reflection.AssemblyCompany("FotoS")]

class FotoSLauncher
{
    static int Main(string[] args)
    {
        string appDir = AppDomain.CurrentDomain.BaseDirectory;
        string electron = Path.Combine(appDir, "node_modules", "electron", "dist", "electron.exe");
        string packaged = Path.Combine(appDir, "dist", "win-unpacked", "FotoS.exe");

        string file = "";
        foreach (var a in args)
        {
            if (!a.StartsWith("-") && Path.GetExtension(a).Length > 0) { file = a; break; }
        }

        string exePath, arguments;
        if (File.Exists(packaged))
        {
            exePath = packaged;
            arguments = string.IsNullOrEmpty(file) ? "" : "\"" + file + "\"";
        }
        else if (File.Exists(electron))
        {
            exePath = electron;
            var sb = new StringBuilder();
            sb.Append("\"").Append(appDir.TrimEnd('\\')).Append("\"");
            if (!string.IsNullOrEmpty(file)) sb.Append(" \"").Append(file).Append("\"");
            arguments = sb.ToString();
        }
        else
        {
            MessageBox.Show("Не найдены файлы приложения FotoS рядом с FotoS.exe.", "FotoS");
            return 1;
        }

        try
        {
            Process.Start(new ProcessStartInfo(exePath, arguments) { UseShellExecute = true, WorkingDirectory = appDir });
        }
        catch (Exception ex)
        {
            MessageBox.Show("Не удалось открыть FotoS: " + ex.Message, "FotoS");
            return 1;
        }
        return 0;
    }
}
