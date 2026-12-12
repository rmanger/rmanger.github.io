// Stall Tally backend, one per group. Get your copy from the app's setup page.
// Copyright (c) 2026 Rob Manger. MIT License:
// https://github.com/rmanger/stall-tally/blob/main/LICENSE
// Paste into a STANDALONE project at script.google.com
// (not Extensions > Apps Script inside the sheet, or sheet editors could change
// this code, which runs as you).
// Deploy as a Web app: Execute as "Me", Who has access "Anyone".
// "Anyone" lets phones reach the script; it still checks who is signed in
// and only returns prices to people the sheet is shared with.

const SETTINGS = {
  SHEET_ID: 'PASTE_SHEET_ID',         // from the sheet URL: /d/THIS_PART/edit
  ADMIN_EMAIL: 'PASTE_YOUR_EMAIL',    // receives access requests
  WEB_APP_URL: 'PASTE_WEB_APP_URL',   // add after deploying; ends in /exec
  CLIENT_ID: 'PASTE_OAUTH_CLIENT_ID', // filled in by the setup page
  APP_URL: 'PASTE_APP_ADDRESS',       // filled in by the setup page
  UNIT: 'PASTE_UNIT',                 // 'money' or 'tokens'; chosen on the setup page
  TAB: 'Prices',
  SALES_TAB: 'Sales',                // created automatically
  DASHBOARD_TAB: 'Dashboard',         // totals and charts; created by setup()
  SHARE_TAB: 'Group link',            // QR code of the group link; created by setup()
  SESSION_DAYS: 30,
  REQUEST_REPEAT_HOURS: 24,           // at most one email per person in this time
  MAX_REQUEST_EMAILS_PER_DAY: 30      // stops strangers flooding your inbox
};

// Run once from the editor. Grants permissions and prepares your sheet.
// Safe to run again: it never overwrites an existing price list or sales.
// It does rebuild the dashboard and the group link tab it made.
function setup() {
  const blank = ['SHEET_ID', 'ADMIN_EMAIL', 'CLIENT_ID', 'APP_URL', 'UNIT'].filter(function (key) {
    return /PASTE_/.test(SETTINGS[key]);
  });
  if (blank.length) throw new Error('Fill in these settings first: ' + blank.join(', '));
  if (['money', 'tokens'].indexOf(SETTINGS.UNIT) < 0) throw new Error("UNIT must be 'money' or 'tokens'");
  const sheet = SpreadsheetApp.openById(SETTINGS.SHEET_ID);
  createPricesTab_(sheet);
  formatPrices_(sheet);
  readPrices_(sheet);
  prepareSales_(sheet);
  secret_();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://www.googleapis.com/discovery/v1/apis', { muteHttpExceptions: true });
  console.log('Setup OK');
  try {
    createDashboard_(sheet);
  } catch (error) {
    console.error(error && error.stack || error);
    console.log('The dashboard could not be made: ' + error.message + '. Prices and sales still work.');
  }
  const id = deploymentId_(SETTINGS.WEB_APP_URL);
  if (id) {
    console.log('Volunteer link: ' + SETTINGS.APP_URL + '#group=' + id);
    console.log('QR poster: ' + SETTINGS.APP_URL + 'poster.html#group=' + id);
    try {
      createShareTab_(sheet, SETTINGS.APP_URL + '#group=' + id);
    } catch (error) {
      console.error(error && error.stack || error);
      console.log('The group link tab could not be made: ' + error.message + '. Everything else still works.');
    }
  } else {
    console.log('Next: deploy as a web app, then fill in WEB_APP_URL.');
  }
}

function deploymentId_(url) {
  const match = /^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^\/]+\/|macros\/)s\/([A-Za-z0-9_-]{20,200})\/exec$/
    .exec(String(url).trim());
  return match ? match[1] : '';
}

