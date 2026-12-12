# Host your own Stall Tally

Stall Tally is for calculation only and in no way connected to the taking of
payments. Some payment systems already include a calculator like this one. This
app isn't intended to replace them at all. It is only intended for use where no
such system is available, at points of sale that use cash or tokens.

Use this if you don't want to rely on the owner of the shared app. Most groups
can use the simpler [shared app](README.md).

With your own copy, volunteers install from **your** web address, sign in
through **your** Google sign-in ID, and run code that only changes when you
change it. Your app doesn't load code or data from the original site.

**What you take on:** hosting, checking the code and installing updates. You
still rely on Google, your web host and whoever can publish to your site.

## What you need
- A Google account. One used only for the stall is safest.
- A free GitHub account, or another HTTPS web host.

## 1. Get a copy and check it
1. On https://github.com/rmanger/stall-tally choose
   **Code > Download ZIP** and unzip it. Note the date and the latest commit ID.
   The download includes the original site's settings, legal pages and About
   page. Step 4 replaces them with yours.
2. Rename the unzipped folder to `stall-tally`. Don't use GitHub's **Fork** or
   **Sync fork**, which make it easy to pull in changes you haven't checked.
3. Have someone you trust check the code **before you publish or run it**,
   especially `apps-script/Code.gs` and the files in `app/`. `app/setup.js`
   builds your script, and `app/qrcode.js` is a third-party library.

## 2. Publish it (GitHub Pages)
1. Create a **public** repository named exactly `YOUR-USERNAME.github.io`.
   If you use an existing one, remember that other apps on that site can access
   this app's phone data.
2. **Add file > Upload files**, drag in the `stall-tally` folder and commit to
   the main branch.
3. If the site doesn't appear, check Settings > Pages deploys from the `main`
   branch, `/ (root)`.
4. Turn on two-factor authentication and limit who can publish.

Your app will be at `https://YOUR-USERNAME.github.io/stall-tally/app/`.
With another host or folder name, adjust the addresses in this guide.

Never commit a filled-in `Code.gs`. The copy in your repository stays blank.

The [MIT License](LICENSE) lets you use, change and share the code. Keep
`LICENSE`, `app/qrcode-LICENSE.txt` and the copyright notices in your copy. You
still need your own legal pages for your site (step 4).

## 3. Create your Google sign-in ID
At https://console.cloud.google.com:
1. Create a project.
2. Open **Google Auth Platform**. Set the app name (volunteers may see it) and
   contact email, with audience **External**.
3. Clients > Create client > **Web application**.
4. Under **Authorised JavaScript origins** add your site's address, such as
   `https://YOUR-USERNAME.github.io` (no folder path, no trailing slash).
   No redirect URI or client secret is needed.
5. Under Audience, publish the app (In production). It only uses basic sign-in
   (identity and email). If left in Testing, add each volunteer as a test user.
6. Copy the client ID.

## 4. Edit config.js
In your copy of `stall-tally/app/config.js`, replace **both** values:

    window.STALL_CONFIG = {
      appOrigin: 'https://YOUR-USERNAME.github.io',
      googleClientId: 'YOUR-CLIENT-ID.apps.googleusercontent.com'
    };

`appOrigin` is the same address you authorised in step 3. Commit the change.
If you leave another host's address there, the app says it isn't set up.

**Replace the legal pages too.** `app/privacy.html` and `app/terms.html`
describe the original site and its owner, and link to that owner's contact page.
Before publishing your copy, rewrite them with your own web address, contact
details, practices, effective date and the law that applies to you.
`app/about.html` is the original owner's own story, so rewrite that too. Keep
its notice that the app is for calculation only. In Google Auth Platform >
**Branding**, add your app's home page and the links to your two legal pages.

## 5. Connect your sheet
Open **your own** setup page:
`https://YOUR-USERNAME.github.io/stall-tally/app/setup.html`

Follow it from start to finish, including the phone tests. Use the script,
group link and poster made by **your** page. Ignore its link to host your own
copy: you've done that.

## Moving from the shared app
You can keep the same sheet and sales history.
1. Open the old app online on every phone until no sales are waiting to send.
2. Do steps 1 to 4 above.
3. On your setup page, make a new script. In your **existing** Apps Script
   project, replace the code with it, add your existing `WEB_APP_URL` line, run
   `setup`, then Deploy > Manage deployments > edit > **New version**.
