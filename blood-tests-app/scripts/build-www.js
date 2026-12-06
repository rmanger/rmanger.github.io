// Assembles www/ (the web app that Capacitor packs into the Android and iOS apps).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const www = path.join(root, 'www');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const copy = (from, to) => { fs.mkdirSync(path.dirname(path.join(www, to)), { recursive: true }); fs.copyFileSync(path.join(root, from), path.join(www, to)); };

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
for (const f of ['index.html', 'app.js', 'style.css', 'advice.js', 'catalog.js']) copy(`src/${f}`, f);

// lib.js: the PDF parser + name matching, exposed as window.__lib
const wrap = (file) => `(function(){var module={exports:{}};var exports=module.exports;\n${read(file)}\nwindow.__lib=Object.assign(window.__lib||{},module.exports);})();`;
fs.writeFileSync(path.join(www, 'lib.js'), [wrap('src/lib/aliases.js'), wrap('src/lib/pdf-parse.js')].join('\n'));

// Third-party code is bundled so the app works fully offline.
copy('node_modules/d3/dist/d3.min.js', 'vendor/d3.min.js');
copy('node_modules/pdfjs-dist/legacy/build/pdf.min.mjs', 'vendor/pdf.min.js');
copy('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'vendor/pdf.worker.min.js');
for (const f of ['about.html', 'privacy.html', 'terms.html', 'LICENSE.txt', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png']) copy(`src/${f}`, f);
// Service worker with the list of every file to cache
const files = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); fs.statSync(p).isDirectory() ? walk(p) : files.push(path.relative(www, p)); } })(www);
const list = ['./'].concat(files.map((f) => './' + f.split(path.sep).join('/')));
fs.writeFileSync(path.join(www, 'sw.js'), read('src/sw.js').replace('__VERSION__', String(Date.now())).replace('__FILES__', JSON.stringify(list)));
console.log('Built www/');