// All groups share one app and sign-in ID, so each sign-in is also tied to one
// group's script. Without this, one script could reuse a volunteer's sign-in
// at another group. The app computes the same value (see app/group.js).
function expectedNonce_() {
  const id = deploymentId_(SETTINGS.WEB_APP_URL);
  if (!id) fail_('Setup is not finished: add WEB_APP_URL to the script and publish a New version');
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    'stall-tally:' + id, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// Adds a price tab with example items, only if there isn't one.
function createPricesTab_(sheet) {
  if (sheet.getSheetByName(SETTINGS.TAB)) return;
  const tab = sheet.insertSheet(SETTINGS.TAB, 0);
  tab.getRange(1, 1, 4, 2).setValues(
    [['name', 'price'], ['Sausage', 5], ['Drink', 2], ['Water', 1]]);
  tab.setFrozenRows(1);
}

// Shows the price column as dollars or plain numbers. Values are not changed.
function formatPrices_(sheet) {
  const tab = sheet.getSheetByName(SETTINGS.TAB);
  const header = tab.getDataRange().getValues()[0]
    .map(function (h) { return String(h).trim().toLowerCase(); });
  const p = header.indexOf('price');
  if (p < 0 || tab.getLastRow() < 2) return;
  tab.getRange(2, p + 1, tab.getLastRow() - 1, 1)
    .setNumberFormat(SETTINGS.UNIT === 'tokens' ? 'General' : '$0.00');
}

// Raise this whenever a script change means phones need the new script. The app
// compares it with the version in app/group.js and tells people if it's behind.
const SCRIPT_VERSION = 1;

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
  // Lets the setup page check the deployment. Reveals nothing private.
  if (body.ping === true) {
    return { status: 'ping', webAppId: deploymentId_(SETTINGS.WEB_APP_URL), version: SCRIPT_VERSION };
  }
  const email = body.idToken ? verifyGoogle_(body.idToken) : readSession_(body.session);
  if (!email) return { status: 'signin' };

  const session = makeSession_(email);
  const sheet = SpreadsheetApp.openById(SETTINGS.SHEET_ID);

  // Checked on every call, so removing someone in Sheets takes effect at once.
  if (!hasAccess_(sheet, email)) {
    const request = body.request === true ? requestAccess_(sheet, email) : 'none';
    return { status: 'pending', email: email, session: session, request: request,
      version: SCRIPT_VERSION };
  }
  PropertiesService.getScriptProperties().deleteProperty('req:' + email);

  // Sales first, so a mistake in the price list can't stop them being counted.
  let saved = { accepted: [], gone: [] };
  let salesError = '';
  // Edits arrive separately, so an older script leaves them waiting on the phone.
  const orders = Array.isArray(body.orders) ? body.orders.slice(0, 20) : [];
  const edits = Array.isArray(body.edits) ? body.edits.slice(0, 20) : [];
  if (orders.length || edits.length) {
    try {
      saved = recordSales_(sheet, email, orders, edits);
    } catch (error) {
      console.error(error && error.stack || error);
      salesError = 'Sales could not be saved to the sheet';
    }
  }
  // "canEdit" tells the app this script can record edits to earlier orders.
  const result = { email: email, session: session, accepted: saved.accepted,
    gone: saved.gone, canEdit: true, salesError: salesError, version: SCRIPT_VERSION };
  try {
    const prices = readPrices_(sheet);
    // Adds the "sold" formula to any newly added items.
    try { updateSoldColumn_(sheet); } catch (error) { console.error(error); }
    result.status = 'ok';
    result.title = prices.title;
    result.items = prices.items;
    result.unit = SETTINGS.UNIT === 'tokens' ? 'tokens' : 'money';
  } catch (error) {
    if (!error.userMessage) throw error;
    result.status = 'error';
    result.message = error.userMessage;
  }
  return result;
}

// ---- Sales ----
// The Sales tab is the record: one row per item in each finished order. The
// "sold" column on the price tab is a formula that adds those rows up.
// Editing an order never changes earlier rows. The edit is added with its own
// order id, marked "Yes" under "edit", with the order it changes under "edit of
// order". Its rows hold only the difference (a negative qty takes items off).

