/*** PDF TEXT — pull the text layer out of a PDF, in the browser ***
 *
 *   SCW.pdfText(file) → Promise<string>
 *
 * Loads pdf.js from the CDN the FIRST time it is called and not before, so
 * a page that never touches a PDF pays nothing for this. The library is
 * ~320 KB and its worker ~1 MB; both are cached by the browser after one
 * use, and the bundle itself stays small.
 *
 * This is text EXTRACTION, not OCR. The documents it is used on
 * (DocuSign-generated Hakimo POs) carry a real text layer, so the
 * characters come out exactly as typed. If a genuinely scanned PDF is ever
 * dropped in, there is no text layer, this resolves to an empty string, and
 * the caller should say so rather than guess — do NOT add an OCR fallback
 * without deciding what a misread digit in a camera count or a fee would
 * cost.
 *
 * Page text is joined with newlines; the PO parser flattens whitespace
 * anyway, so layout fidelity is not relied on.
 *************************************************************************/
(function () {
  'use strict';

  window.SCW = window.SCW || {};

  // Pinned, immutable versions — a floating version would change what the
  // parser sees without any commit here.
  var PDFJS_VERSION = '3.11.174';
  var BASE   = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/' + PDFJS_VERSION + '/';
  var LIB    = BASE + 'pdf.min.js';
  var WORKER = BASE + 'pdf.worker.min.js';

  var loading = null;

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (loading) return loading;

    loading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = LIB;
      s.async = true;
      s.onload = function () {
        if (!window.pdfjsLib) { reject(new Error('pdf.js loaded but exposed nothing')); return; }
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
        } catch (e) { /* worker is optional; pdf.js falls back to the main thread */ }
        resolve(window.pdfjsLib);
      };
      s.onerror = function () {
        loading = null;   // let a later attempt retry rather than stay broken
        reject(new Error('Could not load the PDF reader from the CDN.'));
      };
      document.head.appendChild(s);
    });
    return loading;
  }

  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload  = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('Could not read the file.')); };
      fr.readAsArrayBuffer(file);
    });
  }

  SCW.pdfText = function pdfText(file) {
    if (!file) return Promise.reject(new Error('No file given.'));
    return Promise.all([loadPdfJs(), readAsArrayBuffer(file)]).then(function (both) {
      var pdfjsLib = both[0], buf = both[1];
      return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise.then(function (doc) {
        var pages = [];
        for (var i = 1; i <= doc.numPages; i++) pages.push(i);
        return Promise.all(pages.map(function (n) {
          return doc.getPage(n).then(function (page) {
            return page.getTextContent().then(function (tc) {
              return tc.items.map(function (it) { return it.str; }).join(' ');
            });
          });
        })).then(function (texts) { return texts.join('\n'); });
      });
    });
  };

  // Base64 of the same file, for handing to Make (which holds the Knack
  // key and does the upload). Returns the payload WITHOUT the data: prefix.
  SCW.fileBase64 = function fileBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        var comma = s.indexOf(',');
        resolve(comma > -1 ? s.slice(comma + 1) : s);
      };
      fr.onerror = function () { reject(new Error('Could not read the file.')); };
      fr.readAsDataURL(file);
    });
  };
})();
