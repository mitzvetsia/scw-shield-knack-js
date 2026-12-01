/*** ESIGNATURES CONTRACTS — Remote Guarding MSA + Covered Location Form ***
 *
 * Puts the contract state for a Remote Guarding record on the record's own
 * page, and gives staff one button to create the missing document.
 *
 * Per level (see LEVELS below) the strip renders one of:
 *   · contract id on record  → "Open in eSignatures" (new tab)
 *   · signed file on record  → "Signed PDF" (new tab)
 *   · neither                → "Create …" button
 * and, when the record is a Hakimo account with no agreement on file, a
 * loud banner above the buttons.
 *
 * "Create …" opens a modal pre-filled from whatever the page already
 * knows; anything the page does not know is a blank the user fills. On
 * submit it POSTs to the level's Make webhook (Make holds the eSignatures
 * API key — never this bundle) and waits for Make's response before
 * closing. Make writes the contract id back to Knack; the view re-renders
 * so the strip flips to "Open in eSignatures".
 *
 * ── BUILDER DEPENDENCY ───────────────────────────────────────────────
 * This feature reads its state out of the rendered details view. The
 * fields below MUST be present on that view or the strip cannot tell
 * what exists and renders its "fields missing" notice instead:
 *
 *   view_511 (scene_187, object_26) needs: field_600, field_601, field_333
 *   the site details view            needs: its Contract ID / Signed CLF /
 *                                           field_334 equivalents
 *
 * They can be positioned anywhere on the view — the strip hides the raw
 * rows itself (HIDE_SOURCE_ROWS). Reading them from the DOM is deliberate:
 * it keeps the live Knack REST API key out of the browser, per Known
 * Issue #17.
 *
 * SITE LEVEL (clf) is wired but DISABLED — its view id and field keys are
 * not known yet. Fill in the `clf` entry and flip `enabled: true`.
 ***************************************************************************/
