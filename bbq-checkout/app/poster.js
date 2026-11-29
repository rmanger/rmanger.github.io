// Makes the QR code for one school's link: poster.html#school=ID
(() => {
  const $ = (id) => document.getElementById(id);
  function draw() {
    const school = BBQSchool.parse(location.href);
    $('missing').hidden = !!school;
    $('poster').hidden = !school;
    if (!school) return;
    const link = BBQSchool.link(school);
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 32, scalable: true });
    $('address').textContent = link;
  }
  $('print').onclick = () => window.print();
  window.addEventListener('hashchange', draw);
  draw();
})();
