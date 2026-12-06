// A group is identified by the ID of its Apps Script web app. The app only
// ever sends data to script.google.com, whatever a pasted link looks like.
window.StallGroup = (() => {
  'use strict';
  // The script version this app needs. Keep it equal to SCRIPT_VERSION in
  // apps-script/Code.gs. Raise both when a script change matters to phones.
  const SCRIPT_VERSION = 1;
  const ID = /^[A-Za-z0-9_-]{20,200}$/;

  // Accepts a stored ID, a group link (#group=ID) or a script /exec address.
  // Pasted text often carries extras: invisible characters, line breaks, quotes,
  // angle brackets or a full stop at the end. These are ignored.
  function parse(text) {
    const value = String(text || '').replace(/[\u200B-\u200D\u2060\uFEFF\u00A0]/g, '').trim();
    if (ID.test(value)) return value;
    const found = (/#group=([A-Za-z0-9_-]+)/.exec(value)
      || /script\.google\.com\/(?:a\/(?:macros\/)?[^/?#\s]+\/|macros\/)s\/([A-Za-z0-9_-]+)\/exec/.exec(value) || [])[1];
    return found && ID.test(found) ? found : '';
  }

  // "behind": the script is older than this app needs (scripts before versions
  // existed send none). "ahead": the script is newer than this app knows.
  const scriptStatus = (version) => {
    const v = Number.isInteger(version) ? version : 0;
    return v < SCRIPT_VERSION ? 'behind' : v > SCRIPT_VERSION ? 'ahead' : 'current';
  };

  return {
    parse,
    scriptStatus,
    apiUrl: (id) => `https://script.google.com/macros/s/${id}/exec`,
    link: (id) => `${new URL('./', location.href).href}#group=${id}`,
    // Copies text to the clipboard. Some browsers refuse the modern way (an older
    // phone, an installed app, or a browser that wants a different kind of tap),
    // so the older way is tried next. Returns whether either worked.
    async copy(text) {
      try { await navigator.clipboard.writeText(text); return true; } catch {}
      let box;
      try {
        box = document.createElement('textarea');
        box.value = text;
        box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
        document.body.append(box);
        box.focus();
        box.select();
        box.setSelectionRange(0, text.length);
        return document.execCommand('copy') === true;
      } catch {
        return false;
      } finally {
        box?.remove();
      }
    },
    stored(key) {
      try { return JSON.parse(localStorage.getItem(key)); } catch { return ''; }
    },
    // Must match expectedNonce_ in apps-script/Code.gs.
    async nonce(id) {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`stall-tally:${id}`));
      return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  };
})();