(function () {
  'use strict';

  var NS  = '.scwEsigContracts';
  var TAG = '[scw-esig-contracts]';
  var STYLE_ID = 'scw-esig-contracts-css';

  // Loud banner copy. Reworded here, not in the logic.
  var WARN_HEAD = 'HEY — GET THIS SIGNED.';

  // Inline SVGs — no icon font dependency, inherits currentColor.
  var SVG_OPEN = '<svg class="scw-esig__warn-bang" viewBox="0 0 24 24" width="17" height="17" ' +
                 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
                 'stroke-linejoin="round">';
  var ICON_WARN = SVG_OPEN +
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>' +
    '<line x1="12" y1="9" x2="12" y2="13"></line>' +
    '<line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
  var ICON_EXTERNAL =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>' +
    '<polyline points="15 3 21 3 21 9"></polyline>' +
    '<line x1="10" y1="14" x2="21" y2="3"></line></svg>';
  var ICON_DOC =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>' +
    '<polyline points="14 2 14 8 20 8"></polyline></svg>';
  var ICON_PLUS =
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<line x1="12" y1="5" x2="12" y2="19"></line>' +
    '<line x1="5" y1="12" x2="19" y2="12"></line></svg>';

  var LEVELS = {
    msa: {
      enabled:   true,
      kind:      'msa',
      label:     'Master Agreement',
      viewId:    'view_511',          // scene_187 · View Company Details
      object:    'object_26',
      F_ID:      'field_600',         // MSA ID (eSignatures contract guid)
      F_FILE:    'field_601',         // Signed MSA (file)
      F_TYPE:    'field_333',         // Monitoring Type
      F_NAME:    'field_208',         // Company Name
      templateKey: 'ESIG_TEMPLATE_MSA',
      webhookKey:  'MAKE_ESIG_MSA_WEBHOOK',
      createLabel: 'Create MSA',
      openLabel:   'Open MSA in eSignatures',
      fileLabel:   'Signed MSA (PDF)',
      warnBody:    'This is a Hakimo account with no master agreement on ' +
                   'file. No site can go live until it is signed.',
      // Modal fields → eSignatures placeholder keys on the MSA template.
      // `from` names a field on the view to pre-fill from; null = blank.
      modal: [
        { key: 'client_name',           label: 'Client legal name',  from: 'field_208', required: true },
        { key: 'client_address',        label: 'Client address',     from: null,        required: true,
          hint: 'Street, city, state, ZIP — goes in the preamble.' },
        { key: 'client_notice_address', label: 'Notice address',     from: null,        required: true,
          hint: 'Section 9.6. Same as above is fine.', sameAs: 'client_address' }
      ]
    },

    // The same master agreement, shown on the SITE page. view_575 renders
    // the company block there, raw: a bare contract GUID and a 130-character
    // signed-PDF filename, neither of which means anything to read.
    //
    // Read-only on purpose. Knack's model id for this view is the connected
    // company record, but this bundle cannot prove that from the page, and
    // a Create button that wrote field_600 onto the SITE record would put
    // the master agreement's id on the wrong object. Sending stays on the
    // company page, where the client address fields are also available.
    msaOnSite: {
      enabled:   true,
      kind:      'msa-ref',
      label:     'Master Agreement',
      viewId:    'view_575',          // scene_189 · company block on a site
      F_ID:      'field_600',
      F_FILE:    'field_601',
      F_TYPE:    '',                  // Monitoring Type is not on this scene
      F_NAME:    'field_208',
      readOnly:  true,
      openLabel: 'Open MSA in eSignatures',
      fileLabel: 'Signed MSA (PDF)',
      // No banner here, deliberately. The company page warns about a
      // missing master only for Hakimo accounts, and Monitoring Type is not
      // on this scene, so this view cannot apply that rule — warning on
      // every record instead would shout on every Global Guardian site and
      // teach people to scroll past the warning that does matter. The red
      // "Not signed" pill and the note below carry it without a banner.
      missingNote: 'Not signed — send it from the company page.',
      modal: []
    },

    clf: {
      enabled:   true,
      kind:      'clf',
      label:     'Covered Location Form',
      viewId:    'view_514',          // scene_189 · Site details (object_27)
      object:    'object_27',
      F_ID:      'field_604',         // Covered Location Form ID
      F_FILE:    'field_605',         // Signed Covered Location Form
      // Monitoring Type is not rendered on the site page, and the rule is
      // "every site needs a form" regardless of who monitors it — so the
      // warning is driven by the form being missing, not by Hakimo.
      F_TYPE:    '',
      F_NAME:    'field_209',         // Site Name
      warnWhen:  'missing',
      templateKey: 'ESIG_TEMPLATE_CLF',
      webhookKey:  'MAKE_ESIG_CLF_WEBHOOK',
      createLabel: 'Send Covered Location Form',
      openLabel:   'Open form in eSignatures',
      fileLabel:   'Signed form (PDF)',
      poImport:    true,          // the modal offers the Hakimo PO drop zone
      warnHead:    'NO COVERED LOCATION FORM.',
      warnBody:    'This site is not under contract until one is signed. ' +
                   'Every site needs its own, including sites for a client ' +
                   'who has already signed the master agreement.',
      // The site page carries the PoC block, so the signer is already known.
      signerFrom: { name: 'view_592:field_238', email: 'view_592:field_241' },
      armingView: 'view_555',
      modal: [
        { key: 'client_name',               label: 'Client legal name',   from: 'view_575:field_208', required: true },
        { key: 'site_address',              label: 'Covered Location',    from: 'field_210',          required: true,
          hint: 'The address being monitored, not an equipment ship-to.' },
        // Prefilled from the number of Camera Monitoring Information
        // records on this page, and checked against it live as it is
        // edited. Both sides are integers, so a mismatch here is a fact
        // worth asserting — unlike the monitoring hours.
        { key: 'camera_count',              label: 'Monitored cameras',   from: null,                 required: true,
          countFrom: 'view_536', panel: 'cameras',
          hint: 'Each enabled video stream counts as one. A multi-sensor ' +
                'device counts once per imager; a PTZ counts once.' },
        // One field carrying the SKU as the Hakimo PO words it, free text
        // rather than a dropdown: the standard table has four rows, but a
        // custom schedule is quoted off-table (seen on a real PO:
        // "custom schedule ... $55"), so the list cannot be closed.
        { key: 'service',                   label: 'Service',             from: null,                 required: true,
          hint: 'Copy from the Hakimo PO. Standard: Remote Guarding, exterior cameras, 12/7 or 24/7; ' +
                'High Traffic / Multifamily (SCAN), 12/7 or 24/7. A custom schedule is quoted off-table.' },
        // The site's configured arming schedule is shown under this field,
        // read off view_555 on this same page, so whoever is sending can
        // compare it with the PO. It is NOT compared automatically and NOT
        // copied in — see arming-schedule.js for why.
        { key: 'monitoring_hours',          label: 'Monitoring hours',    from: null,                 required: true,
          hint: 'Clock hours and time zone, e.g. 7am-7pm daily, Eastern.',
          panel: 'arming' },
        { key: 'target_go_live',            label: 'Target Go-Live Date', from: null,                 required: true },
        { key: 'onboarding_fee',            label: 'Onboarding fee',      from: null,                 required: true,
          hint: '$1,400 for a standard site; a site-specific quote may differ.' },
        { key: 'monitoring_fee_per_camera', label: 'Fee per camera / mo', from: null,                 required: true },
        // Not typed and not taken from the page: the Covered Location Form
        // prints the camera count, the per-camera fee and the monthly total
        // in the same table, so a total that does not multiply out is an
        // inconsistency the client reads before we do.
        { key: 'monthly_total',             label: 'Monthly total',       from: null,                 required: true,
          computeFrom: ['camera_count', 'monitoring_fee_per_camera'],
          pageFrom: 'field_203', panel: 'total', readOnly: true,
          hint: 'Calculated from the monitored cameras and the fee per camera.' },
        { key: 'initial_term',              label: 'Initial term',        from: null,                 required: true,
          def: '12 months' },
        { key: 'billing_interval',          label: 'Billing interval',    from: null,                 required: true,
          def: 'Monthly, in advance' },
        { key: 'replacement_cap',           label: 'Replacement cap',     from: null,                 required: true,
          def: '$1,400', hint: 'Section 3.4 of the Contract.' }
      ]
    }
  };

  var HAKIMO = 'hakimo';
  var HIDE_SOURCE_ROWS = true;

  /* ── helpers ────────────────────────────────────────────────────── */

  var esc = SCW.esc;

  // A field can render MORE THAN ONCE on one view. In label-top mode
  // (view_514) Knack emits `.kn-label-top.field_X` holding only the label,
  // then a separate `.field_X` holding the value — so taking the first
  // match finds a cell with no body in it. Collect them all.
  function detailCells(view, fieldKey) {
    if (!view || !fieldKey) return [];
    return [].slice.call(
      view.querySelectorAll('.kn-detail.' + fieldKey + ', .' + fieldKey)
    );
  }

  function hasField(view, fieldKey) {
    return detailCells(view, fieldKey).length > 0;
  }

  function detailBody(view, fieldKey) {
    var cells = detailCells(view, fieldKey);
    for (var i = 0; i < cells.length; i++) {
      var body = cells[i].querySelector('.kn-detail-body');
      if (body) return body;
    }
    return null;
  }

  // Multi-line values (a site address) are <br>-separated in the DOM, and
  // textContent would run them together — "100 Example Parkway6th Floor".
  function bodyText(body) {
    if (!body) return '';
    var out = '';
    (function walk(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c.nodeType === 3) out += c.nodeValue;
        else if (c.nodeName === 'BR') out += ', ';
        else walk(c);
      }
    })(body);
    return out.replace(/\s+/g, ' ')
              .replace(/\s*,\s*/g, ', ')
              .replace(/^[,\s]+|[,\s]+$/g, '')
              .trim();
  }

  function readDetail(view, fieldKey) {
    return bodyText(detailBody(view, fieldKey));
  }

  // A field spec is either "field_210" (the level's own view) or
  // "view_575:field_208" (another view on the same scene — the site page
  // carries the company name, the PoC and the site record side by side).
  function readSpec(ownView, spec) {
    if (!spec) return '';
    var parts = String(spec).split(':');
    if (parts.length < 2) return readDetail(ownView, parts[0]);
    var other = document.getElementById(parts[0]);
    return other ? readDetail(other, parts[1]) : '';
  }

  // File fields render as an <a href> to the stored asset.
  function readDetailHref(view, fieldKey) {
    var body = detailBody(view, fieldKey);
    var a = body && body.querySelector('a[href]');
    return a ? a.getAttribute('href') : '';
  }

  function recordId(viewId) {
    try {
      var v = window.Knack && Knack.views && Knack.views[viewId];
      if (v && v.model && v.model.id) return v.model.id;
    } catch (e) { /* ignore */ }
    // Fall back to the last 24-hex segment of the URL (Knack puts the
    // record id in the scene path on a details page).
    var m = (location.hash || location.pathname).match(/([a-f0-9]{24})(?!.*[a-f0-9]{24})/);
    return m ? m[1] : '';
  }

  function cfg(key) {
    return (window.SCW && SCW.CONFIG && SCW.CONFIG[key]) || '';
  }

  function configured(url) {
    return !!url && !/PLACEHOLDER/i.test(url);
  }

  /* ── css ────────────────────────────────────────────────────────── */

  function injectCss() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = [
      '.scw-esig { margin: 14px 0 18px; max-width: 760px;',
      '  font: 13px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }',
      // ── warning ──
      '.scw-esig__warn { display: flex; gap: 11px; align-items: flex-start;',
      '  background: #fff1f2; border: 1px solid #fecdd3; border-left: 4px solid #e11d48;',
      '  border-radius: 7px; padding: 11px 14px; margin-bottom: 10px; }',
      '.scw-esig__warn-bang { flex: none; width: 17px; height: 17px; margin-top: 1px; color: #e11d48; }',
      '.scw-esig__warn-head { font-size: 13px; font-weight: 700; color: #9f1239;',
      '  letter-spacing: .02em; margin-bottom: 2px; }',
      '.scw-esig__warn-body { color: #9f1239; font-size: 12.5px; opacity: .85; }',
      // ── card ──
      '.scw-esig__card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;',
      '  overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04); }',
      '.scw-esig__head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap;',
      '  padding: 9px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }',
      '.scw-esig__title { font-size: 11px; font-weight: 700; letter-spacing: .07em;',
      '  text-transform: uppercase; color: #475569; }',
      '.scw-esig__spacer { flex: 1 1 auto; }',
      // status pill
      '.scw-esig__pill { display: inline-flex; align-items: center; gap: 6px;',
      '  padding: 3px 9px 3px 7px; border-radius: 999px; font-size: 11.5px; font-weight: 600;',
      '  border: 1px solid transparent; white-space: nowrap; }',
      '.scw-esig__dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }',
      '.scw-esig__pill--missing { background: #fff1f2; color: #be123c; border-color: #fecdd3; }',
      '.scw-esig__pill--pending { background: #fffbeb; color: #b45309; border-color: #fde68a; }',
      '.scw-esig__pill--signed  { background: #f0fdf4; color: #15803d; border-color: #bbf7d0; }',
      // monitoring-type chip
      '.scw-esig__chip { display: inline-flex; align-items: center; padding: 3px 9px;',
      '  border-radius: 999px; font-size: 11.5px; font-weight: 600; color: #334155;',
      '  background: #eef2f6; border: 1px solid #e2e8f0; white-space: nowrap; }',
      // body + buttons
      '.scw-esig__body { display: flex; gap: 8px; align-items: center; flex-wrap: wrap;',
      '  padding: 11px 14px; }',
      '.scw-esig__btn { display: inline-flex; align-items: center; gap: 7px;',
      '  padding: 7px 14px; border-radius: 6px; border: 1px solid #0f4c75;',
      '  background: #0f4c75; color: #fff !important; font-weight: 600;',
      '  font-size: 12.5px; line-height: 1.2; cursor: pointer;',
      '  text-decoration: none !important; transition: background .12s ease; }',
      '.scw-esig__btn:hover { background: #0d3f61; color: #fff !important; }',
      '.scw-esig__btn:focus-visible { outline: 2px solid #0f4c75; outline-offset: 2px; }',
      '.scw-esig__btn--ghost { background: #fff; color: #0f4c75 !important; }',
      '.scw-esig__btn--ghost:hover { background: #eff6ff; color: #0f4c75 !important; }',
      '.scw-esig__btn svg { flex: none; }',
      '.scw-esig__note { color: #64748b; font-size: 12px; }',
      '.scw-esig__miss { background: #fffbeb; border: 1px solid #fde68a;',
      '  border-left: 4px solid #f59e0b; border-radius: 7px; padding: 11px 14px;',
      '  color: #92400e; font-size: 12.5px; }',
      // modal
      '.scw-esig-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.55);',
      '  z-index: 100000; display: flex; align-items: center; justify-content: center; padding: 18px; }',
      '.scw-esig-modal { background: #fff; color: #0f172a; border-radius: 10px; width: 100%;',
      '  max-width: 520px; max-height: 90vh; overflow: auto;',
      '  box-shadow: 0 20px 50px rgba(0,0,0,.35);',
      '  font: 13px/1.45 system-ui, -apple-system, sans-serif; }',
      '.scw-esig-modal__head { padding: 12px 16px; background: #0f4c75; color: #fff;',
      '  font-weight: 700; font-size: 13.5px; position: sticky; top: 0; }',
      '.scw-esig-modal__body { padding: 14px 16px; }',
      '.scw-esig-modal__intro { margin: 0 0 12px; color: #475569; font-size: 12.5px; }',
      '.scw-esig-f { margin-bottom: 11px; }',
      '.scw-esig-f__lab { display: block; font-weight: 600; font-size: 12px;',
      '  color: #334155; margin-bottom: 3px; }',
      '.scw-esig-f__lab span { font-weight: 400; color: #94a3b8; }',
      '.scw-esig-f input { width: 100%; box-sizing: border-box; padding: 7px 9px;',
      '  border: 1px solid #cbd5e1; border-radius: 5px; font-size: 13px; }',
      '.scw-esig-f input:focus { outline: none; border-color: #0f4c75;',
      '  box-shadow: 0 0 0 2px rgba(15,76,117,.15); }',
      '.scw-esig-f__hint { color: #64748b; font-size: 11.5px; margin-top: 3px; }',
      '.scw-esig-f--prefilled input { background: #f8fafc; }',
      '.scw-esig-modal__sub { margin: 16px 0 8px; font-weight: 700; font-size: 12px;',
      '  text-transform: uppercase; letter-spacing: .4px; color: #475569;',
      '  border-top: 1px solid #e2e8f0; padding-top: 12px; }',
      // PO drop zone
      '.scw-esig-po { margin: 0 0 14px; }',
      '.scw-esig-po__zone { display: flex; gap: 10px; align-items: center;',
      '  padding: 12px 14px; border: 1.5px dashed #cbd5e1; border-radius: 7px;',
      '  background: #f8fafc; color: #475569; font-size: 12.5px; cursor: pointer;',
      '  transition: border-color .12s ease, background .12s ease; }',
      '.scw-esig-po__zone:hover, .scw-esig-po__zone:focus-visible,',
      '.scw-esig-po--over .scw-esig-po__zone { border-color: #0f4c75;',
      '  background: #eff6ff; outline: none; }',
      '.scw-esig-po__zone strong { color: #0f172a; }',
      '.scw-esig-po__zone svg { flex: none; color: #64748b; }',
      '.scw-esig-po__msg { margin-top: 8px; font-size: 12px; padding: 8px 10px;',
      '  border-radius: 6px; }',
      '.scw-esig-po__msg--ok { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }',
      '.scw-esig-po__msg--warn { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }',
      '.scw-esig-po__msg--err { background: #fff1f2; color: #be123c; border: 1px solid #fecdd3; }',
      '.scw-esig-po__msg ul { margin: 6px 0 0; padding-left: 18px; }',
      '.scw-esig-modal__err { color: #b91c1c; font-weight: 600; margin: 8px 0 0; }',
      '.scw-esig-modal__status { color: #0f4c75; font-weight: 600; margin: 8px 0 0; }',
      '.scw-esig-modal__foot { display: flex; justify-content: flex-end; gap: 8px;',
      '  padding: 12px 16px; border-top: 1px solid #e2e8f0; background: #f8fafc; }',
      '.scw-esig-modal__foot button { padding: 7px 16px; border-radius: 6px;',
      '  font-weight: 600; font-size: 12.5px; cursor: pointer; }',
      '.scw-esig-cancel { background: #fff; border: 1px solid #cbd5e1; color: #334155; }',
      '.scw-esig-ok { background: #0f4c75; border: 1px solid #0f4c75; color: #fff; }',
      '.scw-esig-ok[disabled] { opacity: .55; cursor: default; }',

      /* arming schedule reference panel */
      '.scw-esig-arm { margin-top: 7px; border: 1px solid #e2e8f0; border-radius: 6px;',
      '  background: #f8fafc; padding: 8px 10px; font-size: 11.5px; color: #334155; }',
      '.scw-esig-arm--none { color: #64748b; font-style: italic; }',
      '.scw-esig-arm__head { font-weight: 600; font-size: 11px; letter-spacing: .03em;',
      '  text-transform: uppercase; color: #475569; margin-bottom: 5px; }',
      '.scw-esig-arm__list { list-style: none; margin: 0 0 2px; padding: 0; }',
      '.scw-esig-arm__list li { display: flex; gap: 8px; padding: 1.5px 0; align-items: baseline; }',
      '.scw-esig-arm__day { flex: 0 0 150px; color: #0f172a; }',
      '.scw-esig-arm__when { font-variant-numeric: tabular-nums; }',
      '.scw-esig-arm__note { color: #64748b; }',
      '.scw-esig-arm__warn { margin-top: 6px; padding: 5px 7px; border-radius: 4px;',
      '  background: #fef3c7; color: #92400e; font-weight: 500; }',
      '.scw-esig-arm__foot { margin-top: 6px; color: #64748b; }',

      /* camera record count — a verdict, not a note */
      '.scw-esig-cam { margin-top: 8px; border: 1px solid #e2e8f0; border-left-width: 4px;',
      '  border-radius: 6px; background: #f8fafc; padding: 9px 11px; font-size: 12px; }',
      '.scw-esig-cam__row { display: flex; gap: 8px; align-items: flex-start; }',
      '.scw-esig-cam__mark:not(:empty) { flex: 0 0 18px; height: 18px; border-radius: 50%;',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  font-weight: 700; font-size: 12px; line-height: 1; color: #fff; }',
      '.scw-esig-cam__msg { color: #334155; }',
      '.scw-esig-cam__nums { display: flex; gap: 18px; margin-top: 7px;',
      '  padding-top: 7px; border-top: 1px solid #e8edf3; color: #64748b; font-size: 11.5px; }',
      '.scw-esig-cam__nums b { font-size: 15px; font-variant-numeric: tabular-nums;',
      '  color: #0f172a; margin-right: 3px; }',
      /* agrees */
      '.scw-esig-cam--ok { border-color: #bbf7d0; border-left-color: #16a34a; background: #f0fdf4; }',
      '.scw-esig-cam--ok .scw-esig-cam__mark { background: #16a34a; }',
      '.scw-esig-cam--ok .scw-esig-cam__msg { color: #166534; font-weight: 500; }',
      /* disagrees */
      '.scw-esig-cam--bad { border-color: #fecaca; border-left-color: #dc2626; background: #fef2f2; }',
      '.scw-esig-cam--bad .scw-esig-cam__mark { background: #dc2626; }',
      '.scw-esig-cam--bad .scw-esig-cam__msg { color: #991b1b; font-weight: 600; }',
      '.scw-esig-cam--bad .scw-esig-cam__nums { border-top-color: #fcd9d9; }',
      '.scw-esig-cam--bad .scw-esig-cam__nums b { color: #991b1b; }',

      /* calculated monthly total */
      '.scw-esig-f input[readonly] { background: #f1f5f9; color: #0f172a;',
      '  font-weight: 600; cursor: default; }',
      '.scw-esig-sum { margin-top: 5px; font-size: 11.5px; color: #475569; }',
      '.scw-esig-sum__calc { font-variant-numeric: tabular-nums; }',
      '.scw-esig-sum__note:not(:empty) { display: block; margin-top: 5px;',
      '  padding: 6px 8px; border-radius: 4px; background: #fef3c7;',
      '  color: #92400e; font-weight: 500; }'
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ── modal ──────────────────────────────────────────────────────── */

  // Writing .value from script fires NO event, so anything listening for
  // 'input' keeps showing a verdict for a value the field no longer holds.
  // That is how the camera panel came to sit on a green "Matches" while the
  // PO import had just put a different number in the box — a false
  // confirmation, which is worse than no check at all. Any script write to
  // a field the user can also edit goes through here.
  //
  // Not used by the address mirror: dispatching on its target would set that
  // field's own dirty flag and stop it mirroring.
  function setValue(el, v) {
    el.value = v;
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {
      // Very old engines: fall back to the legacy constructor.
      var ev = document.createEvent('Event');
      ev.initEvent('input', true, false);
      el.dispatchEvent(ev);
    }
  }

  // "$1,320.00" / "1320" / "$135.50" → a number. Null when there is no
  // number in there at all, so a blank field is not read as zero.
  function money(s) {
    var t = String(s == null ? '' : s).replace(/[^0-9.]/g, '');
    if (!t) return null;
    var n = parseFloat(t);
    return isNaN(n) ? null : n;
  }

  function fmtMoney(n) {
    var parts = n.toFixed(2).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return '$' + parts.join('.');
  }

  // Monthly total = monitored cameras × fee per camera. Recomputed whenever
  // either input changes, including when the PO import writes them.
  //
  // The page's own monthly subscription figure is NOT used as the value. It
  // can include anything else the site is billed for, so it is shown as a
  // cross-check when it differs rather than quietly becoming the contract's
  // monthly total.
  function wireMonthlyTotal(backdrop, level, state) {
    var field = null;
    level.modal.forEach(function (f) { if (f.panel === 'total') field = f; });
    if (!field || !field.computeFrom) return;

    var out = backdrop.querySelector('[data-k="' + field.key + '"]');
    var box = backdrop.querySelector('.scw-esig-sum');
    if (!out || !box) return;

    var calc = box.querySelector('.scw-esig-sum__calc');
    var note = box.querySelector('.scw-esig-sum__note');
    var srcs = field.computeFrom.map(function (k) {
      return backdrop.querySelector('[data-k="' + k + '"]');
    });
    if (srcs.some(function (el) { return !el; })) return;

    var onPage = money((state.pageValues || {})[field.key]);

    function recompute() {
      var count = parseInt(String(srcs[0].value).replace(/[^\d]/g, ''), 10);
      var rate  = money(srcs[1].value);
      box.classList.remove('scw-esig-sum--diff');
      note.textContent = '';

      if (isNaN(count) || count <= 0 || rate === null) {
        out.value = '';
        calc.textContent = 'Enter the monitored cameras and the fee per ' +
                           'camera and this fills in.';
        return;
      }

      var total = count * rate;
      out.value = fmtMoney(total);
      calc.textContent = count + ' × ' + fmtMoney(rate) + ' = ' +
                         fmtMoney(total) + ' per month';

      // Only worth raising when the page has a figure and it differs.
      if (onPage !== null && Math.abs(onPage - total) >= 0.005) {
        box.classList.add('scw-esig-sum--diff');
        note.textContent = 'The subscription on this page is ' +
          fmtMoney(onPage) + '. If that is what this site should be billed, ' +
          'the camera count or the per-camera fee is wrong.';
      }
    }

    srcs.forEach(function (el) { el.addEventListener('input', recompute); });
    recompute();
  }

  // The camera-record count on this page, and whether what is typed agrees
  // with it. Rendered under Monitored cameras and refreshed as it is typed.
  function cameraPanelHtml(f) {
    if (typeof SCW.countRecords !== 'function' || !f.countFrom) return '';
    var c = SCW.countRecords(f.countFrom);
    if (!c.ok) return '';
    if (!c.exact) {
      return '<div class="scw-esig-cam" data-count="">' +
               '<div class="scw-esig-cam__row">' +
                 '<span class="scw-esig-cam__mark">?</span>' +
                 '<span class="scw-esig-cam__msg">At least ' + c.shown +
                   ' camera records on this page; the total is not shown, ' +
                   'so this was not checked.</span>' +
               '</div>' +
             '</div>';
    }
    return '<div class="scw-esig-cam" data-count="' + c.total + '">' +
             '<div class="scw-esig-cam__row">' +
               '<span class="scw-esig-cam__mark"></span>' +
               '<span class="scw-esig-cam__msg"></span>' +
             '</div>' +
             '<div class="scw-esig-cam__nums">' +
               '<span><b class="scw-esig-cam__form">—</b> on the form</span>' +
               '<span><b>' + c.total + '</b> camera record' +
                 (c.total === 1 ? '' : 's') + ' on this page</span>' +
             '</div>' +
           '</div>';
  }

  // Compares the typed camera count with the records on the page. Silent
  // when they agree or when the field is empty; both sides are integers, so
  // a disagreement is stated plainly.
  function wireCameraCheck(backdrop, level) {
    var panel = backdrop.querySelector('.scw-esig-cam');
    if (!panel) return;
    var onPage = parseInt(panel.getAttribute('data-count'), 10);
    if (isNaN(onPage)) return;

    var field = null;
    level.modal.forEach(function (f) {
      if (f.panel === 'cameras') field = f;
    });
    var input = field && backdrop.querySelector('[data-k="' + field.key + '"]');
    if (!input) return;

    var mark = panel.querySelector('.scw-esig-cam__mark');
    var msg  = panel.querySelector('.scw-esig-cam__msg');
    var onForm = panel.querySelector('.scw-esig-cam__form');

    function check() {
      var raw = input.value.trim();
      var typed = parseInt(raw.replace(/[^\d]/g, ''), 10);
      panel.classList.remove('scw-esig-cam--ok', 'scw-esig-cam--bad');

      if (!raw || isNaN(typed)) {
        onForm.textContent = '—';
        mark.textContent = '';
        msg.textContent = 'Enter the number of cameras this site is ' +
                          'contracted for.';
        return;
      }

      onForm.textContent = String(typed);

      if (typed === onPage) {
        panel.classList.add('scw-esig-cam--ok');
        mark.textContent = '✓';
        msg.textContent = 'Matches the camera records on this page.';
        return;
      }

      panel.classList.add('scw-esig-cam--bad');
      mark.textContent = '!';
      var diff = typed - onPage;
      msg.textContent = 'Does not match the page — the form is ' +
        Math.abs(diff) + ' camera' + (Math.abs(diff) === 1 ? '' : 's') +
        (diff > 0 ? ' over' : ' under') +
        '. The contract bills per camera, so check which is right before sending.';
    }
    input.addEventListener('input', check);
    check();
  }

  function openModal(level, state) {
    injectCss();

    var sig = state.signer || { name: '', email: '' };

    var rows = level.modal.map(function (f) {
      var pre = state.prefill[f.key] || '';
      return '<div class="scw-esig-f' + (pre ? ' scw-esig-f--prefilled' : '') + '">' +
               '<label class="scw-esig-f__lab" for="scw-esig-' + esc(f.key) + '">' +
                 esc(f.label) + (f.required ? '' : ' <span>(optional)</span>') +
               '</label>' +
               '<input id="scw-esig-' + esc(f.key) + '" data-k="' + esc(f.key) + '" ' +
                 'type="text" value="' + esc(pre) + '"' +
                 (f.readOnly ? ' readonly tabindex="-1"' : '') + '>' +
               (f.hint ? '<div class="scw-esig-f__hint">' + esc(f.hint) + '</div>' : '') +
               (f.panel === 'arming' && typeof SCW.armingScheduleHtml === 'function'
                 ? SCW.armingScheduleHtml({ viewId: level.armingView })
                 : '') +
               (f.panel === 'cameras' ? cameraPanelHtml(f) : '') +
               (f.panel === 'total'
                 ? '<div class="scw-esig-sum"><span class="scw-esig-sum__calc"></span>' +
                   '<span class="scw-esig-sum__note"></span></div>'
                 : '') +
             '</div>';
    }).join('');

    var backdrop = document.createElement('div');
    backdrop.className = 'scw-esig-backdrop';
    backdrop.innerHTML =
      '<div class="scw-esig-modal" role="dialog" aria-modal="true">' +
        '<div class="scw-esig-modal__head">' + esc(level.createLabel) + '</div>' +
        '<div class="scw-esig-modal__body">' +
          '<p class="scw-esig-modal__intro">Anything already on this page is ' +
            'filled in. Check it, complete the rest, and it goes straight to ' +
            'the client for signature — SCW is countersigned automatically, ' +
            'so nothing waits on us. Check the details before you send.</p>' +
          (level.poImport
            ? '<div class="scw-esig-po" id="scw-esig-po">' +
                '<input type="file" accept="application/pdf,.pdf" hidden ' +
                  'id="scw-esig-po-file">' +
                '<div class="scw-esig-po__zone" tabindex="0" role="button">' +
                  ICON_DOC +
                  '<span><strong>Drop the Hakimo PO here</strong> to fill in the ' +
                  'site details below, and file it against this record.</span>' +
                '</div>' +
                '<div class="scw-esig-po__msg" hidden></div>' +
              '</div>'
            : '') +
          rows +
          '<div class="scw-esig-modal__sub">Client signer</div>' +
          '<div class="scw-esig-f' + (sig.name ? ' scw-esig-f--prefilled' : '') + '">' +
            '<label class="scw-esig-f__lab" for="scw-esig-signer-name">Signer name</label>' +
            '<input id="scw-esig-signer-name" data-k="__signer_name" type="text" ' +
              'value="' + esc(sig.name) + '">' +
          '</div>' +
          '<div class="scw-esig-f' + (sig.email ? ' scw-esig-f--prefilled' : '') + '">' +
            '<label class="scw-esig-f__lab" for="scw-esig-signer-email">Signer email</label>' +
            '<input id="scw-esig-signer-email" data-k="__signer_email" type="email" ' +
              'value="' + esc(sig.email) + '">' +
          '</div>' +
          '<div class="scw-esig-modal__err" hidden></div>' +
          '<div class="scw-esig-modal__status" hidden></div>' +
        '</div>' +
        '<div class="scw-esig-modal__foot">' +
          '<button type="button" class="scw-esig-cancel">Cancel</button>' +
          '<button type="button" class="scw-esig-ok">Send for signature</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);

    var $err    = backdrop.querySelector('.scw-esig-modal__err');
    var $status = backdrop.querySelector('.scw-esig-modal__status');
    var $ok     = backdrop.querySelector('.scw-esig-ok');

    function close() {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey, true);

    backdrop.querySelector('.scw-esig-cancel').addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });

    // ── Hakimo PO import ──────────────────────────────────────────
    // Fills the site facts and holds the file so the SAME submit that
    // sends the contract also files the PO against the Knack record.
    // It never reads our cost — see po-parse.js.
    var poUpload = null;

    (function wirePoImport() {
      var box = backdrop.querySelector('#scw-esig-po');
      if (!box) return;
      var input = box.querySelector('#scw-esig-po-file');
      var zone  = box.querySelector('.scw-esig-po__zone');
      var msg   = box.querySelector('.scw-esig-po__msg');

      function say(kind, head, items) {
        msg.className = 'scw-esig-po__msg scw-esig-po__msg--' + kind;
        msg.innerHTML = esc(head) +
          (items && items.length
            ? '<ul>' + items.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>'
            : '');
        msg.hidden = false;
      }

      function take(file) {
        if (!file) return;
        if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
          say('err', 'That is not a PDF.');
          return;
        }
        say('warn', 'Reading ' + file.name + '…');

        SCW.pdfText(file).then(function (text) {
          var res = SCW.parseHakimoPO(text);
          if (!res.ok) {
            say('err', res.notes[0] || 'Could not read that as a Hakimo PO.');
            return;
          }

          var filled = [];
          Object.keys(res.fields).forEach(function (k) {
            var el = backdrop.querySelector('[data-k="' + k + '"]');
            if (!el) return;
            setValue(el, res.fields[k]);
            el.parentNode.classList.add('scw-esig-f--prefilled');
            filled.push(k);
          });

          // Held for submit, not uploaded yet — if the send fails there is
          // no orphan PDF on the record.
          SCW.fileBase64(file).then(function (b64) {
            poUpload = {
              filename: file.name,
              mimeType: file.type || 'application/pdf',
              sizeBytes: file.size,
              dataBase64: b64,
              poNumber: res.poNumber
            };
          }).catch(function () { poUpload = null; });

          var head = (res.poNumber ? res.poNumber + ': ' : '') +
                     'filled in ' + filled.length + ' field' + (filled.length === 1 ? '' : 's') +
                     '. Fees are not read from the PO — enter what the client pays.';
          say(res.notes.length ? 'warn' : 'ok', head, res.notes);
        }).catch(function (e) {
          console.warn(TAG, 'PO read failed', e);
          say('err', (e && e.message) || 'Could not read that PDF.');
        });
      }

      zone.addEventListener('click', function () { input.click(); });
      zone.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
      });
      input.addEventListener('change', function () { take(input.files && input.files[0]); });

      ['dragenter', 'dragover'].forEach(function (ev) {
        box.addEventListener(ev, function (e) {
          e.preventDefault(); e.stopPropagation();
          box.classList.add('scw-esig-po--over');
        });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        box.addEventListener(ev, function (e) {
          e.preventDefault(); e.stopPropagation();
          box.classList.remove('scw-esig-po--over');
        });
      });
      box.addEventListener('drop', function (e) {
        take(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
      });
    })();

    wireCameraCheck(backdrop, level);
    wireMonthlyTotal(backdrop, level, state);

    // "Notice address" mirrors the client address until it is edited.
    var mirrorDirty = false;
    level.modal.forEach(function (f) {
      if (!f.sameAs) return;
      var tgt = backdrop.querySelector('[data-k="' + f.key + '"]');
      var src = backdrop.querySelector('[data-k="' + f.sameAs + '"]');
      if (!tgt || !src) return;
      tgt.addEventListener('input', function () { mirrorDirty = true; });
      src.addEventListener('input', function () {
        if (!mirrorDirty && !tgt.value.trim()) return;
        if (!mirrorDirty) tgt.value = src.value;
      });
      src.addEventListener('blur', function () {
        if (!mirrorDirty && !tgt.value.trim()) tgt.value = src.value;
      });
    });

    $ok.addEventListener('click', function () {
      $err.hidden = true;

      var placeholders = {};
      var missing = [];
      level.modal.forEach(function (f) {
        var el = backdrop.querySelector('[data-k="' + f.key + '"]');
        var v  = el ? el.value.trim() : '';
        if (f.required && !v) missing.push(f.label);
        placeholders[f.key] = v;
      });

      var signer = {
        name:  (backdrop.querySelector('[data-k="__signer_name"]').value || '').trim(),
        email: (backdrop.querySelector('[data-k="__signer_email"]').value || '').trim()
      };
      if (!signer.name)  missing.push('Signer name');
      if (!signer.email) missing.push('Signer email');
      if (signer.email && signer.email.indexOf('@') < 1) missing.push('a valid signer email');

      if (missing.length) {
        $err.textContent = 'Still needed: ' + missing.join(', ') + '.';
        $err.hidden = false;
        return;
      }

      var url = cfg(level.webhookKey);
      if (!configured(url)) {
        $err.textContent = 'Webhook not configured yet (SCW.CONFIG.' +
                           level.webhookKey + '). Nothing was sent.';
        $err.hidden = false;
        console.warn(TAG, 'webhook URL not configured for', level.kind);
        return;
      }

      var payload = {
        kind:          level.kind,
        templateId:    cfg(level.templateKey),
        knackObject:   level.object,
        knackRecordId: state.recordId,
        viewId:        level.viewId,
        placeholders:  placeholders,
        signer:        signer,
        triggeredBy:   SCW.currentUser(),
        // Present only when a PO was dropped on this modal. Make files it
        // against the Knack record AFTER the contract is created, so a
        // failed send never leaves an orphan PDF on the site.
        po:            poUpload || null
      };

      $ok.disabled = true;
      $status.textContent = 'Sending…';
      $status.hidden = false;
      SCW.log(TAG, 'firing webhook', payload);

      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (resp) {
        return resp.json().catch(function () { return { success: resp.ok }; });
      }).then(function (data) {
        if (data && data.success === false) {
          $status.hidden = true;
          $err.textContent = data.error || 'Make reported a failure.';
          $err.hidden = false;
          $ok.disabled = false;
          return;
        }
        $status.textContent = 'Sent. Refreshing…';
        close();
        refreshView(level.viewId);
      }).catch(function (e) {
        // A Make timeout still usually means the scenario ran.
        console.warn(TAG, 'webhook error', e);
        $status.hidden = true;
        $err.textContent = 'Could not reach Make. Check the scenario before resending.';
        $err.hidden = false;
        $ok.disabled = false;
      });
    });

    var first = backdrop.querySelector('input');
    if (first) first.focus();
    return { close: close, backdrop: backdrop };
  }

  // Make writes the contract id back asynchronously, so re-pull the view
  // a couple of times rather than once.
  function refreshView(viewId) {
    function pull() {
      try {
        var v = window.Knack && Knack.views && Knack.views[viewId];
        if (v && v.model && v.model.fetch) v.model.fetch();
        else if (v && v.render) v.render();
      } catch (e) { /* ignore */ }
    }
    setTimeout(pull, 2500);
    setTimeout(pull, 7000);
  }

  /* ── strip ──────────────────────────────────────────────────────── */

  function render(level) {
    var view = document.getElementById(level.viewId);
    if (!view) return;

    injectCss();

    var old = view.parentNode.querySelector('.scw-esig[data-lvl="' + level.kind + '"]');
    if (old) old.remove();

    var wrap = document.createElement('div');
    wrap.className = 'scw-esig';
    wrap.setAttribute('data-lvl', level.kind);

    // The Builder dependency: without the id field on the view we cannot
    // tell "no contract" from "field not rendered", so say so instead of
    // offering a button that might duplicate a live contract.
    if (!hasField(view, level.F_ID)) {
      var need = [level.F_ID, level.F_FILE, level.F_TYPE].filter(Boolean).join(', ');
      wrap.innerHTML =
        '<div class="scw-esig__miss"><strong>' + esc(level.label) + ' status unavailable.</strong> ' +
        'Add ' + esc(need) + ' to ' + esc(level.viewId) +
        ' in the Knack Builder and this panel will light up.</div>';
      view.parentNode.insertBefore(wrap, view.nextSibling);
      return;
    }

    var contractId = readDetail(view, level.F_ID);
    var fileHref   = readDetailHref(view, level.F_FILE);
    var type       = level.F_TYPE ? readDetail(view, level.F_TYPE) : '';
    var name       = readDetail(view, level.F_NAME);
    var isHakimo   = type.toLowerCase().indexOf(HAKIMO) !== -1;
    var hasAny     = !!(contractId || fileHref);
    // 'hakimo' warns only for Hakimo accounts (the master agreement is a
    // Hakimo requirement); 'missing' warns for any record without a
    // document, which is the rule at site level.
    var warn       = !hasAny &&
                     (level.warnWhen === 'missing' || isHakimo);

    // State drives the pill, not the button list — one source of truth.
    var state = fileHref   ? { key: 'signed',  label: 'Signed' }
              : contractId ? { key: 'pending', label: 'Out for signature' }
                           : { key: 'missing', label: 'Not signed' };

    var html = '';

    if (warn) {
      html +=
        '<div class="scw-esig__warn">' +
          ICON_WARN +
          '<div>' +
            '<div class="scw-esig__warn-head">' + esc(level.warnHead || WARN_HEAD) + '</div>' +
            '<div class="scw-esig__warn-body">' + esc(level.warnBody) + '</div>' +
          '</div>' +
        '</div>';
    }

    var btns = [];
    if (contractId) {
      btns.push('<a class="scw-esig__btn" target="_blank" rel="noopener" href="' +
                esc(cfg('ESIG_CONTRACT_URL_BASE') + contractId) + '">' +
                ICON_EXTERNAL + esc(level.openLabel) + '</a>');
    }
    if (fileHref) {
      btns.push('<a class="scw-esig__btn scw-esig__btn--ghost" target="_blank" rel="noopener" href="' +
                esc(fileHref) + '">' + ICON_DOC + esc(level.fileLabel) + '</a>');
    }
    if (!hasAny && !level.readOnly) {
      btns.push('<button type="button" class="scw-esig__btn scw-esig-create">' +
                ICON_PLUS + esc(level.createLabel) + '</button>');
    }
    if (!hasAny && level.readOnly) {
      btns.push('<span class="scw-esig__note">' +
                esc(level.missingNote || 'Sent from the company page.') +
                '</span>');
    }
    if (contractId && !fileHref) {
      btns.push('<span class="scw-esig__note">Waiting on signatures — no signed PDF on record yet.</span>');
    }

    html +=
      '<div class="scw-esig__card">' +
        '<div class="scw-esig__head">' +
          '<span class="scw-esig__title">' + esc(level.label) + '</span>' +
          '<span class="scw-esig__pill scw-esig__pill--' + state.key + '">' +
            '<span class="scw-esig__dot"></span>' + esc(state.label) +
          '</span>' +
          '<span class="scw-esig__spacer"></span>' +
          // The monitoring type renders on this view as a bare, unlabelled
          // line. Surfacing it here as a chip is why the raw row is hidden
          // below — otherwise the value reads as orphaned text.
          // Monitoring Type is a multi-select, so it can arrive as
          // "Global Guardian, Hakimo". One chip per value reads far
          // better than a single chip with a comma in it.
          type.split(',').map(function (t) {
            t = t.trim();
            return t ? '<span class="scw-esig__chip">' + esc(t) + '</span>' : '';
          }).join('') +
        '</div>' +
        '<div class="scw-esig__body">' + btns.join('') + '</div>' +
      '</div>';

    wrap.innerHTML = html;
    view.parentNode.insertBefore(wrap, view.nextSibling);

    if (HIDE_SOURCE_ROWS) {
      // Hide EVERY cell for these fields: in label-top mode the label and
      // the value are separate siblings, so hiding one leaves a stray
      // "Covered Location Form ID" heading over nothing.
      [level.F_ID, level.F_FILE, level.F_TYPE].filter(Boolean).forEach(function (fk) {
        detailCells(view, fk).forEach(function (cell) { cell.style.display = 'none'; });
      });
    }

    var createBtn = wrap.querySelector('.scw-esig-create');
    if (createBtn) {
      createBtn.addEventListener('click', function () {
        var prefill = {};
        level.modal.forEach(function (f) {
          var v = f.from ? readSpec(view, f.from) : '';
          // A count source (the number of records in a table view on this
          // page) stands in where there is no field to read.
          if (!v && f.countFrom && typeof SCW.countRecords === 'function') {
            var c = SCW.countRecords(f.countFrom);
            if (c.ok && c.exact && c.total > 0) v = String(c.total);
          }
          prefill[f.key] = v || f.def || '';
        });
        // The MSA names the client on its own view; at site level the
        // company name lives on a different view of the same scene.
        if (!prefill.client_name && name) prefill.client_name = name;

        // Page figures kept for cross-checking, not as field values.
        var pageValues = {};
        level.modal.forEach(function (f) {
          if (f.pageFrom) pageValues[f.key] = readSpec(view, f.pageFrom);
        });

        var signer = { name: '', email: '' };
        if (level.signerFrom) {
          signer.name  = readSpec(view, level.signerFrom.name);
          signer.email = readSpec(view, level.signerFrom.email);
        }

        openModal(level, {
          prefill:    prefill,
          signer:     signer,
          pageValues: pageValues,
          recordId:   recordId(level.viewId)
        });
      });
    }
  }

  /* ── bind ───────────────────────────────────────────────────────── */

  // Wrong-app guard: view/field ids are per-application, so binding
  // these in any app but SCW Shield would write to unrelated records.
  if (!SCW.appOk()) return;

  Object.keys(LEVELS).forEach(function (k) {
    var level = LEVELS[k];
    if (!level.enabled) return;
    if (!level.viewId) {
      console.warn(TAG, 'level "' + k + '" enabled but has no viewId — skipping');
      return;
    }
    SCW.onViewRender(level.viewId, function () { render(level); }, NS + k);
  });

  SCW.log(TAG, 'module loaded');
})();
