/* Reads QR codes and barcodes off the main thread, so the camera picture and the app never freeze while it works. */
importScripts('zxing-reader.js');
const ready = self.ZXingWASM.prepareZXingModule({
  overrides: { locateFile: (f, pre) => (/\.wasm$/.test(f) ? new URL('zxing_reader.wasm', self.location.href).href : pre + f) },
  fireImmediately: true
});
self.onmessage = async e => {
  const { id, img, opts } = e.data;
  try {
    await ready;
    const r = img ? await self.ZXingWASM.readBarcodes(img, opts) : [];
    const ok = r.find(x => x.isValid && x.text);
    self.postMessage({ id, text: ok ? ok.text : null, format: ok ? ok.format : null });
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
