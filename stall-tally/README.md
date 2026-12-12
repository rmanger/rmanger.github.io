# Stall Tally

A checkout for stalls run by a school, Scouts, Girl Guides or any other
group. Volunteers tap items, see the total and tap **Finish**, which records the
items sold.

**For calculation only.** This app is in no way connected to the taking of
payments. It doesn't take, process or check them, and a recorded sale doesn't
show that anyone has paid.

**Not a replacement for payment systems.** Some payment systems already include a
calculator like this one. Stall Tally isn't intended to replace them at all. It
is only intended for use where no such system is available, at points of sale
that use cash or tokens. The organiser chooses whether prices and totals are
shown in **money or tokens**. The app doesn't issue, hold, redeem or check
tokens.

**The quickest way to use it:** volunteers install the shared app from this
site, and your group uses **its own Google Sheet** for prices, access and
sales. You don't need GitHub, web hosting or a Google sign-in ID.

> **Don't want to rely on this site's owner?**
> [Host your own copy instead](SELF-HOSTING.md).

## Before you choose
With the shared app, you don't share your sheet with the site owner, but you do
need to trust them:
- Their app, on volunteers' phones, handles sign-ins, prices and sales.
  Updates reach every group.
- Their setup page supplies your script. It runs in your Google account with
  access to your sheets and can send email.

Using a Google account **only for the stall**, with no other files or personal
email, limits what could be affected.

Read the shared app's
[Privacy Policy](https://robmanger.au/stall-tally/app/privacy.html) and
[Terms of Service](https://robmanger.au/stall-tally/app/terms.html).

## Set up your group

**Start here: https://robmanger.au/stall-tally/app/setup.html**

The setup page builds your script and walks you through each step. You need a
computer and a Google account. A personal Gmail account is likely simplest, as
accounts managed by an organisation may block the access the app needs.

1. **Sheet:** create a blank Google Sheet. Its name becomes the app heading.
   Leave General access on **Restricted**.
2. **Script:** on the setup page, enter your sheet's address and your email,
   **choose money or tokens**, then copy your script into a new project at
   script.google.com. Don't create it from the sheet's Extensions menu.
3. **Prepare:** run `setup` and approve access. It adds `Prices` (with example
   items), `Sales` and `Dashboard` tabs.
4. **Deploy:** deploy as a **Web app**, executing as **Me**, with access
   **Anyone**. The script only gives prices to you and people your sheet is
   shared with.
5. **Connect:** paste the `/exec` address into the setup page. Add the line it
   gives you to your script, run `setup` again (this adds a `Group link` tab
   with a QR code of your link), publish a **New version**, and check the
   connection.
6. **Share:** copy your group's link and print your QR poster, or show the
   QR code on your sheet's `Group link` tab.
7. **Test:** do the phone tests on the setup page before inviting volunteers.

Your prices go on the `Prices` tab, one item per row, in dollars or whole
tokens. To change between money and tokens later, follow the steps on the setup
page. Do it between events. Prices aren't converted.

## For volunteers
Use the link or QR code **from your own stall organiser**, and do this before the
day.
- **Android:** open it in Chrome, then **Install app** (or ⋮ > Add to Home
  screen).
- **Scan a code:** if someone shows you the QR code, scan it with your camera.
- **iPhone:** open it in Safari, tap the cog icon at the top right and choose
  **Copy group link**, then Share >
  **Add to Home Screen**. Open the new icon, paste the link and tap Connect.

Open **Stall Tally** and sign in with Google. If you don't have access yet, your
organiser is emailed a request. Once they share the sheet with you, prices load
while the app is open. Before the day, check it shows **Ready for offline use**
under the heading.

## At the stall
- Tap items, then **Finish** once paid. **Clear** doesn't count the order.
- Each sale can have up to 20 of each item. At the limit, the count shows **max**.
- **Finished too early?** Tap **Previous orders**, then **Edit**, on the phone
  that took the order. The sheet keeps the earlier record and adds the edit,
  marked `Yes` under `edit`, with the order it changes under `edit of order`.
  Only the difference is added, so totals stay correct. If your script was set
  up before editing was added, update it first (see the setup page).
- Collect and check money or tokens separately from the app.
- Price changes arrive automatically on open, signed-in phones that are online.
  New prices received during an order apply once it's finished or cleared.
- With no reception, sales are saved on the phone. **Before packing up, open
  the app online on every phone until nothing is waiting to send** (it shows
  **All sales sent**). Clearing browser data or removing the app can lose unsent
  sales.
- Under the total, the app shows sales waiting to send, when sales last reached
  the sheet, and **No connection** if the phone is offline or its last try
  failed. It also asks the browser not to clear saved data by itself. The
  browser may refuse, and some ask you first.

## Group link tab
The `Group link` tab in your sheet shows your group's link as a QR code, so you can
share it on the day from your phone or screen without printing a poster. Volunteers
scan it with their camera. The code is drawn in the sheet itself, so the link isn't
sent to any other service. The app's menu also has **Show QR code to share**. Anyone
who opens the link still has to sign in, and only people the sheet is shared with
can see prices. It is made when you run `setup` after adding `WEB_APP_URL`.

## Sales dashboard
The `Dashboard` tab in your sheet shows total sales, items sold and orders
finished, with charts of the total over time and each item's quantity and sales.
It follows the `Sales` tab, so it doesn't include sales still waiting on phones.
Anyone the sheet is shared with can see it. If your script was set up before the
dashboard was added, update it (see **Script updates** on the setup page). The app tells
volunteers when a group's script is out of date, and the setup page's connection check
tells organisers.

The [setup page](https://robmanger.au/stall-tally/app/setup.html) also
covers approving and removing volunteers, sales records, starting a new event
and fixing problems.

## Licence
Stall Tally is open source under the [MIT License](LICENSE). The QR code library
`app/qrcode.js`, by Kazuhiko Arase, has [its own MIT License](app/qrcode-LICENSE.txt).

## Which guide?

| You want to | Read |
|---|---|
| Use the shared app with your own sheet (default) | This page |
| Host the app yourself, or maintain this site | [SELF-HOSTING.md](SELF-HOSTING.md) |
