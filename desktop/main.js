// Application Windows / Mac / Linux de NovaTV : affiche l'application web dans une fenêtre.
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1400, height: 850, minWidth: 900, minHeight: 600,
    backgroundColor: '#0d0f14', title: 'NovaTV',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      webSecurity: false,   // permet de joindre les serveurs IPTV sans blocage CORS
      contextIsolation: true,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'www', 'index.html'));
  // F11 : plein écran
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
