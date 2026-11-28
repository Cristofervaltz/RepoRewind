import { app, BrowserWindow, dialog, shell } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

interface BrowseResult {
  path: string;
  canceled?: boolean;
  unsupported?: boolean;
  error?: string;
}

interface ServerInstance {
  port: number;
  url: string;
  close: () => Promise<void>;
}

interface StartServerOptions {
  repoPath?: string;
  port?: number;
  host?: string;
  openBrowser?: boolean;
  pickDirectory?: () => Promise<BrowseResult>;
}

// Load compiled server module cleanly from dist/server.js
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { startServer } = require(path.resolve(__dirname, '../dist/server.js')) as {
  startServer: (options?: StartServerOptions) => Promise<ServerInstance>;
};

interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

let mainWindow: BrowserWindow | null = null;
let serverInstance: ServerInstance | null = null;
let isShuttingDown = false;

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowBounds(): WindowBounds {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<WindowBounds>;
    if (
      typeof parsed.width === 'number' &&
      parsed.width >= 600 &&
      typeof parsed.height === 'number' &&
      parsed.height >= 450
    ) {
      return {
        width: parsed.width,
        height: parsed.height,
        x: typeof parsed.x === 'number' ? parsed.x : undefined,
        y: typeof parsed.y === 'number' ? parsed.y : undefined,
        isMaximized: Boolean(parsed.isMaximized),
      };
    }
  } catch {
    // Use defaults on first launch
  }
  return { width: 1380, height: 860 };
}

function saveWindowBounds(win: BrowserWindow) {
  try {
    const isMaximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    const payload: WindowBounds = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(payload), 'utf8');
  } catch {
    // Ignore non-critical persistence errors
  }
}

function resolveInitialRepoArg(): string | undefined {
  const args = process.argv.slice(app.isPackaged ? 1 : 2);
  for (const arg of args) {
    if (!arg || arg.startsWith('-')) continue;
    const resolved = path.resolve(arg);
    if (fs.existsSync(path.join(resolved, '.git'))) {
      return resolved;
    }
  }
  return undefined;
}

function getAppIconPath(): string | undefined {
  const icoPath = path.resolve(__dirname, '../assets/icon.ico');
  const pngPath = path.resolve(__dirname, '../assets/icon.png');
  if (process.platform === 'win32' && fs.existsSync(icoPath)) return icoPath;
  if (fs.existsSync(pngPath)) return pngPath;
  return undefined;
}

async function createDesktopApp() {
  const initialRepo = resolveInitialRepoArg();

  serverInstance = await startServer({
    repoPath: initialRepo,
    host: '127.0.0.1',
    port: 0,
    openBrowser: false,
    pickDirectory: async () => {
      if (!mainWindow) return { path: '', canceled: true };
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Git Repository',
        properties: ['openDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { path: '', canceled: true };
      }
      return { path: result.filePaths[0] };
    },
  });

  const savedBounds = loadWindowBounds();
  const icon = getAppIconPath();

  mainWindow = new BrowserWindow({
    width: savedBounds.width,
    height: savedBounds.height,
    x: savedBounds.x,
    y: savedBounds.y,
    minWidth: 820,
    minHeight: 580,
    title: 'RepoRewind',
    backgroundColor: '#050505',
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });

  if (savedBounds.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.on('close', () => {
    if (mainWindow) saveWindowBounds(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Open external links safely in OS browser rather than navigating the app window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${serverInstance.port}`);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createDesktopApp().catch((err) => {
      console.error('Failed to launch RepoRewind desktop app:', err);
      app.quit();
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && !isShuttingDown) {
        createDesktopApp().catch(() => app.quit());
      }
    });
  });

  app.on('before-quit', async (event) => {
    if (serverInstance && !isShuttingDown) {
      event.preventDefault();
      isShuttingDown = true;
      try {
        await serverInstance.close();
      } catch {
        // Ignore server shutdown errors
      }
      serverInstance = null;
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
