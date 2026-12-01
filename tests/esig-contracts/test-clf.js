/**
 * jsdom smoke test for the Covered Location Form level of
 * src/features/esig-contracts.js
 *
 * The fixture is the REAL rendered markup from scene_189 / site-details
 * (captured 2026-11-24, "Springfield, IL" under Northgate Partners), reduced
 * to the four views the feature reads.
 *
 * What it pins, and why each one could break silently:
 *   · view_514 is LABEL-TOP, so every field renders TWICE — a
 *     `.kn-label-top.field_X` carrying only the label, then a bare
 *     `.field_X` carrying the value. Taking the first match finds a cell
 *     with no `.kn-detail-body` in it at all.
 *   · the site address is <br>-separated, and textContent runs the lines
 *     together ("100 Example Parkway6th Floor").
 *   · the company name and the signer live on OTHER views of the same
 *     scene (view_575, view_592), not on the level's own view.
 *
 * Run: node tests/esig-contracts/test-clf.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');

// label-top: label cell and value cell are separate siblings
const lt = (f, label, value) => `
  <div class="kn-label-top ${f}"><div class="kn-detail-label"><span>${label}</span></div></div>
  <div class="${f}"><div class="kn-detail-body"><span>${value}</span></div></div>`;

function fixture(opts) {
  opts = opts || {};
  const clfId = opts.clfId || '';
  const fileHref = opts.fileHref || '';
  return `
<div class="kn-scene" id="kn-scene_189">
  <div class="kn-details kn-view view_575" id="view_575">
    <div class="kn-label-none kn-table is-unbordered">
      <div class="field_208"><div class="kn-detail-body"><span><h1><strong><span>Northgate Partners</span></strong></h1></span></div></div>
      <div class="field_600"><div class="kn-detail-body"><span></span></div></div>
      <div class="field_601"><div class="kn-detail-body"><span></span></div></div>
    </div>
  </div>
  <div class="kn-details kn-view view_514" id="view_514">
    <div class="kn-label-top kn-table is-unbordered">
      ${lt('field_209', 'Site Name', 'Springfield, IL')}
      ${lt('field_210', 'Site Address', '100 Example Parkway<br>6th Floor, Suite 600<br>Springfield, IL 62701')}
      ${lt('field_203', 'Monthly $$', opts.monthly || '')}
      ${lt('field_604', 'Covered Location Form ID', clfId)}
      ${lt('field_605', 'Signed Covered Location Form', fileHref ? `<a href="${fileHref}">form.pdf</a>` : '')}
    </div>
  </div>
  <div class="kn-details kn-view view_592" id="view_592">
    <div class="kn-label-top kn-table is-unbordered">
      ${lt('field_238', 'Point of Contact', 'Alex Example')}
      ${lt('field_241', 'PoC Email', '<a href="mailto:alex.example@northgate.example.com">alex.example@northgate.example.com</a>')}
    </div>
  </div>
  ${opts.cameras === undefined ? '' : cameraTable(opts.cameras, opts.noSummary)}
</div>`;
}

// view_536, "Camera Monitoring Information". Only the entries summary and
// the record rows matter to the feature.
function cameraTable(total, noSummary) {
  const shown = Math.min(total, 25);
  const rows = Array.from({ length: shown }, (_, i) =>
    `<tr id="cam${i}aaaaaaaaaaaaaaaaaaaa"><td class="field_249" data-field-key="field_249"><span>D${i}</span></td></tr>`
  ).join('');
  const summary = noSummary ? '' : `<div class="kn-entries-summary">
      <span class="light">Showing</span> 1-${shown}
      <span class="light">of</span> ${total}
    </div>`;
  return `
  <div class="kn-table kn-view view_536" id="view_536">
    <div class="kn-records-nav">${summary}</div>
    <table class="kn-table kn-table-table"><tbody>${rows}</tbody></table>
  </div>`;
}

function run(opts) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body>${fixture(opts)}</body></html>`,
    { runScripts: 'outside-only' }
  );
  const { window } = dom;

  const handlers = {};
  window.$ = () => ({
    off(ev) { delete handlers[ev]; return this; },
    on(ev, fn) { handlers[ev] = fn; return this; }
  });
  window.Knack = {
    application_id: '5f22c26cce3ffc001555f64b',
    views: {
      view_511: { model: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa' } },
      view_514: { model: { id: '6ace8e249ab8466850bf9702' } }
    },
    getUserAttributes: () => ({ id: 'u1', name: 'Micah Shearer', email: 'micah.shearer@getscw.com' })
  };
  window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });

  const src = ['src/config.js', 'src/util.js',
               'src/features/arming-schedule.js', 'src/features/record-count.js',
               'src/features/esig-contracts.js']
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'))
    .join('\n;\n');
  window.eval(src);

  const ev = Object.keys(handlers).find((k) => k.indexOf('knack-view-render.view_514') === 0);
  assert.ok(ev, 'the clf level should bind knack-view-render.view_514');
  handlers[ev]({}, window.Knack.views.view_514);

  return window.document;
}

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

console.log('esig-contracts — view_514 (label-top mode, site page)');

check('reads a label-top view instead of finding the label cell', () => {
  const doc = run({});
  const strip = doc.querySelector('.scw-esig[data-lvl="clf"]');
  assert.ok(strip, 'strip should be injected');
  assert.ok(!strip.querySelector('.scw-esig__miss'),
    'field_604 IS on this view — must not report it missing');
});

check('a site with no form warns, Hakimo or not', () => {
  const strip = run({}).querySelector('.scw-esig[data-lvl="clf"]');
  assert.ok(strip.querySelector('.scw-esig__warn'), 'every site needs a form');
  assert.ok(/NO COVERED LOCATION FORM/.test(strip.textContent));
  assert.ok(strip.querySelector('.scw-esig-create'));
});

check('a site with a form does not warn', () => {
  const strip = run({ clfId: 'abc' }).querySelector('.scw-esig[data-lvl="clf"]');
  assert.ok(!strip.querySelector('.scw-esig__warn'));
  assert.ok(strip.querySelector('.scw-esig__pill--pending'));
});

check('both label and value cells are hidden for the source fields', () => {
  const doc = run({ clfId: 'abc' });
  const cells = doc.querySelectorAll('#view_514 .field_604');
  assert.strictEqual(cells.length, 2, 'label-top renders the field twice');
  cells.forEach((c) => assert.strictEqual(c.style.display, 'none',
    'hiding only one leaves a heading over nothing'));
});

check('multi-line site address keeps its separators', () => {
  const doc = run({});
  doc.querySelector('.scw-esig-create').dispatchEvent(
    new doc.defaultView.MouseEvent('click', { bubbles: true })
  );
  assert.strictEqual(
    doc.querySelector('[data-k="site_address"]').value,
    '100 Example Parkway, 6th Floor, Suite 600, Springfield, IL 62701'
  );
});

check('client name comes from the company view on the same scene', () => {
  const doc = run({});
  doc.querySelector('.scw-esig-create').dispatchEvent(
    new doc.defaultView.MouseEvent('click', { bubbles: true })
  );
  assert.strictEqual(doc.querySelector('[data-k="client_name"]').value, 'Northgate Partners');
});

check('signer prefills from the PoC block', () => {
  const doc = run({});
  doc.querySelector('.scw-esig-create').dispatchEvent(
    new doc.defaultView.MouseEvent('click', { bubbles: true })
  );
  assert.strictEqual(doc.querySelector('[data-k="__signer_name"]').value, 'Alex Example');
  assert.strictEqual(
    doc.querySelector('[data-k="__signer_email"]').value,
    'alex.example@northgate.example.com'
  );
});

check('fields with no source on the page fall back to their default', () => {
  const doc = run({});
  doc.querySelector('.scw-esig-create').dispatchEvent(
    new doc.defaultView.MouseEvent('click', { bubbles: true })
  );
  assert.strictEqual(doc.querySelector('[data-k="replacement_cap"]').value, '$1,400');
  assert.strictEqual(doc.querySelector('[data-k="initial_term"]').value, '12 months');
  assert.strictEqual(doc.querySelector('[data-k="billing_interval"]').value, 'Monthly, in advance');
  assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '',
    'with no camera table on the page the count stays blank for the user');
});

// ── monitored camera count, read off view_536 ────────────────────────

function openWith(opts) {
  const doc = run(opts);
  doc.querySelector('.scw-esig-create').dispatchEvent(
    new doc.defaultView.MouseEvent('click', { bubbles: true })
  );
  return doc;
}

function setCount(doc, v) {
  const el = doc.querySelector('[data-k="camera_count"]');
  el.value = v;
  el.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
  return doc.querySelector('.scw-esig-cam__msg').textContent.trim();
}

const camClass = (doc) => doc.querySelector('.scw-esig-cam').className;

check('camera count prefills from the records on the page', () => {
  const doc = openWith({ cameras: 11 });
  assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '11');
  assert.ok(/11 camera records on this page/.test(
    doc.querySelector('.scw-esig-cam').textContent));
});

check('a prefilled count shows as agreeing, with both numbers', () => {
  const doc = openWith({ cameras: 11 });
  assert.ok(/scw-esig-cam--ok/.test(camClass(doc)),
    'the panel should open in the agreeing state, not neutral');
  assert.strictEqual(doc.querySelector('.scw-esig-cam__mark').textContent, '✓');
  assert.strictEqual(doc.querySelector('.scw-esig-cam__form').textContent, '11',
    'the form side of the comparison shows what is typed');
  const nums = doc.querySelector('.scw-esig-cam__nums').textContent;
  assert.ok(/on the form/.test(nums) && /on this page/.test(nums));
});

check('prefill uses the TOTAL, not the rows rendered', () => {
  // 40 cameras, 25 rows in the DOM. Billing is per camera, so taking the
  // row count would under-bill by 15 on a signed contract.
  const doc = openWith({ cameras: 40 });
  assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '40');
});

check('a count that disagrees says so, and by how much', () => {
  const doc = openWith({ cameras: 11 });
  const msg = setCount(doc, '16');
  assert.ok(/Does not match the page/.test(msg), 'got: ' + JSON.stringify(msg));
  assert.ok(/5 cameras over/.test(msg), 'it should say the size of the gap: ' + msg);
  assert.ok(/bills per camera/.test(msg));
  assert.ok(/scw-esig-cam--bad/.test(camClass(doc)));
  assert.strictEqual(doc.querySelector('.scw-esig-cam__mark').textContent, '!');
  assert.strictEqual(doc.querySelector('.scw-esig-cam__form').textContent, '16');
});

check('under-counting reads as under, and one camera is singular', () => {
  const doc = openWith({ cameras: 11 });
  assert.ok(/6 cameras under/.test(setCount(doc, '5')));
  assert.ok(/1 camera under/.test(setCount(doc, '10')));
  assert.ok(/1 camera over/.test(setCount(doc, '12')));
});

check('going back into agreement flips the verdict', () => {
  const doc = openWith({ cameras: 11 });
  setCount(doc, '16');
  assert.ok(/scw-esig-cam--bad/.test(camClass(doc)));
  const msg = setCount(doc, '11');
  assert.ok(/Matches the camera records/.test(msg));
  assert.ok(/scw-esig-cam--ok/.test(camClass(doc)));
  assert.ok(!/--bad/.test(camClass(doc)));
});

check('an empty field is neither verdict', () => {
  const doc = openWith({ cameras: 11 });
  const msg = setCount(doc, '');
  assert.ok(/Enter the number of cameras/.test(msg));
  assert.ok(!/--ok|--bad/.test(camClass(doc)),
    'blank is not a match and not a mismatch');
  assert.strictEqual(doc.querySelector('.scw-esig-cam__form').textContent, '—');
});

check('a one-camera site reads as singular', () => {
  const doc = openWith({ cameras: 1 });
  assert.ok(/1 camera record on this page/.test(
    doc.querySelector('.scw-esig-cam').textContent));
});

check('a count the page cannot confirm is not given a verdict', () => {
  // No entries summary: the row count is a floor, so the panel must say
  // it did not check rather than show a tick or a cross.
  const doc = openWith({ cameras: 11, noSummary: true });
  const panel = doc.querySelector('.scw-esig-cam');
  assert.ok(panel, 'the panel still appears');
  assert.ok(/was not checked/.test(panel.textContent), panel.textContent);
  assert.ok(!/--ok|--bad/.test(panel.className));
  assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '',
    'and nothing is prefilled from a count that is only a floor');
});

// ── monthly total, calculated ────────────────────────────────────────

function setField(doc, key, v) {
  const el = doc.querySelector('[data-k="' + key + '"]');
  el.value = v;
  el.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
}
const totalOf = (doc) => doc.querySelector('[data-k="monthly_total"]').value;
const calcOf  = (doc) => doc.querySelector('.scw-esig-sum__calc').textContent.trim();
const noteOf  = (doc) => doc.querySelector('.scw-esig-sum__note').textContent.trim();

check('the monthly total is the camera count times the per-camera fee', () => {
  const doc = openWith({ cameras: 16 });
  setField(doc, 'monitoring_fee_per_camera', '135');
  assert.strictEqual(totalOf(doc), '$2,160.00');
  assert.strictEqual(calcOf(doc), '16 × $135.00 = $2,160.00 per month');
});

check('the total is not typed into', () => {
  const doc = openWith({ cameras: 16 });
  assert.ok(doc.querySelector('[data-k="monthly_total"]').hasAttribute('readonly'),
    'a total that does not multiply out is an inconsistency the client sees');
});

check('it follows a change to either input', () => {
  const doc = openWith({ cameras: 16 });
  setField(doc, 'monitoring_fee_per_camera', '135');
  setField(doc, 'camera_count', '20');
  assert.strictEqual(totalOf(doc), '$2,700.00');
  setField(doc, 'monitoring_fee_per_camera', '50');
  assert.strictEqual(totalOf(doc), '$1,000.00');
});

check('a $ sign or commas in the fee are accepted', () => {
  const doc = openWith({ cameras: 4 });
  setField(doc, 'monitoring_fee_per_camera', '$55');
  assert.strictEqual(totalOf(doc), '$220.00');
  setField(doc, 'monitoring_fee_per_camera', '$1,200.50');
  assert.strictEqual(totalOf(doc), '$4,802.00');
});

check('cents survive the multiplication', () => {
  const doc = openWith({ cameras: 3 });
  setField(doc, 'monitoring_fee_per_camera', '137.50');
  assert.strictEqual(totalOf(doc), '$412.50');
});

check('a missing input leaves the total blank, not zero', () => {
  const doc = openWith({ cameras: 16 });
  assert.strictEqual(totalOf(doc), '', 'no fee yet');
  assert.ok(/Enter the monitored cameras and the fee/.test(calcOf(doc)));
  setField(doc, 'monitoring_fee_per_camera', '135');
  setField(doc, 'camera_count', '');
  assert.strictEqual(totalOf(doc), '',
    'a blank count must not compute $0.00 into a contract');
});

check("the page's own monthly figure is flagged when it differs", () => {
  // Leedo: the subscription on the page says $1320.00, but one camera at
  // $135 is $135. One of the two is wrong and someone has to look.
  const doc = openWith({ cameras: 1, monthly: '$1320.00' });
  setField(doc, 'monitoring_fee_per_camera', '135');
  assert.strictEqual(totalOf(doc), '$135.00');
  const note = noteOf(doc);
  assert.ok(/subscription on this page is \$1,320\.00/.test(note), note);
  assert.ok(/camera count or the per-camera fee is wrong/.test(note));
  assert.ok(/scw-esig-sum--diff/.test(doc.querySelector('.scw-esig-sum').className));
});

check("and is silent when it agrees", () => {
  const doc = openWith({ cameras: 16, monthly: '$2160.00' });
  setField(doc, 'monitoring_fee_per_camera', '135');
  assert.strictEqual(noteOf(doc), '', '16 x $135 is exactly $2,160');
  assert.ok(!/--diff/.test(doc.querySelector('.scw-esig-sum').className));
});

check('the page figure never becomes the total itself', () => {
  const doc = openWith({ cameras: 1, monthly: '$1320.00' });
  assert.strictEqual(totalOf(doc), '',
    'with no fee entered the total stays blank rather than taking $1320');
});

// ── the PO import must re-run the checks it invalidates ──────────────

// Drops a PDF on the zone with the parser stubbed, so this exercises the
// real drop → fill path without needing pdf.js or a real PDF.
function dropPO(doc, fields) {
  const win = doc.defaultView;
  win.SCW.pdfText = () => Promise.resolve('PURCHASE ORDER FROM RESELLER TO HAKIMO');
  win.SCW.parseHakimoPO = () => ({ ok: true, poNumber: 'SCW-2026-0199', fields, notes: [] });
  win.SCW.fileBase64 = () => Promise.resolve('JVBERi0=');

  const ev = new win.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', {
    value: { files: [{ name: 'po.pdf', type: 'application/pdf', size: 1024 }] }
  });
  doc.querySelector('.scw-esig-po__zone').dispatchEvent(ev);
  // The fill happens in a promise chain; let it settle.
  return new Promise((r) => setImmediate(() => setImmediate(r)));
}

async function checkAsync(name, fn) {
  try { await fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

const camChecks = (async () => {
  await checkAsync('a PO that disagrees with the page turns the verdict red', async () => {
    // The reported bug: the PO put 16 in the box and the panel kept showing
    // a green "Matches" with 1 on the form, because setting .value from
    // script fires no input event.
    const doc = openWith({ cameras: 1 });
    assert.ok(/--ok/.test(camClass(doc)), 'starts agreeing at 1');
    await dropPO(doc, { camera_count: '16' });
    assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '16');
    assert.ok(/--bad/.test(camClass(doc)),
      'the verdict must follow the PO, not sit on the old one');
    assert.ok(!/--ok/.test(camClass(doc)), 'and must not still claim a match');
    const panel = doc.querySelector('.scw-esig-cam').textContent;
    assert.ok(/Does not match the page/.test(panel), panel);
    assert.ok(/15 cameras over/.test(panel), panel);
    assert.strictEqual(doc.querySelector('.scw-esig-cam__form').textContent, '16');
  });

  await checkAsync('a PO that agrees with the page turns it green', async () => {
    const doc = openWith({ cameras: 16 });
    await dropPO(doc, { camera_count: '16' });
    assert.ok(/--ok/.test(camClass(doc)));
    assert.ok(/Matches the camera records/.test(
      doc.querySelector('.scw-esig-cam').textContent));
  });

  await checkAsync('a PO that changes the camera count recomputes the total', async () => {
    const doc = openWith({ cameras: 1 });
    setField(doc, 'monitoring_fee_per_camera', '135');
    assert.strictEqual(totalOf(doc), '$135.00');
    await dropPO(doc, { camera_count: '16' });
    assert.strictEqual(totalOf(doc), '$2,160.00',
      'the total must follow a count the PO wrote, not only one typed');
    assert.strictEqual(calcOf(doc), '16 × $135.00 = $2,160.00 per month');
  });

  await checkAsync('a PO with no camera count leaves the page value alone', async () => {
    const doc = openWith({ cameras: 11 });
    await dropPO(doc, { service: 'Remote Guarding, 12/7' });
    assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '11');
    assert.ok(/--ok/.test(camClass(doc)));
    assert.strictEqual(doc.querySelector('[data-k="service"]').value,
      'Remote Guarding, 12/7');
  });

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
});

check('no camera table on the page renders no panel at all', () => {
  const doc = openWith({});
  assert.strictEqual(doc.querySelector('.scw-esig-cam'), null,
    'nothing to compare against means nothing to say');
});

check('zero camera records does not prefill a zero', () => {
  const doc = openWith({ cameras: 0 });
  assert.strictEqual(doc.querySelector('[data-k="camera_count"]').value, '',
    'a site with no cameras configured yet should not put 0 in a contract');
});

// The async camera checks print their own tally and exit.
camChecks();
