// A group is identified by the ID of its Apps Script web app. The app only
// ever sends data to script.google.com, whatever a pasted link looks like.
// Code and links say "school" for a group. The names are kept so that existing
// group links and saved phone data keep working.
window.BBQSchool = (() => {
  'use strict';
  const ID = /^[A-Za-z0-9_-]{20,200}$/;
  const SCRIPT = /^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^/?#]+\/|macros\/)s\/([A-Za-z0-9_-]+)\/exec$/;

  // Accepts a stored ID, a group link (#school=ID) or a script /exec address.
  function parse(text) {
    const value = String(text || '').trim();
    const found = ID.test(value) ? value
      : (/#school=([^&#\s]+)$/.exec(value) || SCRIPT.exec(value) || [])[1];
    return found && ID.test(found) ? found : '';
  }

  return {
    parse,
    apiUrl: (id) => `https://script.google.com/macros/s/${id}/exec`,
    link: (id) => `${new URL('./', location.href).href}#school=${id}`,
    stored(key) {
      try { return JSON.parse(localStorage.getItem(key)); } catch { return ''; }
    },
    // Must match expectedNonce_ in apps-script/Code.gs.
    async nonce(id) {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`bbq-checkout:${id}`));
      return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  };
})();
