// BBQ Checkout backend. Paste into a STANDALONE project at script.google.com
// (not Extensions > Apps Script inside the sheet, or sheet editors could change
// this code, which runs as you).
// Deploy as a Web app: Execute as "Me", Who has access "Anyone".
// "Anyone" lets phones reach the script; it still checks who is signed in
// and only returns prices to people the sheet is shared with.

const SETTINGS = {
  SHEET_ID: 'PASTE_SHEET_ID',         // from the sheet URL: /d/THIS_PART/edit
  CLIENT_ID: 'PASTE_OAUTH_CLIENT_ID', // ends in .apps.googleusercontent.com
  ADMIN_EMAIL: 'PASTE_YOUR_EMAIL',    // receives access requests
  TAB: 'Prices',
  SESSION_DAYS: 30,
  REQUEST_REPEAT_HOURS: 24,           // at most one email per person in this time
  MAX_REQUEST_EMAILS_PER_DAY: 30      // stops strangers flooding your inbox
};

// Run once from the editor to grant the script its permissions.
function setup() {
  const sheet = SpreadsheetApp.openById(SETTINGS.SHEET_ID);
  readPrices_(sheet);
  secret_();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://www.googleapis.com/discovery/v1/apis', { muteHttpExceptions: true });
  console.log('Setup OK');
}

function doPost(e) {
  try {
    return reply_(handle_(JSON.parse(e.postData.contents)));
  } catch (error) {
    console.error(error && error.stack || error);
    return reply_({ status: 'error', message: error.userMessage || 'The price server had a problem' });
  }
}

function reply_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function handle_(body) {
  const email = body.idToken ? verifyGoogle_(body.idToken) : readSession_(body.session);
  if (!email) return { status: 'signin' };

  const session = makeSession_(email);
  const sheet = SpreadsheetApp.openById(SETTINGS.SHEET_ID);

  // Checked on every call, so removing someone in Sheets takes effect at once.
  if (!hasAccess_(sheet, email)) {
    const request = body.request === true ? requestAccess_(sheet, email) : 'none';
    return { status: 'pending', email: email, session: session, request: request };
  }
  PropertiesService.getScriptProperties().deleteProperty('req:' + email);
  const prices = readPrices_(sheet);
  return { status: 'ok', email: email, session: session, title: prices.title, items: prices.items };
}

// Confirms with Google that the sign-in is genuine and was made for this app.
function verifyGoogle_(idToken) {
  const response = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) return null;
  const t = JSON.parse(response.getContentText());
  const valid = t.aud === SETTINGS.CLIENT_ID &&
    (t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com') &&
    Number(t.exp) * 1000 > Date.now() &&
    String(t.email_verified) === 'true' && t.email;
  return valid ? String(t.email).toLowerCase() : null;
}

// A signed pass so volunteers don't have to sign in again every hour.
// It only proves who they are; sheet access is checked separately.
function secret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

function sign_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret_()));
}

function makeSession_(email) {
  const data = Utilities.base64EncodeWebSafe(JSON.stringify(
    { email: email, exp: Date.now() + SETTINGS.SESSION_DAYS * 86400000 }), Utilities.Charset.UTF_8);
  return data + '.' + sign_(data);
}

function readSession_(session) {
  const parts = String(session || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) return null;
  const data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  return data.exp > Date.now() ? data.email : null;
}

// Only people added by email count. "Anyone with the link" and Google Groups don't.
function hasAccess_(sheet, email) {
  const users = sheet.getEditors().concat(sheet.getViewers(), [sheet.getOwner()]);
  users.push({ getEmail: function () { return SETTINGS.ADMIN_EMAIL; } });
  return users.some(function (u) { return u && u.getEmail().toLowerCase() === email; });
}

function requestAccess_(sheet, email) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const key = 'req:' + email;
    const now = Date.now();
    if (now - Number(props.getProperty(key) || 0) < SETTINGS.REQUEST_REPEAT_HOURS * 3600000) {
      return 'already';
    }
    const today = new Date(now).toISOString().slice(0, 10);
    const used = String(props.getProperty('mailCount') || '').split('|');
    const count = used[0] === today ? Number(used[1]) : 0;
    if (count >= SETTINGS.MAX_REQUEST_EMAILS_PER_DAY) return 'failed';
    try {
      MailApp.sendEmail(SETTINGS.ADMIN_EMAIL,
        'BBQ Checkout access request: ' + email,
        email + ' is asking for access to the BBQ Checkout prices.\n\n' +
        'To approve: open the sheet, tap Share, and add this exact address as a Viewer:\n' +
        email + '\n\n' + sheet.getUrl() + '\n\n' +
        'If you don\'t recognise this person, ignore this email. They get no access.');
    } catch (error) {
      console.error(error);
      return 'failed';
    }
    props.setProperty(key, String(now));
    props.setProperty('mailCount', today + '|' + (count + 1));
    return 'sent';
  } finally {
    lock.releaseLock();
  }
}

function fail_(message) {
  const error = new Error(message);
  error.userMessage = message;
  throw error;
}

// One bad row rejects the whole list, so a typo can't silently drop an item.
function readPrices_(sheet) {
  const tab = sheet.getSheetByName(SETTINGS.TAB);
  if (!tab) fail_('The sheet needs a tab called "' + SETTINGS.TAB + '"');
  const rows = tab.getDataRange().getValues();
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const n = header.indexOf('name'), p = header.indexOf('price');
  if (n < 0 || p < 0) fail_('The sheet needs "name" and "price" column headings');
  const seen = [];
  const items = [];
  rows.slice(1).forEach(function (row) {
    const name = String(row[n]).trim();
    const raw = String(row[p]).replace(/[$,\s]/g, '');
    if (!name && !raw) return;
    if (!name) fail_('A row in the sheet is missing its name');
    const value = Number(raw);
    const cents = Math.round(value * 100);
    if (raw === '' || !isFinite(value) || value < 0 || Math.abs(value * 100 - cents) > 1e-6) {
      fail_('Bad or missing price for "' + name + '"');
    }
    if (seen.indexOf(name) >= 0) fail_('"' + name + '" is listed twice');
    seen.push(name);
    items.push({ name: name, cents: cents });
  });
  if (!items.length) fail_('The price list has no items');
  return { title: sheet.getName(), items: items };
}