4. Enter your `/exec` address on your setup page to get your group's **new**
   link and poster.
5. Ask volunteers to remove the old app, install from your link and sign in.

Once the script is updated, sign-ins from the old app are no longer accepted.
Earlier saved sign-ins can keep working, so also delete `SESSION_SECRET` under
the script's Project Settings > Script properties, then run `setup` again.

## Updating your copy
Updates are never automatic.
1. Download the newer version and have the changes checked.
2. Send all waiting sales.
3. Replace your files but **keep your own** `app/config.js`,
   `app/privacy.html`, `app/terms.html` and `app/about.html`. Check whether the
   new version changes how data is handled, and update your pages to match.
4. If `Code.gs` changed: copy a new script from your setup page, add your
   `WEB_APP_URL` line, run `setup` and publish a **New version**.

Moving or renaming the `stall-tally` folder, or changing your web address
(including adding a custom domain), makes phones start fresh: volunteers sign in
again. Update `appOrigin` in `config.js`, add the new address to your Google
sign-in ID's authorised origins, and copy a new script from your setup page, as
each group's `Group link` tab and poster use the old address until then.

---

## Maintaining a shared app
This section is for a host whose app other groups use, including the owner of
https://robmanger.au.

**One-off:** complete steps 2 to 4 above with your own address. For
robmanger.au, both values in `app/config.js` are already filled in. Then
set up your own group on the setup page and do all the phone tests before
inviting others. To use these files for another shared site, also change the
links in `README.md` and `app/setup.html`.

**Legal pages and Google branding:** in Google Auth Platform > **Branding**, set:

- Home page: https://robmanger.au/stall-tally/app/
- Privacy policy: https://robmanger.au/stall-tally/app/privacy.html
- Terms of service: https://robmanger.au/stall-tally/app/terms.html
- Authorised domain: `robmanger.au`

Update both legal pages, and their effective dates, whenever the app's data
handling changes.

**Your responsibilities**
- Every group depends on your Google project and client ID. Don't delete them.
- Code served from your domain, **including your other apps**, can access this
  app's phone data and sign-ins. Protect your account and publish only code you
  trust.
- A bad app update affects every group. A harmful change to the script
  template affects groups that install it. Describe your changes in your
  commits so groups can check them.
- Groups' scripts don't update themselves. Keep the app working with older
  scripts, or tell groups to update first.
- Other apps on your domain must not clear caches or storage they don't own.
- Keep `apps-script/Code.gs` blank. The setup page fills in each group's copy
  in their browser.
- When a script change matters to phones, raise `SCRIPT_VERSION` in
  `apps-script/Code.gs` and in `app/group.js` together. Phones then tell people
  whose group script is behind, and the setup page's connection check does too.
- When you change a file the app saves for offline use, raise the version number
  in `app/sw.js`. Add any new file to the list there.

**How groups are kept separate**
- A group link ends in `#group=ID`, the ID of its web app. The app sends
  group data only to `script.google.com`. No list of groups is kept.
- Each group's sign-in, prices, order and unsent sales are stored separately.
- Groups share one client ID, so each Google sign-in includes a
  group-specific value (a nonce), and a script rejects another group's
  sign-in. **Keep this check** in `app/group.js` and `Code.gs`.
- Anyone can set up a group. A group's script receives the sign-in details and
  sales sent by people who use its link, so volunteers should only use their
  organiser's link.

## What's in the folder

| File | Purpose |
|---|---|
| `app/index.html`, `app.js`, `styles.css` | The checkout, including previous orders and the QR code to share |
| `app/group.js` | Group links and the sign-in check value |
| `app/install.js`, `sw.js`, `manifest.webmanifest`, icons | Installing and offline use |
| `app/config.js` | The host's web address and Google client ID |
| `app/setup.html`, `setup.js` | Group setup, which builds each group's script |
| `app/poster.html`, `poster.js`, `qrcode.js` | The printable QR poster (`qrcode.js` also draws the QR code in the app) |
| `app/about.html`, `privacy.html`, `terms.html` | About page and legal pages |
| `apps-script/Code.gs` | Blank template for each group's script, including the small QR code encoder for the sheet's `Group link` tab |
| `LICENSE`, `app/qrcode-LICENSE.txt` | MIT licences for this app and the QR library |

`app/qrcode.js` is the MIT-licensed qrcode-generator library by Kazuhiko Arase.
