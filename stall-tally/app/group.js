// A group is identified by the ID of its Apps Script web app. The app only
// ever sends data to script.google.com, whatever a pasted link looks like.
window.StallGroup = (() => {
  'use strict';
  // The script version this app needs. Keep it equal to SCRIPT_VERSION in
  // apps-script/Code.gs. Raise both when a script change matters to phones.
  const SCRIPT_VERSION = 1;
  const ID = /^[A-Za-z0-9_-]{20,200}$/;
  const SCRIPT = /^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^/?#]+\/|macros\/)s\/([A-Za-z0-9_-]+)\/exec$/;

  // Accepts a stored ID, a group link (#group=ID) or a script /exec address.
  function parse(text) {
    const value = String(text || '').trim();
    const found = ID.test(value) ? value
      : (/#group=([^&#\s]+)$/.exec(value) || SCRIPT.exec(value) || [])[1];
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
