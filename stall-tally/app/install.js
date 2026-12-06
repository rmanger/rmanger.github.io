// Helps volunteers add the app to their home screen. Hidden once installed.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (installed) return;

  let dismissed = false;
  let promptEvent = null;
  const show = (text) => {
    if (dismissed) return;
    if (text) $('install-text').textContent = text;
    $('install').hidden = false;
  };

  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    show('To install: first connect to your group, then tap the cog icon at the top right and choose "Copy group link". In Safari tap Share > "Add to Home Screen". Open the new icon, paste the link, and sign in.');
  } else if (/Android/.test(ua)) {
    show('To install: open this page in Chrome, tap the ⋮ menu, then "Add to Home screen" or "Install app".');
  }

  // Chrome and some other browsers can offer a one-tap install.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    promptEvent = event;
    $('install-button').hidden = false;
    show("Install this app on your phone so it's ready at the stall.");
  });
  $('install-button').onclick = async () => {
    if (!promptEvent) return;
    const event = promptEvent;
    promptEvent = null;
    $('install-button').hidden = true;
    await event.prompt();
  };
  $('install-dismiss').onclick = () => { dismissed = true; $('install').hidden = true; };
  window.addEventListener('appinstalled', () => {
    $('install').hidden = true;
  });
})();