const SALES_HEADINGS = ['order id', 'sold at', 'seller', 'item', 'qty', 'unit price', 'line total',
  'edit', 'edit of order'];

function salesTab_(sheet) {
  let tab = sheet.getSheetByName(SETTINGS.SALES_TAB);
  if (!tab) {
    tab = sheet.insertSheet(SETTINGS.SALES_TAB);
    tab.getRange(1, 1, 1, SALES_HEADINGS.length).setValues([SALES_HEADINGS]);
    tab.setFrozenRows(1);
  }
  // Adds the edit headings to a sheet set up by an older script.
  const width = SALES_HEADINGS.length;
  while (tab.getMaxColumns() < width) tab.insertColumnAfter(tab.getMaxColumns());
  for (let c = 8; c <= width; c++) {
    if (!String(tab.getRange(1, c).getValues()[0][0])) {
      tab.getRange(1, c).setValue(SALES_HEADINGS[c - 1]);
    }
  }
  return tab;
}

function prepareSales_(sheet) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    salesTab_(sheet);
    updateSoldColumn_(sheet);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function columnLetter_(number) {
  let letters = '';
  for (let n = number; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + (n - 1) % 26) + letters;
  }
  return letters;
}

function updateSoldColumn_(sheet) {
  if (!sheet.getSheetByName(SETTINGS.SALES_TAB)) return;
  const tab = sheet.getSheetByName(SETTINGS.TAB);
  const rows = tab.getDataRange().getValues();
  const header = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
  const n = header.indexOf('name');
  let s = header.indexOf('sold');
  if (s < 0) {
    s = header.length;
    if (tab.getMaxColumns() < s + 1) tab.insertColumnAfter(s);
    tab.getRange(1, s + 1).setValue('sold');
  }
  const ref = "'" + SETTINGS.SALES_TAB.replace(/'/g, "''") + "'!";
  for (let r = 1; r < rows.length; r++) {
    if (!String(rows[r][n]).trim()) continue;
    if (rows[r][s] !== undefined && rows[r][s] !== '') continue;
    // SUMPRODUCT rather than SUMIF, so names containing * or ? count correctly.
    tab.getRange(r + 1, s + 1).setFormula('=SUMPRODUCT((' + ref + '$D:$D=' +
      columnLetter_(n + 1) + (r + 1) + ')*1, ' + ref + '$E:$E)');
  }
}

// ---- Dashboard ----
// A summary of the Sales tab for the organiser. It is all formulas, so the
// totals and charts follow sales, edits and removed rows. Phones don't write to
// it. setup() rebuilds it.
const SHARE_TITLE = 'Stall Tally group link';
const QUIET_ZONE = 4;
const QR_CELL = 12;

// A tab that shows the group link as a QR code, so volunteers can scan it
// straight from the organiser's phone or screen on the day. The code is drawn
// with cell colours, so nothing is sent to any other service.
function createShareTab_(sheet, link) {
  const name = SETTINGS.SHARE_TAB;
  let tab = sheet.getSheetByName(name);
  if (tab) {
    const used = tab.getLastRow() > 0;
    if (used && String(tab.getRange('A1').getValues()[0][0]) !== SHARE_TITLE) {
      console.log('Group link tab not made: your sheet has its own "' + name +
        '" tab. Rename it, then run setup again.');
      return;
    }
    tab.clear();
  } else {
    tab = sheet.insertSheet(name);
  }
  const modules = qrMatrix_(link);
  const side = modules.length + 2 * QUIET_ZONE;
  const top = 7;
  const columnsShort = side - tab.getMaxColumns();
  if (columnsShort > 0) tab.insertColumnsAfter(tab.getMaxColumns(), columnsShort);
  const rowsShort = top + side - tab.getMaxRows();
  if (rowsShort > 0) tab.insertRowsAfter(tab.getMaxRows(), rowsShort);

  tab.getRange('A1').setValue(SHARE_TITLE).setFontWeight('bold').setFontSize(16);
  tab.getRange('A2').setValue('Show this to volunteers so they can scan it with their phone camera. It opens Stall Tally for this group.');
  tab.getRange('A3').setValue('They can also type or paste this link into the app:');
  tab.getRange('A4').setValue(link);
  tab.getRange('A5').setValue('Anyone who opens it still has to sign in, and only people this sheet is shared with can see prices.');
  tab.setColumnWidths(1, side, QR_CELL);
  tab.setRowHeights(top, side, QR_CELL);
  const colours = [];
  for (let r = 0; r < side; r++) {
    const row = [];
    for (let c = 0; c < side; c++) {
      const inside = r >= QUIET_ZONE && c >= QUIET_ZONE && r < side - QUIET_ZONE && c < side - QUIET_ZONE;
      row.push(inside && modules[r - QUIET_ZONE][c - QUIET_ZONE] ? '#000000' : '#ffffff');
    }
    colours.push(row);
  }
  tab.getRange(top, 1, side, side).setBackgrounds(colours);
  tab.setHiddenGridlines(true);
}

const DASHBOARD_TITLE = 'Stall Tally sales dashboard';
const DASHBOARD_ROWS = 1000;

function createDashboard_(sheet) {
  const name = SETTINGS.DASHBOARD_TAB;
  let tab = sheet.getSheetByName(name);
  if (tab) {
    // A tab with this name that the script didn't make is left alone.
    const used = tab.getLastRow() > 0 || tab.getCharts().length > 0;
    if (used && String(tab.getRange('A1').getValues()[0][0]) !== DASHBOARD_TITLE) {
      console.log('Dashboard not made: your sheet has its own "' + name +
        '" tab. Rename it, then run setup again.');
      return;
    }
    tab.getCharts().forEach(function (chart) { tab.removeChart(chart); });
    tab.clear();
  } else {
    tab = sheet.insertSheet(name);
  }
  const short = DASHBOARD_ROWS - tab.getMaxRows();
  if (short > 0) tab.insertRowsAfter(tab.getMaxRows(), short);

  const tokens = SETTINGS.UNIT === 'tokens';
  const unit = tokens ? 'tokens' : '$';
  const amount = tokens ? '#,##0' : '$#,##0.00';
  // Whole columns, so deleting rows on Sales doesn't break the formulas.
  const sales = "'" + SETTINGS.SALES_TAB.replace(/'/g, "''") + "'!";
  const col = function (letter) { return sales + letter + ':' + letter; };

  tab.getRange('A1').setValue(DASHBOARD_TITLE).setFontWeight('bold').setFontSize(16);
  tab.getRange('A2').setValue("Recorded sales only, not proof of payment. " +
    "Sales still waiting on phones aren't included.");

  tab.getRange('A4:A7').setValues([['Total sales (' + unit + ')'], ['Items sold'],
    ['Orders finished'], ['Last sale or change']]).setFontWeight('bold');
  tab.getRange('B4').setFormula('=SUM(' + col('G') + ')').setNumberFormat(amount).setFontSize(18);
  tab.getRange('B5').setFormula('=SUM(' + col('E') + ')').setNumberFormat('#,##0');
  // Each order once. Edits have their own ids, so they're left out; an order
  // cancelled by an edit is still counted.
  tab.getRange('B6').setFormula('=IFERROR(COUNTUNIQUE(FILTER(' + col('A') + ', ' + col('A') +
    '<>"", ' + col('H') + '<>"Yes", ROW(' + col('A') + ')>1)), 0)').setNumberFormat('#,##0');
  tab.getRange('B7').setFormula('=IF(COUNT(' + col('B') + ')=0, "None yet", MAX(' + col('B') + '))')
    .setNumberFormat('d mmm h:mm am/pm');

  // Tables the charts are drawn from.
  tab.getRange('A9').setValue('By item').setFontWeight('bold');
  tab.getRange('A10:C10').setValues([['Item', 'Quantity', 'Sales (' + unit + ')']])
    .setFontWeight('bold');
  tab.getRange('A11').setFormula('=IFERROR(QUERY(' + sales + 'D:G, "select D, sum(E), sum(G) ' +
    "where D is not null group by D order by D label D '', sum(E) '', sum(G) ''" + '", 1))');
  tab.getRange('E9').setValue('Total over time, by half hour').setFontWeight('bold');
  tab.getRange('E10:F10').setValues([['By', 'Total so far (' + unit + ')']]).setFontWeight('bold');
  // The end of each half hour that had a sale, then everything sold before it.
  tab.getRange('E11').setFormula('=IFERROR(SORT(UNIQUE(ARRAYFORMULA((INT(FILTER(' + col('B') +
    ', ISNUMBER(' + col('B') + ')) * 48) + 1) / 48))))');
  tab.getRange('F11').setFormula('=ARRAYFORMULA(IF(E11:E' + DASHBOARD_ROWS + '="", , SUMIF(' +
    col('B') + ', "<"&E11:E' + DASHBOARD_ROWS + ', ' + col('G') + ')))');

  const rows = DASHBOARD_ROWS - 10;
  tab.getRange(11, 2, rows, 1).setNumberFormat('#,##0');
  tab.getRange(11, 3, rows, 1).setNumberFormat(amount);
  tab.getRange(11, 5, rows, 1).setNumberFormat('ddd h:mm am/pm');
  tab.getRange(11, 6, rows, 1).setNumberFormat(amount);
  [190, 100, 110, 30, 130, 150].forEach(function (width, i) { tab.setColumnWidth(i + 1, width); });
  tab.setFrozenRows(2);

  // Charts sit to the right of the tables. Item ranges cover the largest price list.
  const lastItem = 10 + MAX_LINES;
  addChart_(tab, Charts.ChartType.LINE, ['E10:F' + DASHBOARD_ROWS], 4,
    'Total sales over time (' + unit + ')', { pointSize: 5 });
  addChart_(tab, Charts.ChartType.BAR, ['A10:B' + lastItem], 23, 'Quantity sold by item', {});
  addChart_(tab, Charts.ChartType.BAR, ['A10:A' + lastItem, 'C10:C' + lastItem], 42,
    'Sales by item (' + unit + ')', {});
  console.log('Dashboard ready on the "' + name + '" tab.');
}

// The first column of the first range labels the chart.
function addChart_(tab, type, ranges, row, title, options) {
  const builder = tab.newChart().setChartType(type);
  ranges.forEach(function (range) { builder.addRange(tab.getRange(range)); });
  builder.setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS)
    .setNumHeaders(1)
    .setPosition(row, 8, 0, 0)
    .setOption('title', title)
    .setOption('legend', { position: 'none' })
    .setOption('width', 600)
    .setOption('height', 350);
  Object.keys(options).forEach(function (key) { builder.setOption(key, options[key]); });
  tab.insertChart(builder.build());
}

// Text from a phone must never be treated as a spreadsheet formula.
function safeText_(value) {
  const text = String(value);
  return /^[=+\-@']/.test(text) ? "'" + text : text;
}

function whole_(value, min, max) {
  return typeof value === 'number' && value % 1 === 0 && value >= min && value <= max;
}

const ORDER_ID = /^[A-Za-z0-9-]{8,64}$/;
// Limits for a sale. readPrices_ applies the same ones, so every listed item can be sold.
const MAX_LINES = 400;
const MAX_NAME = 200;
const MAX_CENTS = 10000000;

// test() alone would turn a missing id into the text "undefined" and pass it.
function isId_(value) {
  return typeof value === 'string' && ORDER_ID.test(value);
}

// An edit names the order it changes, and its quantities can be negative.
function validOrder_(order, isEdit) {
  return !!order && isId_(order.id) &&
    (isEdit ? isId_(order.editOf) && order.editOf !== order.id : !order.editOf) &&
    Array.isArray(order.items) && order.items.length > 0 && order.items.length <= MAX_LINES &&
    order.items.every(function (i) {
      return !!i && typeof i.name === 'string' && i.name.length > 0 && i.name.length <= MAX_NAME &&
        whole_(i.qty, isEdit ? -999 : 1, 999) && i.qty !== 0 && whole_(i.cents, 0, MAX_CENTS);
    });
}

// Returns the ids now safely in the sheet. The phone keeps resending an order
// until its id comes back, so ids already recorded are not added again.
// "gone" lists edits whose earlier order is no longer in the sheet.
function recordSales_(sheet, email, orders, edits) {
  const lock = LockService.getScriptLock(); // one phone writes at a time
  lock.waitLock(20000);
  try {
    const tab = salesTab_(sheet);
    const last = tab.getLastRow();
    const known = {};
    if (last > 1) {
      // Sheets hides the leading ' added by safeText_, so ignore it.
      tab.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
        known[String(r[0]).replace(/^'/, '')] = true;
      });
    }
    const rows = [];
    const accepted = [];
    const gone = [];
    // New orders first, so an edit can follow its order in the same request.
    orders.filter(function (o) { return validOrder_(o, false); })
      .concat(edits.filter(function (o) { return validOrder_(o, true); }))
      .forEach(function (order) {
        if (!known[order.id]) {
          // For example, rows were removed or a new event was started. Adding
          // only the difference would then make the counts wrong.
          if (order.editOf && !known[order.editOf]) {
            gone.push(order.id);
            return;
          }
          const at = whole_(order.at, 1, Date.now() + 86400000) ? order.at : Date.now();
          order.items.forEach(function (i) {
            rows.push([safeText_(order.id), new Date(at), safeText_(email), safeText_(i.name),
              i.qty, i.cents / 100, i.qty * i.cents / 100,
              order.editOf ? 'Yes' : '', order.editOf ? safeText_(order.editOf) : '']);
          });
          known[order.id] = true;
        }
        accepted.push(order.id);
      });
    if (rows.length) {
      const short = last + rows.length - tab.getMaxRows();
      if (short > 0) tab.insertRowsAfter(tab.getMaxRows(), short);
      // Written in one go, so an order is never half recorded.
      tab.getRange(last + 1, 1, rows.length, SALES_HEADINGS.length).setValues(rows);
      SpreadsheetApp.flush();
    }
    return { accepted: accepted, gone: gone };
  } finally {
    lock.releaseLock();
  }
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
  if (!valid) return null;
  if (t.nonce !== expectedNonce_()) {
    fail_("This sign-in wasn't made for this group's script. Check WEB_APP_URL matches your group link");
  }
  return String(t.email).toLowerCase();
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
        'Stall Tally access request: ' + email,
        email + ' is asking for access to the Stall Tally prices.\n\n' +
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

// "cents" is the price times 100, for both money and tokens.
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
    if (name.length > MAX_NAME) fail_('An item name is longer than ' + MAX_NAME + ' characters');
    if (cents > MAX_CENTS) fail_('The price for "' + name + '" is too large');
    if (SETTINGS.UNIT === 'tokens' && cents % 100 !== 0) {
      fail_('The token price for "' + name + '" must be a whole number');
    }
    // The "sold" formula ignores capitals, so "Drink" and "drink" would share a count.
    if (seen.indexOf(name.toLowerCase()) >= 0) fail_('"' + name + '" is listed twice');
    seen.push(name.toLowerCase());
    items.push({ name: name, cents: cents });
  });
  if (!items.length) fail_('The price list has no items');
  if (items.length > MAX_LINES) fail_('The price list has more than ' + MAX_LINES + ' items');
  return { title: sheet.getName(), items: items };
}

