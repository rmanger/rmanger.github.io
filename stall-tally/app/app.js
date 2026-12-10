(() => {
  'use strict';
  // Browser storage is shared across a whole domain, so keys include this app's
  // folder, then the group. Each group's sign-in, prices, order and unsent
  // sales stay separate.
  const BASE = `stall-tally:${new URL('./', location.href).pathname}:`;
  const GROUP_KEY = BASE + 'group';
  const group = StallGroup.parse(StallGroup.stored(GROUP_KEY));
  const PREFIX = `${BASE}${group || 'none'}:`;
  const STORE_KEY = PREFIX + 'menu';
  const CART_KEY = PREFIX + 'cart';
  const AUTH_KEY = PREFIX + 'auth';
  const SALES_KEY = PREFIX + 'unsent';
  const NEXT_KEY = PREFIX + 'next';
  const PAST_KEY = PREFIX + 'orders';
  const EDIT_KEY = PREFIX + 'editing';
  const LINK_KEY = PREFIX + 'link';
  const PAST_MAX = 1000;
  const BATCH = 20;
  const MAX_PER_ITEM = 20; // of each item in one sale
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
  let editing = load(EDIT_KEY);    // { id, lines } while a previous order is being edited
  let busy = false;
  let lastCheck = 0;

  // The organiser chooses money or tokens. Amounts are stored times 100 either way.
  const usesTokens = () => menu?.unit === 'tokens';
  const tokenWord = (n) => (n === 1 ? 'token' : 'tokens');
  const amountIn = (cents, unit) => unit === 'tokens'
    ? `${cents / 100} ${tokenWord(cents / 100)}`
    : '$' + (cents / 100).toFixed(2);
  const amount = (cents) => amountIn(cents, menu?.unit);

  const config = window.STALL_CONFIG;
  // The address check stops a copied app silently using another host's sign-in ID.
  const configured = !/PASTE_/.test(config.googleClientId) && config.appOrigin === location.origin;
  const apiUrl = group ? StallGroup.apiUrl(group) : '';

  // ---- Finished sales waiting to reach the sheet ----
  // Always read from storage, so a second open copy of the app isn't overwritten.
  // These are kept through sign-out and loss of access until the sheet has them.
  const unsent = () => load(SALES_KEY) || [];
  const newId = () => crypto.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

  // ---- How this phone is going ----
  // "sent": when sales last reached the sheet. "failed": the last try didn't get
  // through. "problem": the script answered but didn't take the sales.
  const linkState = () => load(LINK_KEY) || {};
  const setLink = (changes) => save(LINK_KEY, { ...linkState(), ...changes });

  // Whether the group's script matches this app. Seen on every reply that
  // carries it, so a new group is checked the first time the phone reaches it,
  // even before the volunteer has been given access.
  function renderScriptNote() {
    const el = $('script-note');
    const state = group ? StallGroup.scriptStatus(linkState().version) : 'current';
    el.hidden = state === 'current' || linkState().version === undefined;
    if (el.hidden) return;
    if (state === 'behind') {
      const link = element('a', '', 'Script updates');
      link.href = 'setup.html#script-updates';
      el.replaceChildren("This group's script is out of date, so some features may not work. Ask your organiser to update it (see ", link, ' on the setup page).');
    } else {
      el.textContent = 'A newer version of Stall Tally is available. Tap Refresh, then close and reopen the app.';
    }
  }

  const clock = (time) => new Date(time).toDateString() === new Date().toDateString()
    ? new Date(time).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
    : when(time);

  function renderSending() {
    const el = $('unsent');
    const n = group ? unsent().length : 0;
    const state = linkState();
    const anything = n || (group && (state.sent || pastOrders().length));
    // A phone can report a network that doesn't work, so only its "offline" is trusted.
    // Signed out, nothing is tried, so an earlier failed try says nothing about now.
    const signedOut = !auth?.session;
    const noConnection = navigator.onLine === false || (!signedOut && !!state.failed);
    el.hidden = !(anything || (group && noConnection));
    const reason = noConnection ? 'No connection'
      : !n ? ''
      : signedOut ? 'Sign in to send'
      : auth.pending ? 'Waiting for access'
      : state.problem ? 'Sheet not taking sales' : '';
    const count = n ? `${n} ${n === 1 ? 'sale' : 'sales'} waiting to send`
      : anything ? 'All sales sent' : '';
    const first = [reason, count].filter(Boolean).join(' \u00b7 ');
    el.textContent = anything && state.sent ? `${first}\nLast sent ${clock(state.sent)}` : first;
    el.classList.toggle('warn', !!(n || noConnection));
  }

  // ---- Ready to use with no reception? ----
  let filesSaved = null; // null until the service worker answers
  function renderReady() {
    const el = $('ready');
    el.hidden = !group || !configured;
    const missing = !('serviceWorker' in navigator) || filesSaved === false
      ? "this browser hasn't saved the app"
      : !auth?.session ? 'sign in'
      : !menu || !load(STORE_KEY) ? 'load prices'
      : filesSaved === null ? 'still saving the app' : '';
    el.textContent = missing ? `Not ready for offline use: ${missing}` : '\u2713 Ready for offline use';
    el.classList.toggle('not-ready', !!missing);
  }

  // ---- Protecting saved data ----
  // Asks the browser not to clear this app's data by itself. It may say no, and
  // the user can still clear it. Firefox asks the user first.
  let protection = null; // true, false, or null before there's an answer
  let protectionAsked = false;
  async function protectData() {
    if (protectionAsked || !group || !menu) return;
    protectionAsked = true;
    try {
      protection = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch {
      protection = false; // not supported
    }
    renderProtection();
  }
  function renderProtection() {
    $('protection').hidden = !group || protection === null;
    $('protection').textContent = protection
      ? "This browser has agreed not to clear the app's saved data by itself."
      : "This browser hasn't agreed to protect saved data. Send waiting sales as soon as you can.";
    renderMenuLine();
  }

  // ---- The menu behind the cog icon ----
  const cogMenu = $('cog-menu'), cogButton = $('cog-button');
  // The line only separates the group items above it from the links below.
  function renderMenuLine() {
    $('menu-line').hidden = ['protection', 'signout', 'copy-link', 'show-qr', 'change-group'].every((id) => $(id).hidden);
  }
  function setMenu(open) {
    cogMenu.hidden = !open;
    cogButton.setAttribute('aria-expanded', String(open));
    if (open) renderMenuLine();
  }
  cogButton.onclick = () => setMenu(cogMenu.hidden);
  // Any choice closes it, and so does tapping elsewhere or pressing Escape.
  cogMenu.addEventListener('click', (event) => { if (event.target.closest('button, a')) setMenu(false); });
  document.addEventListener('click', (event) => {
    if (!cogMenu.hidden && !cogMenu.contains(event.target) && !cogButton.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !cogMenu.hidden) { setMenu(false); cogButton.focus(); }
  });

  // ---- Previous orders on this phone ----
  // One entry per order, showing it as it is now. "ids" holds the order's own id
  // followed by the id of each edit. What's sent is never altered once queued.
  const pastOrders = () => load(PAST_KEY) || [];
  const savePast = (list) => save(PAST_KEY, list.slice(-PAST_MAX));
  const findPast = (id) => pastOrders().find((o) => o.id === id);
  const totalOf = (items) => items.reduce((sum, i) => sum + i.qty * i.cents, 0);
  const lineKey = (i) => JSON.stringify([i.name, i.cents]);

  // What has to be added to "before" to make it "after". Quantities can be negative.
  function difference(before, after) {
    const lines = new Map();
    for (const [list, sign] of [[after, 1], [before, -1]]) {
      for (const i of list) {
        const line = lines.get(lineKey(i)) || { name: i.name, cents: i.cents, qty: 0 };
        line.qty += sign * i.qty;
        lines.set(lineKey(i), line);
      }
    }
    return [...lines.values()].filter((i) => i.qty);
  }

  // Sales still waiting from before this feature are added, so they can be edited.
  function seedPast() {
    const list = pastOrders();
    const have = new Set(list.flatMap((o) => o.ids));
    const missing = unsent().filter((o) => !o.editOf && !have.has(o.id));
    if (!missing.length) return;
    savePast([...list, ...missing.map((o) => ({
      id: o.id, ids: [o.id], at: o.at, unit: menu?.unit || 'money', items: o.items
    }))]);
  }

  function orderStatus(order, waiting) {
    if (order.ids.some((id) => order.goneIds?.includes(id))) {
      return 'Change not saved: this order is no longer in the sheet';
    }
    const state = order.ids.some((id) => waiting.has(id)) ? 'waiting to send' : 'sent';
    if (order.ids.length === 1) return state[0].toUpperCase() + state.slice(1);
    return `${order.items.length ? 'Edited' : 'Cancelled'}, ${state}`;
  }

  const when = (time) => new Date(time).toLocaleString('en-AU',
    { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  function renderPast() {
    const list = $('past-list');
    list.replaceChildren();
    const waiting = new Set(unsent().map((o) => o.id));
    const orders = pastOrders().reverse(); // newest first
    $('past-empty').hidden = !!orders.length;
    for (const order of orders) {
      const card = element('li', 'past');
      const head = element('div', 'past-head');
      head.append(element('span', '', when(order.at)),
                  element('strong', '', amountIn(totalOf(order.items), order.unit)));
      const items = order.items.length
        ? order.items.map((i) => `${i.qty} \u00d7 ${i.name}`).join(', ')
        : 'No items';
      card.append(head, element('p', 'past-items', items),
                  element('p', 'past-status', orderStatus(order, waiting)));
      if (!order.goneIds?.length && order.items.length) {
        const button = element('button', 'primary', 'Edit');
        button.type = 'button';
        button.setAttribute('aria-label', `Edit the order from ${when(order.at)}`);
        button.onclick = () => startEdit(order.id);
        card.append(button);
      }
      list.append(card);
    }
  }

  function showPast(open) {
    $('past').hidden = !open;
    document.body.classList.toggle('past-open', open);
    if (open) renderPast();
  }

  // ---- Editing a previous order ----
  function setEditing(value) {
    editing = value;
    if (value) return save(EDIT_KEY, value);
    try { localStorage.removeItem(EDIT_KEY); } catch {}
    return true;
  }

  function startEdit(id) {
    const order = findPast(id);
    if (!order) return;
    const problem = !menu ? 'Sign in and load prices before editing an order.'
      : order.unit !== (menu.unit || 'money')
        ? "This order can't be edited because the group has changed between money and tokens." : '';
    if (problem) {
      showPast(false);
      return showStatus(problem, true);
    }
    // Items already on the order keep the prices they were totalled at.
    setEditing({ id, lines: order.items.map((i) => ({ ...i })) });
    showPast(false);
    $('status').hidden = true;
    render();
    window.scrollTo(0, 0);
  }

  // The price list, with the order's own prices for items already on it.
  function editRows() {
    const rows = (menu ? menu.items : []).map((item) =>
      editing.lines.find((l) => l.name === item.name) || { ...item, qty: 0 });
    // Items no longer sold, or listed twice because of a price change.
    return [...rows, ...editing.lines.filter((l) => !rows.includes(l))];
  }

  // Adding stops at the limit. An order already over it (taken before the limit
  // existed) isn't cut back by itself, but can only be reduced.
  const newQty = (qty, delta) => delta > 0
    ? Math.max(qty, Math.min(MAX_PER_ITEM, qty + delta))
    : Math.max(0, qty + delta);

  function changeEdit(line, delta) {
    let target = editing.lines.find((l) => lineKey(l) === lineKey(line));
    if (!target) {
      if (delta < 0) return;
      target = { name: line.name, cents: line.cents, qty: 0, added: true };
      editing.lines.push(target);
    }
    target.qty = newQty(target.qty, delta);
    // A newly added item taken off again goes back to the current price.
    if (!target.qty && target.added) editing.lines.splice(editing.lines.indexOf(target), 1);
    setEditing(editing);
    render();
  }

  const editedItems = () => editing.lines.filter((l) => l.qty)
    .map(({ name, cents, qty }) => ({ name, cents, qty }));

  function endEdit() {
    setEditing(null);
    const note = applyHeld();
    render();
    return note;
  }

  function saveEdit() {
    const order = findPast(editing.id);
    if (!order) return endEdit();
    const items = editedItems();
    const changes = difference(order.items, items);
    if (!changes.length) return;
    if (!items.length && !window.confirm('Cancel this whole order? Its items will no longer count as sold.')) return;
    // The edit is a new entry that refers to the version it changes.
    const record = { id: newId(), at: Date.now(), editOf: order.ids[order.ids.length - 1], items: changes };
    if (!save(SALES_KEY, [...unsent(), record])) {
      return showStatus('This phone could not save the change. Note it on paper.', true);
    }
    savePast(pastOrders().map((o) => o.id === order.id
      ? { ...o, ids: [...o.ids, record.id], items } : o));
    const before = totalOf(order.items), after = totalOf(items);
    const gap = after === before ? 'The total is the same.'
      : `That is ${amountIn(Math.abs(after - before), order.unit)} ${after > before ? 'more' : 'less'} than before.`;
    const note = endEdit();
    showStatus(`${items.length ? 'Order updated' : 'Order cancelled'}. New total ${amountIn(after, order.unit)}. ${gap}${note ? ` ${note}` : ''}`,
      false, 20000);
    sync();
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
    const sale = { id: newId(), at: Date.now(), items: lines };
    if (!save(SALES_KEY, [...unsent(), sale])) {
      showStatus('This phone could not save the sale. The order has been kept. Note it on paper.', true);
      return;
    }
    savePast([...pastOrders(), { id: sale.id, ids: [sale.id], at: sale.at,
      unit: menu.unit || 'money', items: lines }]);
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
        throw Object.assign(new Error('Could not connect. Check your reception'), { noReply: true });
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
    return { title: String(data.title || 'Stall'),
      unit: data.unit === 'tokens' ? 'tokens' : 'money',
      items: data.items.map(({ name, cents }) => ({ name, cents })) };
  }

  // ---- Google sign-in (loaded only when needed, so offline start still works) ----
  let googleReady;
  function loadGoogle() {
    googleReady ||= StallGroup.nonce(group).then((nonce) => new Promise((resolve, reject) => {
      const ready = () => {
        google.accounts.id.initialize({
          client_id: config.googleClientId,
          nonce, // ties this sign-in to this group's script only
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
  function showStatus(message, isError, keepFor = 5000) {
    clearTimeout(statusTimer);
    const el = $('status');
    el.textContent = message;
    el.className = isError ? 'error' : '';
    el.hidden = false;
    if (!isError) statusTimer = setTimeout(() => { el.hidden = true; }, keepFor);
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function change(name, delta) {
    cart[name] = newQty(cart[name] || 0, delta);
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
    const shown = editing ? editRows()
      : (menu ? menu.items : []).map((i) => ({ ...i, qty: Object.hasOwn(cart, i.name) ? cart[i.name] : 0 }));
    for (const item of shown) {
      const qty = item.qty;
      const step = (delta) => editing ? changeEdit(item, delta) : change(item.name, delta);
      total += qty * item.cents;
      count += qty;

      const row = element('div', qty ? 'row selected' : 'row');
      // Shown on the row itself, so nothing moves while the volunteer is tapping.
      if (qty >= MAX_PER_ITEM) row.classList.add('maxed');
      const add = element('button', 'add');
      add.type = 'button';
      add.append(element('span', 'name', item.name),
                 element('span', 'price', amount(item.cents)),
                 element('span', 'qty', qty));
      add.onclick = () => step(1);
      const minus = element('button', 'minus', '−');
      minus.type = 'button';
      minus.disabled = !qty;
      minus.setAttribute('aria-label', `Remove one ${item.name}`);
      minus.onclick = () => step(-1);
      row.append(add, minus);
      list.append(row);
    }
    if (usesTokens()) { // smaller word, so large totals still fit
      $('total').replaceChildren(String(total / 100), element('small', '', ` ${tokenWord(total / 100)}`));
    } else {
      $('total').textContent = amount(total);
    }
    renderSending();
    renderReady();
    renderScriptNote();
    renderProtection();
    renderMenuLine();
    const counted = count === 1 ? '1 item' : `${count} items`;
    const order = editing && findPast(editing.id);
    if (order) {
      const gap = total - totalOf(order.items);
      $('count').textContent = `Was ${amount(totalOf(order.items))}` +
        (gap ? `, ${amount(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'}` : '');
      $('finish').textContent = count ? 'Save changes' : 'Cancel order';
      $('finish').disabled = !difference(order.items, editedItems()).length;
      $('clear').textContent = 'Discard';
      $('clear').disabled = false;
      $('editing').textContent = `Editing the order from ${when(order.at)}. Items already on it keep their prices.` +
        (Object.keys(cart).length ? ' Your current order is kept for afterwards.' : '');
    } else {
      $('count').textContent = counted;
      $('finish').textContent = 'Finish';
      $('finish').disabled = !count;
      $('clear').textContent = 'Clear';
      $('clear').disabled = !count;
    }
    $('editing').hidden = !order;
    $('show-past').hidden = !group || !!order || !pastOrders().length;
    if (!$('past').hidden) renderPast();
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
      ? `${auth.email} can't see the price sheet yet. Once your organiser shares it with you, prices load automatically while this app is open.`
      : 'Only sign in if your group link came from your stall organiser. Use the Google account they should share the price sheet with.';
    $('google-button').hidden = !signedOut;
    $('copy-link').hidden = !group;
    $('show-qr').hidden = !group;
    $('change-group').hidden = !group;
    if (!group || choosing) $('auth').hidden = true;
    $('signout').hidden = !auth?.email;
    $('email').textContent = auth?.email ? `Signed in as ${auth.email}` : '';
    if (group && signedOut && !$('auth').hidden && configured) showSignIn();
  }

  function forgetPrices() {
    dropHeld();
    setEditing(null);
    menu = null;
    cart = {};
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(CART_KEY); } catch {}
    $('title').textContent = 'Stall Tally';
    $('updated').textContent = 'Prices not loaded yet';
  }

  function setAuth(value) { auth = value; save(AUTH_KEY, auth); }

  const orderOpen = () => !!editing || Object.keys(cart).length > 0;

  // ---- Choosing a group ----
  let choosing = false; // the connect panel is open over an existing group
  let offered = '';     // a different group from an opened link, awaiting a yes

  function showConnect() {
    const switching = !!group;
    $('connect').hidden = !(!group || choosing);
    $('connect-title').textContent = offered && switching ? 'Switch group?'
      : switching ? 'Change group' : 'Connect to your group';
    const waiting = unsent().length;
    $('connect-text').textContent = offered && switching
      ? 'This link is for a different group. Only switch if it came from your stall organiser.'
      : 'Open the link or scan the QR code from your stall organiser, or paste the link here.';
    if (switching && waiting) {
      $('connect-text').textContent += ` You have ${waiting} unsent ${waiting === 1 ? 'sale' : 'sales'}. They stay on this phone and only send after you switch back to this group.`;
    }
    $('connect-form').hidden = !!offered;
    $('connect-confirm').hidden = !offered;
    $('connect-cancel').hidden = !switching;
    $('connect-help').hidden = switching;
  }

  function useGroup(id) {
    if (!save(GROUP_KEY, id)) {
      showStatus('This phone is blocking storage, so it cannot connect. Try Chrome or Safari, not private browsing.', true);
      return;
    }
    window.google?.accounts?.id.disableAutoSelect();
    location.reload(); // start cleanly with the new group's own data
  }

  // A group link looks like .../app/#group=ID. The part after # is not sent
  // to the web host.
  function readLink() {
    if (!location.hash.startsWith('#group=')) return;
    const id = StallGroup.parse(location.href);
    history.replaceState(null, '', location.pathname + location.search);
    if (!id) return showStatus('That group link is not valid. Ask your organiser for a new one.', true);
    if (id === group) return;
    if (!group) return useGroup(id);
    offered = id;
    choosing = true;
    render();
  }

  $('connect-form').onsubmit = (event) => {
    event.preventDefault();
    const id = StallGroup.parse($('connect-input').value);
    if (!id) return showStatus("That doesn't look like a group link. Paste the whole link.", true);
    if (id === group) { choosing = false; return render(); }
    useGroup(id);
  };
  $('connect-yes').onclick = () => useGroup(offered);
  $('connect-cancel').onclick = () => { choosing = false; offered = ''; render(); };
  $('change-group').onclick = () => {
    choosing = true;
    offered = '';
    render();
    $('connect').scrollIntoView();
  };
  $('copy-link').onclick = async () => {
    const link = StallGroup.link(group);
    if (await StallGroup.copy(link)) return showStatus('Group link copied.');
    // Copying was refused. Show the link ready to select, so it can be copied by hand.
    showStatus('This browser blocked copying. Touch and hold the link below, then choose Copy.', true);
    const field = element('input', 'copy-field');
    field.readOnly = true;
    field.value = link;
    field.setAttribute('aria-label', 'Group link');
    $('status').append(field);
    field.focus();
    field.select();
  };
  // A QR code of the group link, for someone beside you to scan.
  function showShare(open) {
    $('share').hidden = !open;
    document.body.classList.toggle('past-open', open);
    if (!open) return;
    const link = StallGroup.link(group);
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    $('share-qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true });
    $('share-address').textContent = link;
    $('share-close').focus();
  }
  $('show-qr').onclick = () => showShare(true);
  $('share-close').onclick = () => showShare(false);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('share').hidden) showShare(false);
  });
  window.addEventListener('hashchange', readLink);

  // manual: Refresh or sign-in tapped. Otherwise it's a quiet background check.
  async function sync({ manual = false, idToken } = {}) {
    if (!configured) return showStatus('This app is not ready yet. Its owner needs to finish setting it up.', true);
    if (!group) {
      if (manual) showStatus('Connect to your group first.');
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
    // Finished sales are sent even if the next order is already open. Edits wait
    // until the orders before them fit in the same request.
    const queue = unsent();
    const newOrders = queue.filter((o) => !o.editOf);
    const orders = newOrders.slice(0, BATCH);
    const edits = newOrders.length > BATCH ? [] : queue.filter((o) => o.editOf).slice(0, BATCH);
    let notice = '';
    // Never change prices by itself while a customer's order is open.
    if (!manual && orderOpen() && !orders.length && !edits.length) return;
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
      let data;
      try {
        data = await callServer(idToken
          ? { idToken, request: true, orders, edits }
          : { session: sentSession, request: manual, orders, edits });
      } catch (error) {
        // Either nothing came back, or the script sent something unreadable.
        setLink({ failed: !!error.noReply, problem: !error.noReply });
        throw error;
      }
      setLink({
        failed: false,
        problem: !!data.salesError || (data.status !== 'signin' && data.status !== 'pending' &&
          !!(orders.length || edits.length) && !data.accepted?.length && !data.gone?.length),
        ...(data.accepted?.length ? { sent: Date.now() } : {})
      });
      // Is the group's script the one this app expects? Scripts from before
      // versions existed send none.
      if (['ok', 'error', 'pending'].includes(data.status)) {
        setLink({ version: Number.isInteger(data.version) ? data.version : 0 });
        // A script newer than this app means the app is behind: look for an update.
        if (StallGroup.scriptStatus(data.version) === 'ahead') {
          navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
        }
      }
      // Clear confirmed sales first, whatever happens to the rest of the reply.
      const gone = data.gone || [];
      if (data.accepted?.length || gone.length) {
        const done = new Set([...(data.accepted || []), ...gone]);
        save(SALES_KEY, unsent().filter((o) => !done.has(o.id)));
        if (gone.length) {
          savePast(pastOrders().map((o) => o.ids.some((id) => gone.includes(id))
            ? { ...o, goneIds: o.ids.filter((id) => gone.includes(id)) } : o));
          notice = "A change to an order wasn't saved because that order is no longer in the sheet. Tell your organiser.";
        }
        renderSending();
        if (!$('past').hidden) renderPast();
        // Send the next batch, or anything finished while this was in progress.
        // An older script can't take edits, so don't keep retrying those at once.
        sendMore = unsent().some((o) => !o.editOf || data.canEdit);
      }
      if (edits.length && (data.status === 'ok' || data.status === 'error') && !data.canEdit) {
        notice = "Your order change isn't in the sheet yet. Ask your organiser to update the group's script.";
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
          sent: 'Access request sent to your organiser.',
          already: 'You have already asked. Your organiser has not shared the sheet with you yet.',
          failed: 'The request email could not be sent. Please contact your organiser directly.'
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
        protectData();
        // An order recorded in money can't be edited in tokens, or the reverse.
        const editStopped = editing && findPast(editing.id)?.unit !== menu.unit;
        if (editStopped) setEditing(null);
        render();
        if (editStopped) notice = 'Editing stopped because the group changed between money and tokens. Nothing was changed.';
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
        showStatus('Sales are not reaching the sheet. Ask your organiser to update the group\'s script.', true);
      }
    } catch (error) {
      // Quiet checks stay quiet; the "Prices updated" time shows how old they are.
      if (manual) showStatus(`${error.message}. ${menu ? 'Still using the saved prices.' : 'Tap Refresh to try again.'}`, true);
    } finally {
      busy = false;
      $('refresh').disabled = false;
      renderSending(); // quiet checks may not redraw the whole screen
      renderReady();
      renderScriptNote();
      if (notice) showStatus(notice, true); // last, so nothing replaces it
      if (sendMore) setTimeout(() => sync(), 0);
    }
  }

  $('refresh').onclick = () => sync({ manual: true });
  $('finish').onclick = () => (editing ? saveEdit() : finishOrder());
  $('show-past').onclick = () => showPast(true);
  $('past-close').onclick = () => showPast(false);
  $('clear').onclick = () => {
    if (editing) {
      const kept = endEdit();
      showStatus(kept ? `Changes discarded. ${kept}` : 'Changes discarded.');
      return sync();
    }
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
    if (group && document.visibilityState === 'visible' && auth?.session) sync();
  };
  document.addEventListener('visibilitychange', autoCheck);
  window.addEventListener('online', autoCheck);
  window.addEventListener('online', renderSending);
  window.addEventListener('offline', renderSending);
  setInterval(() => { if (Date.now() - lastCheck >= AUTO_CHECK_MS) autoCheck(); }, 5000);

  seedPast();
  if (editing && !findPast(editing.id)) setEditing(null);
  applyHeld();
  render();
  readLink();
  protectData();
  if (!configured) sync();
  else autoCheck();

  if ('serviceWorker' in navigator) {
    const filesAre = (saved) => { filesSaved = saved; renderReady(); };
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Updating fails offline; only a phone with no saved copy at all is a problem.
      navigator.serviceWorker.getRegistration().then((r) => { if (!r) filesAre(false); });
    });
    // Saves any missing files again, then says whether they're all there.
    const repair = () => navigator.serviceWorker.ready.then((r) => {
      const reply = new MessageChannel();
      reply.port1.onmessage = (event) => filesAre(!!event.data?.saved);
      r.active?.postMessage('ensure-cached', [reply.port2]);
    });
    repair();
    window.addEventListener('online', repair);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) repair(); });
    navigator.serviceWorker.addEventListener('controllerchange', repair);
    setInterval(() => { if (!document.hidden) repair(); }, AUTO_CHECK_MS);
  }
})();
