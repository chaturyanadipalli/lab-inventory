# Lab Inventory phone app

The phone app for the lab's QR drawer and shelf labels. The data stays in the LAB_INVENTORY Google Sheet; this page talks to the sheet's Apps Script web app.

## How it is built (v4)

- Opens instantly from the copy saved on the phone, then refreshes in the background (only downloads anything if the sheet changed).
- Every tap (took one, +/−, move, remove, add, audit) shows on screen at once and saves in the background, with Undo.
  With no signal, changes wait on the phone and save by themselves when the signal is back. Each change carries an id, so a retry is never saved twice.
- Plain JavaScript modules, no build step:
  - `app/store.js` the data: saved copy, background refresh, changes waiting to save
  - `app/api.js` talks to Apps Script
  - `app/ui.js` screens, back button, sheets, toasts
  - `app/camera.js` photos, drawer-label QR scanning, product barcodes
  - `app/views/*.js` one file per area: home, places (map), loc (a drawer), lens, add, audit, more
- `labels.html`: printable 1.5 × 1.5 in QR labels with permanent 3-character codes
- `config.js`: the Apps Script `/exec` link. Change it only if you make a brand new deployment.
- `404.html`: a label address like `/K7Q` that the host doesn't know opens the app at that drawer.

Printed labels hold only `lab.m8.ink/` + a permanent code, so the app can be rebuilt or moved without reprinting.
