// Copia i file dell'app web in www/, la cartella che Capacitor impacchetta nell'app Android.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
const files = ['index.html', 'app.js', 'trends.js', 'insights.js', 'planned.js', 'portfolio.js', 'native.js', 'inbox.js', 'explore.js', 'demo.js', 'phone.js', 'workout.js', 'week.js', 'brain.js', 'meditazione-dati.js', 'meditazione.js', 'receipts.js', 'boot.js', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png'];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
files.forEach(f => fs.copyFileSync(path.join(root, f), path.join(out, f)));
fs.cpSync(path.join(root, 'med'), path.join(out, 'med'), { recursive: true });
console.log(`www/: ${files.length} file copiati`);
