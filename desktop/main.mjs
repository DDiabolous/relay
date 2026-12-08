import { app, BrowserWindow, dialog, session } from 'electron';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

let mainWindow;
let origin;

async function openWindow() {
  const usesMacTitleBar = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 760,
    minHeight: 540,
    ...(usesMacTitleBar && {
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 14, y: 14 },
    }),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  mainWindow.on('closed', () => { mainWindow = undefined; });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  const page = new URL(origin);
  if (usesMacTitleBar) page.searchParams.set('macTitleBar', '1');
  await mainWindow.loadURL(page.href);
}

function showStartupError(error) {
  dialog.showErrorBox('Relay 启动失败', error.message);
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    if (mainWindow) mainWindow.focus();
    else if (origin) openWindow().catch(showStartupError);
  });

  app.whenReady().then(async () => {
    const { startDesktopServer } = await import('../out/backend.mjs');
    const token = randomBytes(32).toString('hex');
    const url = await startDesktopServer(path.join(app.getAppPath(), 'dist'), token);
    await session.defaultSession.cookies.set({
      url,
      name: 'deployer_session',
      value: token,
      httpOnly: true,
      sameSite: 'strict',
    });
    origin = url;
    await openWindow();
    app.on('activate', () => {
      if (!mainWindow) openWindow().catch(showStartupError);
    });
  }).catch(showStartupError);
}
