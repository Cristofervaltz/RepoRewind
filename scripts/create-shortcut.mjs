import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const electronEntry = path.join(rootDir, 'dist-electron', 'main.js');
const icoPath = path.join(rootDir, 'assets', 'icon.ico');
const pngPath = path.join(rootDir, 'assets', 'icon.png');

if (!fs.existsSync(electronEntry)) {
  console.error('Missing dist-electron/main.js. Run "npm run build:electron" first.');
  process.exit(1);
}

const electronInstallScript = path.join(rootDir, 'node_modules', 'electron', 'install.js');
if (process.platform === 'win32') {
  const electronExe = path.join(rootDir, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(electronExe) && fs.existsSync(electronInstallScript)) {
    console.log('Extracting Electron runtime...');
    execFileSync(process.execPath, [electronInstallScript], { stdio: 'inherit', cwd: rootDir });
  }
  if (!fs.existsSync(electronExe)) {
    console.error('Electron binary not found in node_modules/electron/dist/electron.exe.');
    process.exit(1);
  }

  const psScript = `
$ws = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$userDesktop = Join-Path $env:USERPROFILE 'Desktop'

$targets = [System.Collections.Generic.List[string]]::new()
$targets.Add((Join-Path $desktop 'RepoRewind.lnk'))
$targets.Add((Join-Path $programs 'RepoRewind.lnk'))
if ((Test-Path $userDesktop) -and ($userDesktop -ne $desktop)) {
  $targets.Add((Join-Path $userDesktop 'RepoRewind.lnk'))
}

foreach ($lnkPath in $targets) {
  $shortcut = $ws.CreateShortcut($lnkPath)
  $shortcut.TargetPath = $env:RR_TARGET
  $shortcut.Arguments = $env:RR_ARGS
  $shortcut.WorkingDirectory = $env:RR_WORKDIR
  $shortcut.Description = 'RepoRewind - 3D Git History Visualizer'
  if ($env:RR_ICON -and (Test-Path $env:RR_ICON)) {
    $shortcut.IconLocation = $env:RR_ICON
  }
  $shortcut.Save()
  Write-Output "Created shortcut: $lnkPath"
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class RepoRewindShellNotify {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern void SHChangeNotify(int wEventId, uint uFlags, string dwItem1, string dwItem2);
}
"@
[RepoRewindShellNotify]::SHChangeNotify(0x00001000, 0x0005, $desktop, $null)
[RepoRewindShellNotify]::SHChangeNotify(0x08000000, 0x0000, $null, $null)
`;
  const tmpPs = path.join(os.tmpdir(), `reporewind-shortcut-${process.pid}.ps1`);
  fs.writeFileSync(tmpPs, psScript, 'utf8');
  try {
    execFileSync(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      {
        stdio: 'inherit',
        windowsHide: true,
        env: {
          ...process.env,
          RR_TARGET: electronExe,
          RR_ARGS: `"${electronEntry}"`,
          RR_WORKDIR: rootDir,
          RR_ICON: icoPath,
        },
      }
    );
  } finally {
    try {
      fs.unlinkSync(tmpPs);
    } catch {
      // Ignore cleanup error
    }
  }
} else if (process.platform === 'linux') {
  const electronBin = path.join(rootDir, 'node_modules', '.bin', 'electron');
  const appsDir = path.join(os.homedir(), '.local', 'share', 'applications');
  fs.mkdirSync(appsDir, { recursive: true });
  const desktopFile = path.join(appsDir, 'reporewind.desktop');
  const content = `[Desktop Entry]
Type=Application
Name=RepoRewind
Comment=3D Git History Visualizer
Exec="${electronBin}" "${electronEntry}" %F
Icon=${pngPath}
Terminal=false
Categories=Development;RevisionControl;
`;
  fs.writeFileSync(desktopFile, content, 'utf8');
  fs.chmodSync(desktopFile, 0o755);
  console.log(`Created desktop entry: ${desktopFile}`);
} else if (process.platform === 'darwin') {
  const electronBin = path.join(rootDir, 'node_modules', '.bin', 'electron');
  const commandFile = path.join(os.homedir(), 'Desktop', 'RepoRewind.command');
  fs.writeFileSync(
    commandFile,
    `#!/bin/bash\ncd "${rootDir}" && "${electronBin}" "${electronEntry}" &\n`,
    'utf8'
  );
  fs.chmodSync(commandFile, 0o755);
  console.log(`Created launcher: ${commandFile}`);
}
