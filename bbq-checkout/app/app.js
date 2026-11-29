(() => {
  'use strict';
  // Browser storage is shared across a whole domain, so keys include this app's
  // folder, then the school. Each school's sign-in, prices, order and unsent
  // sales stay separate.
  const BASE = `bbq-checkout:${new URL('./', location.href).pathname}:`;
  const SCHOOL_KEY = BASE + 'school';
  const school = BBQSchool.parse(BBQSchool.stored(SCHOOL_KEY));
  const PREFIX = `${BASE}${school || 'none'}:`;
  const STORE_KEY = PREFIX + 'menu';
  const CART_KEY = PREFIX + 'cart';
  const AUTH_KEY = PREFIX + 'auth';
  const SALES_KEY = PREFIX + 'unsent';
  const NEXT_KEY = PREFIX + 'next';
  const BATCH = 20;
  const AUTO_CHECK_MS = 60000;
  const $ = (id) => document.getElementById(id);

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }

  let menu = load(STORE_KEY);       // { title, items: [{name, cents}], updated }
  let cart = load(CART_KEY) || {};  // { itemName: quantity }
  let auth = load(AUTH_KEY);        // { session, email, pending }
  let held = load(NEXT_KEY);       // newer menu received while an order was open
  let busy = false;
  let lastCheck = 0;

  // The organiser chooses money or tokens. Amounts are stored times 100 either way.
  const usesTokens = () => menu?.unit === 'tokens';
  const tokenWord = (n) => (n === 1 ? 'token' : 'tokens');
  const amount = (cents) => usesTokens()
    ? `${cents / 100} ${tokenWord(cents / 100)}`
    : '$' + (cents / 100).toFixed(2);

  const config = window.BBQ_CONFIG;
  // The address check stops a copied app silently using another host's sign-in ID.
  const configured = !/PASTE_/.test(config.googleClientId) && config.appOrigin === location.origin;
  const apiUrl = school ? BBQSchool.apiUrl(school) : '';

  // ---- Finished sales waiting to reach the sheet ----
  // Always read from storage, so a second open copy of the app isn't overwritten.
  // These are kept through sign-out and loss of access until the sheet has them.
  const unsent = () => load(SALES_KEY) || [];
  const newId = () => crypto.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

  function renderUnsent() {
    const n = unsent().length;
    $('unsent').hidden = !n;
    $('unsent').textContent = `${n} ${n === 1 ? 'sale' : 'sales'} waiting to send`;
  }

  // ---- Prices received while an order is open ----
  // They wait here (saved, in case the app closes) so the total doesn't change.
  const signature = (m) => JSON.stringify(m && [m.title, m.unit || 'money', m.items]);

  function holdPrices(fresh) {
    held = { ...fresh, updated: Date.now() };
    save(NEXT_KEY, held);
  }
  function dropHeld() {
    held = null;
    try { localStorage.removeItem(NEXT_KEY); } catch {}
  }
  // Call whenever the order may have ended. Returns a message for the volunteer.
  function applyHeld() {
    if (!held || orderOpen()) return '';
    const changed = signature(held) !== signature(menu);
    menu = held;
    const stored = save(STORE_KEY, menu);
    dropHeld();
    if (!stored) return 'Prices updated, but this phone could not save them for offline use.';
    return changed ? 'Price list updated.' : '';
  }

  function finishOrder() {
    const lines = (menu ? menu.items : [])
      .filter((i) => Object.hasOwn(cart, i.name))
      .map((i) => ({ name: i.name, cents: i.cents, qty: cart[i.name] }));
    if (!lines.length) return;
    if (!save(SALES_KEY, [...unsent(), { id: newId(), at: Date.now(), items: lines }])) {
      showStatus('This phone could not save the sale. The order has been kept. Note it on paper.', true);
      return;
    }
    cart = {};
    save(CART_KEY, cart);
    const note = applyHeld(); // after the sale, which keeps the prices it was totalled at
    render();
    showStatus(note ? `Sale saved. ${note}` : 'Sale saved.');
    sync();
  }

  // ---- Talking to the price server ----
  async function callServer(payload) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20000);
    try {
      let response;
      try {
        // text/plain avoids a CORS preflight, which Apps Script can't answer.
        // The sign-in goes in the body, never in the URL.
        response = await fetch(apiUrl, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload), cache: 'no-store', signal: abort.signal
        });
      } catch {
        throw new Error('Could not connect. Check your reception');
      }
      try { return await response.json(); }
      catch { throw new Error('The price server sent an unexpected reply. Check the setup'); }
    } finally {
      clearTimeout(timer);
    }
  }

  function validate(data) {
    const ok = Array.isArray(data.items) && data.items.length && data.items.every((i) =>
      i && typeof i.name === 'string' && i.name && Number.isInteger(i.cents) && i.cents >= 0);
    if (!ok) throw new Error('The price server sent a bad price list');
    return { title: String(data.title || 'School BBQ'),
      unit: data.unit === 'tokens' ? 'tokens' : 'money',
      items: data.items.map(({ name, cents }) => ({ name, cents })) };
  }

  // ---- Google sign-in (loaded only when needed, so offline start still works) ----
  let googleReady;
  function loadGoogle() {
    googleReady ||= BBQSchool.nonce(school).then((nonce) => new Promise((resolve, reject) => {
      const ready = () => {
        google.accounts.id.initialize({
          client_id: config.googleClientId,
          nonce, // ties this sign-in to this school's script only
          callback: (r) => sync({ manual: true, idToken: r.credential })
        });
        resolve();
      };
      if (window.google?.accounts?.id) return ready();
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = ready;
      script.onerror = () => { script.remove(); googleReady = null; reject(new Error('offline')); };
      document.head.append(script);
    }));
    return googleReady;
  }

  let buttonDrawn = false;
  function showSignIn() {
    if (buttonDrawn) return;
    loadGoogle().then(() => {
      google.accounts.id.renderButton($('google-button'),
        { theme: 'outline', size: 'large', text: 'signin_with', width: 260 });
      buttonDrawn = true;
    }).catch(() => showStatus('Connect to the internet, then tap Refresh to sign in.', true));
  }

  // ---- Screen ----
  let statusTimer;
  function showStatus(message, isError) {
    clearTimeout(statusTimer);
    const el = $('status');
    el.textContent = message;
    el.className = isError ? 'error' : '';
    el.hidden = false;
    if (!isError) statusTimer = setTimeout(() => { el.hidden = true; }, 5000);
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function change(name, delta) {
    cart[name] = Math.min(999, Math.max(0, (cart[name] || 0) + delta));
    if (!cart[name]) delete cart[name];
    save(CART_KEY, cart);
    const note = applyHeld();
    render();
    if (note) showStatus(note);
  }

  function render() {
    const list = $('items');
    list.replaceChildren();
    list.classList.toggle('tokens', usesTokens());
    let total = 0, count = 0;
    for (const item of menu ? menu.items : []) {
      const qty = Object.hasOwn(cart, item.name) ? cart[item.name] : 0;
      total += qty * item.cents;
      count += qty;

      const row = element('div', qty ? 'row selected' : 'row');
      const add = element('button', 'add');
      add.type = 'button';
      add.append(element('span', 'name', item.name),
                 element('span', 'price', amount(item.cents)),
                 element('span', 'qty', qty));
      add.onclick = () => change(item.name, 1);
      const minus = element('button', 'minus', '−');
      minus.type = 'button';
      minus.disabled = !qty;
      minus.setAttribute('aria-label', `Remove one ${item.name}`);
      minus.onclick = () => change(item.name, -1);
      row.append(add, minus);
      list.append(row);
    }
    if (usesTokens()) { // smaller word, so large totals still fit
      $('total').replaceChildren(String(total / 100), element('small', '', ` ${tokenWord(total / 100)}`));
    } else {
      $('total').textContent = amount(total);
    }
    $('finish').disabled = !count;
    renderUnsent();
    $('count').textContent = count === 1 ? '1 item' : `${count} items`;
    $('clear').disabled = !count;
    renderAuth();
    showConnect();
    if (menu) {
      $('title').textContent = menu.title;
      $('updated').textContent = 'Prices updated ' + new Date(menu.updated).toLocaleString('en-AU',
        { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    }
  }

  function renderAuth() {
    const signedOut = !auth?.session;
    const pending = !signedOut && auth.pending;
    $('auth').hidden = !(pending || (signedOut && (!menu || auth?.expired)));
    $('auth-title').textContent = pending ? 'Waiting for access' : 'Sign in to get prices';
    $('auth-text').textContent = pending
      ? `${auth.email} can't see the price sheet yet. Once the admin shares it with you, prices load automatically while this app is open.`
      : 'Only sign in if your school link came from your BBQ organiser. Use the Google account they should share the price sheet with.';
    $('google-button').hidden = !signedOut;
    $('school-tools').hidden = !school;
    if (!school || choosing) $('auth').hidden = true;
    $('account').hidden = !auth?.email;
    $('email').textContent = auth?.email ? `Signed in as ${auth.email}` : '';
    if (school && signedOut && !$('auth').hidden && configured) showSignIn();
  }

  function forgetPrices() {
    dropHeld();
    menu = null;
    cart = {};
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(CART_KEY); } catch {}
    $('title').textContent = 'BBQ Checkout';
    $('updated').textContent = 'Prices not loaded yet';
  }

  function setAuth(value) { auth = value; save(AUTH_KEY, auth); }

  const orderOpen = () => Object.keys(cart).length > 0;

  // ---- Choosing a school ----
  let choosing = false; // the connect panel is open over an existing school
  let offered = '';     // a different school from an opened link, awaiting a yes

  function showConnect() {
    const switching = !!school;
    $('connect').hidden = !(!school || choosing);
    $('connect-title').textContent = offered && switching ? 'Switch school?'
      : switching ? 'Change school' : 'Connect to your school';
    const waiting = unsent().length;
    $('connect-text').textContent = offered && switching
      ? 'This link is for a different school. Only switch if it came from your BBQ organiser.'
      : 'Open the link or scan the QR code from your BBQ organiser, or paste the link here.';
    if (switching && waiting) {
      $('connect-text').textContent += ` You have ${waiting} unsent ${waiting === 1 ? 'sale' : 'sales'}. They stay on this phone and only send after you switch back to this school.`;
    }
    $('connect-form').hidden = !!offered;
    $('connect-confirm').hidden = !offered;
    $('connect-cancel').hidden = !switching;
    $('connect-help').hidden = switching;
    $('about').hidden = switching;
  }

  function useSchool(id) {
    if (!save(SCHOOL_KEY, id)) {
      showStatus('This phone is blocking storage, so it cannot connect. Try Chrome or Safari, not private browsing.', true);
      return;
    }
    window.google?.accounts?.id.disableAutoSelect();
    location.reload(); // start cleanly with the new school's own data
  }

  // A school link looks like .../app/#school=ID. The part after # is not sent
  // to the web host.
  function readLink() {
    if (!location.hash.startsWith('#school=')) return;
    const id = BBQSchool.parse(location.href);
    history.replaceState(null, '', location.pathname + location.search);
    if (!id) return showStatus('That school link is not valid. Ask your organiser for a new one.', true);
    if (id === school) return;
    if (!school) return useSchool(id);
    offered = id;
    choosing = true;
    render();
  }

  $('connect-form').onsubmit = (event) => {
    event.preventDefault();
    const id = BBQSchool.parse($('connect-input').value);
    if (!id) return showStatus("That doesn't look like a school link. Paste the whole link.", true);
    if (id === school) { choosing = false; return render(); }
    useSchool(id);
  };
  $('connect-yes').onclick = () => useSchool(offered);
  $('connect-cancel').onclick = () => { choosing = false; offered = ''; render(); };
  $('change-school').onclick = () => {
    choosing = true;
    offered = '';
    render();
    $('connect').scrollIntoView();
  };
  $('copy-link').onclick = async () => {
    const link = BBQSchool.link(school);
    try {
      await navigator.clipboard.writeText(link);
      showStatus('School link copied.');
    } catch {
      showStatus(`Copy this school link: ${link}`, true);
    }
  };
  window.addEventListener('hashchange', readLink);

  // manual: Refresh or sign-in tapped. Otherwise it's a quiet background check.
  async function sync({ manual = false, idToken } = {}) {
    if (!configured) return showStatus('This app is not ready yet. Its owner needs to finish setting it up.', true);
    if (!school) {
      if (manual) showStatus('Connect to your school first.');
      return;
    }
    if (!idToken && !auth?.session) {
      renderAuth();
      if (manual) {
        $('auth').hidden = false;
        showSignIn();
        showStatus('Sign in with Google to get the latest prices.');
      }
      return;
    }
    if (busy) return;
    // Finished sales are sent even if the next order is already open.
    const orders = unsent().slice(0, BATCH);
    // Never change prices by itself while a customer's order is open.
    if (!manual && orderOpen() && !orders.length) return;
    let sendMore = false;
    busy = true;
    lastCheck = Date.now();
    $('refresh').disabled = true;
    if (manual) {
      showStatus('Checking...');
      // Also check for a newer version of the app itself.
      navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
    }
    const sentSession = auth?.session;
    try {
      const data = await callServer(idToken
        ? { idToken, request: true, orders }
        : { session: sentSession, request: manual, orders });
      // Clear confirmed sales first, whatever happens to the rest of the reply.
      if (data.accepted?.length) {
        const done = new Set(data.accepted);
        save(SALES_KEY, unsent().filter((o) => !done.has(o.id)));
        renderUnsent();
        // Send the next batch, or anything finished while this was in progress.
        sendMore = unsent().length > 0;
      }
      // Ignore a reply that arrives after "Switch account".
      if (!idToken && auth?.session !== sentSession) return;
      if (!manual && orderOpen()) {
        if (data.status === 'ok') holdPrices(validate(data));
        return;
      }

      if (data.status === 'signin') {
        setAuth({ expired: true });
        buttonDrawn = false;
        $('google-button').replaceChildren();
        render();
        showStatus('Please sign in again to update prices.', true);
      } else if (data.status === 'pending') {
        forgetPrices();
        setAuth({ session: data.session, email: data.email, pending: true });
        render();
        const messages = {
          sent: 'Access request sent to the admin.',
          already: 'You have already asked. The admin has not shared the sheet with you yet.',
          failed: 'The request email could not be sent. Please contact the admin directly.'
        };
        if (messages[data.request]) showStatus(messages[data.request], data.request === 'failed');
        else if (!manual) $('status').hidden = true;
      } else if (data.status === 'ok') {
        const fresh = validate(data);
        const changed = signature(fresh) !== signature(menu);
        const wasPending = auth?.pending;
        dropHeld(); // this reply is newer
        menu = { ...fresh, updated: Date.now() };
        // Drop anything in the current order that is no longer sold.
        const names = new Set(menu.items.map((i) => i.name));
        for (const name of Object.keys(cart)) if (!names.has(name)) delete cart[name];
        const stored = save(STORE_KEY, menu);
        save(CART_KEY, cart);
        setAuth({ session: data.session, email: data.email });
        render();
        if (!stored) showStatus('Prices loaded, but this phone could not save them for offline use.', true);
        else if (wasPending) showStatus('Access granted. Prices loaded.');
        else if (changed) showStatus(orderOpen() ? 'Price list updated. Check this order.' : 'Price list updated.');
        else if (manual) showStatus('Prices are already up to date.');
        else if ($('status').className === 'error') $('status').hidden = true;
      } else {
        throw new Error(data.message || 'The price server had a problem');
      }
      if (data.salesError) showStatus(`${data.salesError}. They are kept on this phone and will be retried.`, true);
      else if (manual && data.status === 'ok' && unsent().length && !data.accepted?.length) {
        showStatus('Sales are not reaching the sheet. Ask the admin to update the Apps Script.', true);
      }
    } catch (error) {
      // Quiet checks stay quiet; the "Prices updated" time shows how old they are.
      if (manual) showStatus(`${error.message}. ${menu ? 'Still using the saved prices.' : 'Tap Refresh to try again.'}`, true);
    } finally {
      busy = false;
      $('refresh').disabled = false;
      if (sendMore) setTimeout(() => sync(), 0);
    }
  }

  $('refresh').onclick = () => sync({ manual: true });
  $('finish').onclick = finishOrder;
  $('clear').onclick = () => {
    cart = {};
    save(CART_KEY, cart);
    const note = applyHeld();
    render();
    if (note) showStatus(note);
    sync();
  };
  $('signout').onclick = () => {
    window.google?.accounts?.id.disableAutoSelect();
    forgetPrices();
    setAuth(null);
    $('status').hidden = true;
    render();
  };

  // Update by itself: on open, on return to the app, on reconnect, and every minute.
  const autoCheck = () => {
    if (school && document.visibilityState === 'visible' && auth?.session) sync();
  };
  document.addEventListener('visibilitychange', autoCheck);
  window.addEventListener('online', autoCheck);
  setInterval(() => { if (Date.now() - lastCheck >= AUTO_CHECK_MS) autoCheck(); }, 5000);

  applyHeld();
  render();
  readLink();
  if (!configured) sync();
  else autoCheck();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    const repair = () => navigator.serviceWorker.ready.then((r) => r.active?.postMessage('ensure-cached'));
    repair();
    window.addEventListener('online', repair);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) repair(); });
  }
})();
