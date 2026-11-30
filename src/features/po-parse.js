/*** HAKIMO PO PARSER — text of a reseller PO in, form fields out ***
 *
 * Hakimo's "PURCHASE ORDER FROM RESELLER TO HAKIMO" is a DocuSign-generated
 * PDF with a real text layer, so this is exact extraction, NOT OCR — there
 * is no recognition step and no error rate. `SCW.pdfText()` pulls the text,
 * this turns it into Covered Location Form fields.
 *
 * ⚠️ WHAT THIS DELIBERATELY DOES NOT READ
 * ========================================
 * The PO states SCW's COST — what we pay Hakimo per camera per month, our
 * monthly total, and Hakimo's onboarding fee. Those are NOT parsed, not
 * returned, and not shown anywhere. If they were returned they could be
 * auto-filled, mis-clicked into a client contract, or logged — and a client
 * signing a form that quotes our wholesale cost is a zero-margin deal they
 * would be entitled to hold us to.
 *
 * Every money field on the Covered Location Form is typed by a person who
 * knows what we charge. Do not "helpfully" add cost extraction here.
 *
 * What IS read is the set of facts that are identical on both sides of the
 * deal: who the client is, which location, how many cameras, which service,
 * what hours, when it goes live, how long for.
 *
 * Verified against two real reseller POs — a table SKU and an off-table
 * custom schedule. Their layout is reproduced, with invented parties and
 * invented money, in tests/po-parse/ — see that suite's header for why.
 ********************************************************************/
(function () {
  'use strict';

  window.SCW = window.SCW || {};

  // DocuSign's text layer carries zero-width spaces and wraps mid-sentence,
  // so everything is matched against one flattened line.
  function flatten(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[​-‍﻿]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function grab(t, re) {
    var m = t.match(re);
    return m && m[1] ? m[1].trim().replace(/[.,;]$/, '') : '';
  }

  /**
   * @param  {string} raw  text of the PO PDF
   * @return {object}      { ok, poNumber, fields: {…}, notes: [string] }
   *                       `fields` keys match the Covered Location Form's
   *                       placeholder keys, so they drop straight into the
   *                       modal. Money keys are absent by design.
   */
  function parseHakimoPO(raw) {
    var t = flatten(raw);

    // Only accept the document we mean. A signed agreement, an invoice or
    // somebody's quote would otherwise parse to a confident-looking mess.
    var isPO = /PURCHASE ORDER FROM RESELLER TO HAKIMO/i.test(t) ||
               /PO\s*#:\s*SCW-/i.test(t);
    if (!isPO) {
      return { ok: false, poNumber: '', fields: {}, notes: [
        'This does not look like a Hakimo reseller PO, so nothing was filled in.'
      ] };
    }

    var notes = [];

    // "Remote Guarding, <service and schedule>, on N Monitored Cameras ($…"
    // The tail is cut at the camera count so the cost in parentheses is
    // never carried into the service string.
    var service = grab(t, /Services To Be Purchased:\s*1\.\s*(.+?),\s*on\s+\d[\d,]*\s*Monitored Cameras/i);

    // Everything after the hours heading, up to the signature block.
    var hours = grab(t, /Monitoring Hours for Remote Guarding:\s*(.+?)(?:\s*Hakimo\s*By:|$)/i);

    // Hakimo sometimes leaves an internal note in square brackets on the
    // address — one real PO carried "[SCW to confirm this is the End User
    // site and not only the equipment ship-to]". Keep it out of the
    // contract, but surface it: it is an open question on the PO's face.
    var rawSite = grab(t, /End User'?s Site Address:\s*(.+?)(?:\s*End User'?s|\s*Monitoring Hours|$)/i);
    var bracket = rawSite.match(/\[([^\]]+)\]/);
    if (bracket) notes.push('The PO has an open note on the site address: "' + bracket[1].trim() + '"');
    var site = rawSite.replace(/\s*\[[^\]]*\]\s*/g, ' ').trim().replace(/[.,;]$/, '');

    var fields = {
      client_name:      grab(t, /End User'?s Name:\s*(.+?)(?:\s*End User'?s|$)/i),
      site_address:     site,
      camera_count:     grab(t, /on\s+(\d[\d,]*)\s*Monitored Cameras/i),
      service:          service,
      monitoring_hours: hours,
      target_go_live:   grab(t, /go live by\s+([A-Z][a-z]+\s+\d{1,2},?\s*\d{4})/),
      initial_term:     grab(t, /contract duration:\s*(.+?)(?:\s*Monitoring Hours|\s*Hakimo\s*By:|$)/i)
    };

    // Drop empties so a blank on the PO never overwrites something the
    // page already knew (the site page supplies the company name itself).
    Object.keys(fields).forEach(function (k) { if (!fields[k]) delete fields[k]; });

    var poNumber = grab(t, /PO\s*#:\s*(\S+)/i);

    if (!fields.service)          notes.push('No service line found — enter the Service by hand.');
    if (!fields.monitoring_hours) notes.push('No monitoring hours found — enter them by hand.');

    return { ok: true, poNumber: poNumber, fields: fields, notes: notes };
  }

  SCW.parseHakimoPO = parseHakimoPO;

  // Node can require this file for tests; the browser gets SCW.parseHakimoPO.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseHakimoPO: parseHakimoPO };
  }
})();
