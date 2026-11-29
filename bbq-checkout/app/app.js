(() => {
  'use strict';
  // Keys are prefixed because other apps on the same domain share localStorage.
  const STORE_KEY = 'bbq-checkout:v2:menu';
  const CART_KEY = 'bbq-checkout:v2:cart';
  const AUTH_KEY = 'bbq-checkout:v2:auth';
  const AUTO_CHECK_MS = 60000;
  const $ = (id) => document.getElementById(id);
  const money = (cents) => '$' + (cents / 100).toFixed(2);

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }

  let menu = load(STORE_KEY);       // { title, items: [{name, cents}], updated }
  let cart = load(CART_KEY) || {};  // { itemName: quantity }
  let auth = load(AUTH_KEY);        // { session, email, pending }
  let busy = false;
  let lastCheck = 0;

  const config = window.BBQ_CONFIG;
  const configured = !/PASTE_/.test(config.apiUrl + config.googleClientId);

  // ---- Talking to the price server ----
  async function callServer(payload) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20000);
    try {
      let response;
      try {
        // text/plain avoids a CORS preflight, which Apps Script can't answer.
        // The sign-in goes in the body, never in the URL.
        response = await fetch(config.apiUrl, {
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
      items: data.items.map(({ name, cents }) => ({ name, cents })) };
  }

  // ---- Google sign-in (loaded only when needed, so offline start still works) ----
  let googleReady;
  function loadGoogle() {
    googleReady ||= new Promise((resolve, reject) => {
      const ready = () => {
        google.accounts.id.initialize({
          client_id: config.googleClientId,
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
    });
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
    cart[name] = Math.max(0, (cart[name] || 0) + delta);
    if (!cart[name]) delete cart[name];
    save(CART_KEY, cart);
    render();
  }

  function render() {
    const list = $('items');
    list.replaceChildren();
    let total = 0, count = 0;
    for (const item of menu ? menu.items : []) {
      const qty = Object.hasOwn(cart, item.name) ? cart[item.name] : 0;
      total += qty * item.cents;
      count += qty;

      const row = element('div', qty ? 'row selected' : 'row');
      const add = element('button', 'add');
      add.type = 'button';
      add.append(element('span', 'name', item.name),
                 element('span', 'price', money(item.cents)),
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
    $('total').textContent = money(total);
    $('count').textContent = count === 1 ? '1 item' : `${count} items`;
    $('clear').disabled = !count;
    renderAuth();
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
      : 'Use the Google account the admin should share the price sheet with.';
    $('google-button').hidden = !signedOut;
    $('account').hidden = !auth?.email;
    $('email').textContent = auth?.email ? `Signed in as ${auth.email}` : '';
    if (signedOut && !$('auth').hidden && configured) showSignIn();
  }

  function forgetPrices() {
    menu = null;
    cart = {};
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(CART_KEY); } catch {}
    $('title').textContent = 'BBQ Checkout';
    $('updated').textContent = 'Prices not loaded yet';
  }

  function setAuth(value) { auth = value; save(AUTH_KEY, auth); }

  const orderOpen = () => Object.keys(cart).length > 0;

  // manual: Refresh or sign-in tapped. Otherwise it's a quiet background check.
  async function sync({ manual = false, idToken } = {}) {
    if (!configured) return showStatus('Not set up yet. Add your details to config.js (see README).', true);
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
    // Never change prices by itself while a customer's order is open.
    if (!manual && orderOpen()) return;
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
        ? { idToken, request: true }
        : { session: sentSession, request: manual });
      // Ignore a reply that arrives after "Switch account".
      if (!idToken && auth?.session !== sentSession) return;
      if (!manual && orderOpen()) return;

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
        const signature = (m) => JSON.stringify(m && [m.title, m.items]);
        const changed = signature(fresh) !== signature(menu);
        const wasPending = auth?.pending;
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
        else $('status').hidden = true;
      } else {
        throw new Error(data.message || 'The price server had a problem');
      }
    } catch (error) {
      // Quiet checks stay quiet; the "Prices updated" time shows how old they are.
      if (manual) showStatus(`${error.message}. ${menu ? 'Still using the saved prices.' : 'Tap Refresh to try again.'}`, true);
    } finally {
      busy = false;
      $('refresh').disabled = false;
    }
  }

  $('refresh').onclick = () => sync({ manual: true });
  $('clear').onclick = () => { cart = {}; save(CART_KEY, cart); render(); sync(); };
  $('signout').onclick = () => {
    window.google?.accounts?.id.disableAutoSelect();
    forgetPrices();
    setAuth(null);
    $('status').hidden = true;
    render();
  };

  // Update by itself: on open, on return to the app, on reconnect, and every minute.
  const autoCheck = () => { if (document.visibilityState === 'visible' && auth?.session) sync(); };
  document.addEventListener('visibilitychange', autoCheck);
  window.addEventListener('online', autoCheck);
  setInterval(() => { if (Date.now() - lastCheck >= AUTO_CHECK_MS) autoCheck(); }, 5000);

  render();
  if (!configured) sync();
  else autoCheck();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
