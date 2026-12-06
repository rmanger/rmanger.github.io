// Copies the built www/ into ../blood-tests-pwa (the folder GitHub Pages serves). Overwrites files; never deletes.
const fs = require('fs'), path = require('path');
const from = path.join(__dirname, '..', 'www'), to = path.join(__dirname, '..', '..', 'blood-tests-pwa');
(function copy(a, b) {
  fs.mkdirSync(b, { recursive: true });
  for (const n of fs.readdirSync(a)) {
    const s = path.join(a, n), d = path.join(b, n);
    fs.statSync(s).isDirectory() ? copy(s, d) : fs.writeFileSync(d, fs.readFileSync(s));
  }
})(from, to);
console.log('Published to', to);
