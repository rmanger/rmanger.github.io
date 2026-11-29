# BBQ Checkout (private Google Sheet)

Phone app > your Apps Script (runs as you) > your private sheet.
The sheet's Share list controls who gets prices.

Do the steps in order. A personal Gmail account is simplest: school or work
accounts may block the "Anyone" option in step 4.

## 1. Sheet
Create a Google Sheet. Its file name becomes the app heading (e.g. School BBQ).
Rename the tab to `Prices` and enter:

| name    | price |
|---------|-------|
| Sausage | 5.00  |
| Drink   | 2.00  |
| Water   | 1.00  |

Leave General access on **Restricted**. Copy the sheet ID from its URL
(between `/d/` and `/edit`).

## 2. Host the app
Upload everything in the `app` folder to an HTTPS host. For GitHub Pages:
new repository (e.g. `bbq`), upload the files to its top level, then
Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
Your address is `https://YOUR-USERNAME.github.io/bbq/`.

## 3. Google sign-in client ID
At https://console.cloud.google.com:
1. Create a project.
2. Open **Google Auth Platform**. Set up the app name and contact email, with
   audience **External**.
3. Clients > Create client > **Web application**.
4. Under **Authorised JavaScript origins** add `https://YOUR-USERNAME.github.io`
   (no path, no trailing slash). No redirect URI or client secret is needed.
5. Copy the client ID.
6. Under Audience, publish the app (In production). It only uses basic sign-in
   (identity and email). If left in Testing, add each volunteer as a test user.

## 4. Apps Script
1. At https://script.google.com create a **New project**. Create it there,
   NOT from the sheet's Extensions menu, so sheet editors can't change code
   that runs as you.
2. Replace `Code.gs` with `apps-script/Code.gs`.
3. Fill in `SHEET_ID`, `CLIENT_ID` and `ADMIN_EMAIL` at the top, then save.
4. Select the `setup` function, click Run, and approve the permissions (your
   sheets, sending email, connecting to Google). Google may warn that the app
   is unverified because it is your own script. The log should say `Setup OK`.
5. Deploy > New deployment > Web app. Execute as **Me**. Who has access
   **Anyone**. Copy the URL ending in `/exec`.

After any later code change: Deploy > Manage deployments > edit > Version:
**New version**. This keeps the same URL.

## 5. Connect the app
Put the `/exec` URL and client ID into `config.js` and upload it again.

## 6. Test before the day
On an iPhone and an Android phone, if volunteers use both:
1. Open the address in Safari or Chrome, then Add to Home Screen.
2. Open it from the icon and sign in there.
3. With an account that does NOT have the sheet: check you get the email.
4. Share the sheet with that address as Viewer. Within about a minute the
   open app should load prices.
5. Change a price and tap Refresh.
6. Try flight mode: the saved prices should still work.

If Google sign-in fails in the home screen icon on a phone, use the app in the
browser tab instead and report the problem so it can be fixed.

## Day to day
- **Approve:** open the sheet from the email > Share > add that address as
  **Viewer**. Use Viewer unless they should change prices.
- **Remove:** remove them from Share. Their phone clears the prices at its
  next successful check. A phone that stays offline keeps its saved copy.
- Share with individual email addresses. Google Groups and "Anyone with the
  link" are not recognised by the script.
- **Change prices:** edit the sheet.
- **Auto update:** the app checks when opened, when you return to it, when it
  reconnects, and about every minute while on screen. It waits while an order
  is open, so tap New order when finished. Refresh checks immediately and does
  apply new prices to an open order.
- **Requests:** Refresh or sign-in sends one, at most once per person per 24
  hours (30 emails per day in total). Automatic checks never send email. Check
  spam if one is missing.
- Sign-in lasts 30 days from the last successful check.
- To sign every phone out, delete `SESSION_SECRET` in the script's
  Project Settings > Script properties.
- Totals only: no sales history or payments.
