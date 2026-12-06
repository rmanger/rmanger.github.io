// Makes the QR code for one group's link: poster.html#group=ID
(() => {
  const $ = (id) => document.getElementById(id);
  function draw() {
    const group = StallGroup.parse(location.href);
    $('missing').hidden = !!group;
    $('poster').hidden = !group;
    if (!group) return;
    const link = StallGroup.link(group);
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
