// The school setup page. Everything typed here stays in the browser, apart from
// the connection check, which contacts the school's own script.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const clientId = window.BBQ_CONFIG.googleClientId;
  const ready = !/PASTE_/.test(clientId) && window.BBQ_CONFIG.appOrigin === location.origin;
  $('not-ready').hidden = ready;
  $('copy-script').disabled = !ready;

  let template = '';
  const loadTemplate = () => fetch('../apps-script/Code.gs', { cache: 'no-store' })
    .then((r) => { if (!r.ok) throw new Error(); return r.text(); })
    .then((text) => { template = text; })
    .catch(() => {});
  loadTemplate();

  async function copy(text, message, done) {
    try {
      await navigator.clipboard.writeText(text);
      message.textContent = done;
      return true;
    } catch {
      message.textContent = 'Copying was blocked. Select the text and copy it yourself.';
      return false;
    }
  }

  // Only strictly checked values are placed into the script.
  function sheetId(text) {
    const match = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,})/.exec(text.trim());
    return match ? match[1] : '';
  }
  const emailOk = (text) => /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(text);

  function buildScript(values) {
    let script = template;
    for (const [placeholder, value] of Object.entries(values)) {
      const quoted = `'${placeholder}'`;
      if (!script.includes(quoted)) return '';
      script = script.replace(quoted, () => `'${value}'`);
    }
    return script;
  }

  $('copy-script').onclick = async () => {
    const message = $('script-message');
    const sheet = sheetId($('sheet').value);
    const admin = $('admin').value.trim();
    if (!sheet) { message.textContent = "Paste your sheet's whole address."; return; }
    if (!emailOk(admin)) { message.textContent = 'Enter a valid email address.'; return; }
    if (!template) await loadTemplate();
    const script = buildScript({
      PASTE_SHEET_ID: sheet,
      PASTE_YOUR_EMAIL: admin,
      PASTE_OAUTH_CLIENT_ID: clientId.replace(/[^A-Za-z0-9._-]/g, ''),
      PASTE_APP_ADDRESS: new URL('./', location.href).href,
      PASTE_UNIT: document.querySelector('input[name="unit"]:checked').value === 'tokens' ? 'tokens' : 'money'
    });
    if (!script) { message.textContent = "The script couldn't be loaded. Try again, or contact the website owner."; return; }
    $('script-text').value = script;
    $('script-text').hidden = false;
    if (!await copy(script, message, 'Copied. Now paste it into Apps Script (step 3).')) $('script-text').select();
  };

  // A script copied before the choice changed is out of date.
  for (const radio of document.querySelectorAll('input[name="unit"]')) {
    radio.onchange = () => {
      if ($('script-text').hidden) return;
      $('script-text').hidden = true;
      $('script-text').value = '';
      $('script-message').textContent = 'Your choice changed. Copy your script again.';
    };
  }

  let school = '';
  function showSchool() {
    // Require the full /exec address here, so a school link isn't pasted by mistake.
    const value = $('exec').value.trim();
    school = value.startsWith('https://script.google.com/') ? BBQSchool.parse(value) : '';
    $('exec-message').textContent = value && !school ? 'Paste the whole address ending in /exec.' : '';
    $('after-exec').hidden = !school;
    $('share').hidden = !school;
    $('share-waiting').hidden = !!school;
    $('check-message').textContent = '';
    if (!school) return;
    $('url-line').textContent = `WEB_APP_URL: '${BBQSchool.apiUrl(school)}',`;
    $('link').value = BBQSchool.link(school);
    $('poster-link').href = `poster.html#school=${school}`;
  }
  $('exec').oninput = showSchool;
  $('copy-line').onclick = () => copy($('url-line').textContent, $('check-message'), 'Line copied.');
  $('copy-link').onclick = () => copy($('link').value, $('exec-message'), 'School link copied.');

  $('check').onclick = async () => {
    const message = $('check-message');
    const checking = school;
    message.textContent = 'Checking...';
    let text;
    try {
      const response = await fetch(BBQSchool.apiUrl(checking), {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ping: true }), cache: 'no-store'
      });
      const data = await response.json();
      text = data.status === 'ping' && data.webAppId === checking
        ? 'Connected. Your script address matches. Next, invite and test.'
        : "Reached the script, but it isn't finished. Check the WEB_APP_URL line and publish a New version.";
    } catch {
      text = 'Could not connect. Check access is "Anyone", the address is correct, and you are online.';
    }
    if (checking === school) message.textContent = text;
  };
  showSchool();
})();
