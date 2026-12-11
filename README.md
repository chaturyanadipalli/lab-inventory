# Lab Inventory phone app

The phone app for the lab's QR drawer and shelf labels. The data stays in the LAB_INVENTORY Google Sheet. This page talks to the sheet's Apps Script web app.

- `index.html`: the app (scan labels with the live camera, add/move/remove items, photos, cold items)
- `labels.html`: printable QR labels
- `config.js`: the Apps Script `/exec` link. Change it only if you make a brand new deployment.

Hosted with GitHub Pages so the in-app camera works (Google blocks the camera inside Apps Script pages).
