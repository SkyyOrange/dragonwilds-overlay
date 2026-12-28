// Stands in for the game in mouse.test.js: a full-screen window of another program that notes what reaches it.
// With --map it shows the game's map (game.html).
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => {
  const w = new BrowserWindow({ frame: false, fullscreen: true });
  if (process.argv.includes('--map')) { w.loadFile(path.join(__dirname, 'game.html')); return; }
  w.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;height:100vh;background:green"><script>
    window.clicks = 0; window.keys = 0;
    addEventListener('pointerdown', () => clicks++);
    addEventListener('keydown', () => keys++);
    window.showPointer = (value) => { document.body.style.cursor = value ? 'default' : 'none'; };
  </script>`)}`);
});