// ---- QR code (used for the group link tab) ----
// A small QR encoder: byte mode, error correction level M, versions 1 to 10
// (links up to 213 characters). Returns rows of true (dark) and false (light).
// Written for this project and checked against the qrcode-generator library
// (MIT, Kazuhiko Arase) that the app uses.
function qrMatrix_(text, forceMask) {
  // Per version: [blocks, total codewords per block, data codewords per block]
  const BLOCKS = [null,
    [[1, 26, 16]], [[1, 44, 28]], [[1, 70, 44]], [[2, 50, 32]], [[2, 67, 43]],
    [[4, 43, 27]], [[4, 49, 31]], [[2, 60, 38], [2, 61, 39]],
    [[3, 58, 36], [2, 59, 37]], [[4, 69, 43], [1, 70, 44]]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38],
    [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 255) throw new Error('QR: unsupported character');
    bytes.push(text.charCodeAt(i));
  }
  let version = 0;
  let dataTotal = 0;
  for (let v = 1; v <= 10; v++) {
    const total = BLOCKS[v].reduce(function (sum, b) { return sum + b[0] * b[2]; }, 0);
    if (4 + (v < 10 ? 8 : 16) + 8 * bytes.length <= total * 8) { version = v; dataTotal = total; break; }
  }
  if (!version) throw new Error('QR: text is too long');

  // Data bits
  const bits = [];
  const put = function (value, length) {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach(function (b) { put(b, 8); });
  for (let i = 0; i < 4 && bits.length < dataTotal * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
    data.push(value);
  }
  for (let pad = 0xEC; data.length < dataTotal; pad ^= 0xEC ^ 0x11) data.push(pad);

  // Reed-Solomon error correction
  const exp = [];
  const log = [];
  for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
  const mul = function (a, b) { return a && b ? exp[(log[a] + log[b]) % 255] : 0; };
  const blocks = [];
  let offset = 0;
  BLOCKS[version].forEach(function (group) {
    for (let i = 0; i < group[0]; i++) {
      const block = data.slice(offset, offset + group[2]);
      offset += group[2];
      const count = group[1] - group[2];
      let generator = [1];
      for (let k = 0; k < count; k++) {
        const next = [];
        for (let j = 0; j <= generator.length; j++) {
          next[j] = (j < generator.length ? generator[j] : 0) ^ (j > 0 ? mul(generator[j - 1], exp[k]) : 0);
        }
        generator = next;
      }
      const rest = block.concat(new Array(count).fill(0));
      for (let j = 0; j < block.length; j++) {
        const lead = rest[j];
        if (lead) for (let k = 0; k < generator.length; k++) rest[j + k] ^= mul(generator[k], lead);
      }
      blocks.push({ data: block, ec: rest.slice(block.length) });
    }
  });
  const codewords = [];
  const longest = Math.max.apply(null, blocks.map(function (b) { return b.data.length; }));
  for (let i = 0; i < longest; i++) blocks.forEach(function (b) { if (i < b.data.length) codewords.push(b.data[i]); });
  for (let i = 0; i < blocks[0].ec.length; i++) blocks.forEach(function (b) { codewords.push(b.ec[i]); });

  // Fixed patterns
  const size = 17 + 4 * version;
  const grid = [];
  const fixed = [];
  for (let r = 0; r < size; r++) { grid.push(new Array(size).fill(false)); fixed.push(new Array(size).fill(false)); }
  const set = function (r, c, dark) { grid[r][c] = dark; fixed[r][c] = true; };
  const finder = function (top, left) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const y = top + r;
      const x = left + c;
      if (y < 0 || y >= size || x < 0 || x >= size) continue;
      set(y, x, r >= 0 && r <= 6 && c >= 0 && c <= 6 &&
        (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)));
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  const spots = ALIGN[version];
  spots.forEach(function (y) { spots.forEach(function (x) {
    if (fixed[y][x]) return;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
      set(y + r, x + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    }
  }); });
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // Reserve the format and version areas (filled in below)
  for (let i = 0; i < 9; i++) { fixed[8][i] = true; fixed[i][8] = true; }
  for (let i = 0; i < 8; i++) { fixed[8][size - 1 - i] = true; fixed[size - 1 - i][8] = true; }
  if (version >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    fixed[i][size - 11 + j] = true; fixed[size - 11 + j][i] = true;
  }
  set(size - 8, 8, true);

  // Data bits, in the zig-zag order
  const dataBits = [];
  codewords.forEach(function (word) { for (let i = 7; i >= 0; i--) dataBits.push((word >> i) & 1); });
  const MASKS = [
    function (r, c) { return (r + c) % 2 === 0; },
    function (r) { return r % 2 === 0; },
    function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; },
    function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return (r * c) % 2 + (r * c) % 3 === 0; },
    function (r, c) { return ((r * c) % 2 + (r * c) % 3) % 2 === 0; },
    function (r, c) { return ((r + c) % 2 + (r * c) % 3) % 2 === 0; }];
  const bch = function (value, generator, top) {
    let rest = value;
    while (rest.toString(2).length >= top) rest ^= generator << (rest.toString(2).length - top);
    return rest;
  };
  const build = function (mask) {
    const m = grid.map(function (row) { return row.slice(); });
    let index = 0;
    for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
      if (right === 6) right--;
      for (let i = 0; i < size; i++) {
        const r = up ? size - 1 - i : i;
        for (let c = right; c >= right - 1; c--) {
          if (fixed[r][c]) continue;
          const bit = index < dataBits.length ? dataBits[index] === 1 : false;
          index++;
          m[r][c] = bit !== MASKS[mask](r, c);
        }
      }
    }
    const info = (((0 << 3) | mask) << 10 | bch(((0 << 3) | mask) << 10, 0x537, 11)) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const dark = ((info >> i) & 1) === 1;
      if (i < 6) m[i][8] = dark; else if (i < 8) m[i + 1][8] = dark; else m[size - 15 + i][8] = dark;
      if (i < 8) m[8][size - i - 1] = dark; else if (i < 9) m[8][15 - i] = dark; else m[8][14 - i] = dark;
    }
    if (version >= 7) {
      const code = (version << 12) | bch(version << 12, 0x1F25, 13);
      for (let i = 0; i < 18; i++) {
        const dark = ((code >> i) & 1) === 1;
        m[Math.floor(i / 3)][i % 3 + size - 11] = dark;
        m[i % 3 + size - 11][Math.floor(i / 3)] = dark;
      }
    }
    return m;
  };
  // The standard's four penalty rules pick the mask that is easiest to scan
  const penalty = function (m) {
    let score = 0;
    let dark = 0;
    for (let pass = 0; pass < 2; pass++) {
      const at = function (a, b) { return pass ? m[b][a] : m[a][b]; };
      for (let a = 0; a < size; a++) {
        let run = 1;
        for (let b = 1; b <= size; b++) {
          if (b < size && at(a, b) === at(a, b - 1)) run++;
          else { if (run >= 5) score += 3 + run - 5; run = 1; }
        }
        for (let b = 0; b + 10 < size; b++) {
          const w = [];
          for (let k = 0; k < 11; k++) w.push(at(a, b + k) ? 1 : 0);
          const s = w.join('');
          if (s === '10111010000' || s === '00001011101') score += 40;
        }
      }
    }
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      if (m[r][c]) dark++;
      if (r + 1 < size && c + 1 < size && m[r][c] === m[r + 1][c] && m[r][c] === m[r][c + 1] &&
        m[r][c] === m[r + 1][c + 1]) score += 3;
    }
    return score + 10 * Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5);
  };
  if (forceMask !== undefined) return build(forceMask);
  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = build(mask);
    const score = penalty(m);
    if (score < bestScore) { best = m; bestScore = score; }
  }
  return best;
}
