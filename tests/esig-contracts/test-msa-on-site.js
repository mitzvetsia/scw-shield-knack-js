/**
 * jsdom test for the read-only Master Agreement card on view_575 — the
 * company block as it renders on a SITE page (scene_189).
 *
 * The fixture is the real rendered markup, captured 2026-12-01. Left alone,
 * that view shows the company name and then two unreadable lines:
 *
 *   b1dcef17-0374-4195-ae27-52729d6b94d6
 *   20261124154834utcf443c36ddeac4802bf864da858b5b59csigned20261124scw…pdf
 *
 * — a bare eSignatures GUID and a 130-character filename, with no labels on
 * either, because view_575 is in label-none mode. This replaces both with a
 * status card and hides the raw rows.
 *
 * It is READ-ONLY by design: see the level's comment in esig-contracts.js.
 * A Create button here could write the master agreement's id onto the site
 * record instead of the company record.
 *
 * Run: node tests/esig-contracts/test-msa-on-site.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');

const ASSET_HREF =
  'https://scwinstallation.knack.com/scw-shield#remote-monitoring/view-company-details/' +
  '690e47a25bc75502ff5a3b2c/site-details/6b05bbd66561000ce2119ebf/kn-asset/189-575-601-' +
  '6b05b1d447030a61582dc059/20261124154834utcf443c36ddeac4802bf864da858b5b59csigned' +
  '20261124scwremoteguardingservicesagreementscwtestmicahshearermicahshearer.pdf';

const FILENAME =
  '20261124154834utcf443c36ddeac4802bf864da858b5b59csigned20261124scw' +
  'remoteguardingservicesagreementscwtestmicahshearermicahshearer.pdf';

const GUID = 'b1dcef17-0374-4195-ae27-52729d6b94d6';

// view_575 as Knack renders it: label-none, so each field is one bare div
// with a .kn-detail-body and no label cell anywhere.
function fixture(opts) {
  opts = opts || {};
  const id = opts.id === undefined ? GUID : opts.id;
  const file = opts.file === undefined ? ASSET_HREF : opts.file;
  return `
<div class="kn-scene" id="kn-scene_189">
  <div class="kn-details kn-view view_575" id="view_575">
    <div class="kn-details-group column-1 columns"><div class="kn-details-group-column column">
      <div class="kn-label-none kn-table is-unbordered">
        <div class="field_208">
          <div class="kn-detail-body" colspan="1" style="padding-left: 0px;">
            <span style="padding-left: 0px;"><h1><strong><span class="">SCW Test</span></strong></h1></span>
          </div>
        </div>
        <div class="field_600">
          <div class="kn-detail-body" colspan="1" style="padding-left: 0px;">
            <span style="padding-left: 0px;"><span class="">${id}</span></span>
          </div>
        </div>
        <div class="field_601">
          <div class="kn-detail-body" colspan="1" style="padding-left: 0px;">
            <span style="padding-left: 0px;"><span class="">${
              file
                ? `<a class="kn-view-asset" data-field-key="field_601" data-asset-id="6b05b1d447030a61582dc059" data-file-name="${FILENAME}" href="${file}">${FILENAME}</a>`
                : ''
            }</span></span>
          </div>
        </div>
        <div class="kn-details-link"><div class="kn-detail-body"><span>
          <a href="#remote-monitoring/view-company-details/690e47a25bc75502ff5a3b2c/site-details/6b05bbd66561000ce2119ebf/edit-global-company3/690e47a25bc75502ff5a3b2c" class="knViewLink kn-link kn-link-page"><span class="knViewLink__label"><span class="">edit</span></span></a>
        </span></div></div>
      </div>
    </div></div>
  </div>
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
    views: { view_575: { model: { id: '690e47a25bc75502ff5a3b2c' } } },
    getUserAttributes: () => ({ id: 'u1', name: 'Micah Shearer', email: 'micah.shearer@getscw.com' })
  };
  window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) });

  const src = ['src/config.js', 'src/util.js',
               'src/features/arming-schedule.js', 'src/features/record-count.js',
               'src/features/esig-contracts.js']
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'))
    .join('\n;\n');
  window.eval(src);

  const ev = Object.keys(handlers).find((k) => k.indexOf('knack-view-render.view_575') === 0);
  assert.ok(ev, 'the msa-ref level should bind knack-view-render.view_575');
  handlers[ev]({}, window.Knack.views.view_575);

  return window.document;
}

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.error('  ✗ ' + name + '\n      ' + e.message); }
}

const strip = (doc) => doc.querySelector('.scw-esig[data-lvl="msa-ref"]');
const hidden = (doc, fk) =>
  [].slice.call(doc.querySelectorAll('#view_575 .' + fk))
    .every((el) => el.style.display === 'none');

console.log('esig-contracts — view_575 (master agreement on a site page)');

check('the raw GUID and the raw filename are both hidden', () => {
  const doc = run({});
  assert.ok(hidden(doc, 'field_600'), 'the contract GUID row must be hidden');
  assert.ok(hidden(doc, 'field_601'), 'the signed-PDF filename row must be hidden');
  // and the unreadable filename is gone from what the page shows
  const shownText = [].slice.call(doc.querySelectorAll('#view_575 .field_601'))
    .filter((el) => el.style.display !== 'none')
    .map((el) => el.textContent).join('');
  assert.strictEqual(shownText, '');
});

check('the company name is left alone', () => {
  const doc = run({});
  const h = doc.querySelector('#view_575 .field_208');
  assert.notStrictEqual(h.style.display, 'none',
    'the name is the page heading, not a source row');
  assert.ok(/SCW Test/.test(h.textContent));
});

check('a signed master shows as signed, with both links', () => {
  const doc = run({});
  const s = strip(doc);
  assert.ok(s, 'the card should be injected');
  assert.ok(/Master Agreement/.test(s.querySelector('.scw-esig__title').textContent));
  assert.ok(s.querySelector('.scw-esig__pill--signed'), 'pill should read signed');
  assert.ok(/Signed/.test(s.querySelector('.scw-esig__pill').textContent));

  const links = [].slice.call(s.querySelectorAll('a'));
  const open = links.find((a) => /Open MSA/.test(a.textContent));
  assert.ok(open, 'an Open MSA link');
  assert.strictEqual(open.getAttribute('href'),
    'https://esignatures.com/contracts/' + GUID,
    'built from the GUID, so the staff member never reads it');

  const pdf = links.find((a) => /Signed MSA/.test(a.textContent));
  assert.ok(pdf, 'a signed PDF link');
  assert.strictEqual(pdf.getAttribute('href'), ASSET_HREF);
  assert.ok(!/20261124154834utc/.test(pdf.textContent),
    'the link is labelled, not named after the file');
});

check('it is read-only — no create button, ever', () => {
  assert.strictEqual(strip(run({})).querySelector('.scw-esig-create'), null);
  assert.strictEqual(strip(run({ id: '', file: '' })).querySelector('.scw-esig-create'), null,
    'especially when none exists: a write here could land on the site record');
});

check('out for signature reads as pending, not signed', () => {
  const doc = run({ file: '' });
  const s = strip(doc);
  assert.ok(s.querySelector('.scw-esig__pill--pending'));
  assert.ok(/Out for signature/.test(s.querySelector('.scw-esig__pill').textContent));
  assert.ok(/Waiting on signatures/.test(s.textContent));
  assert.ok(!s.querySelector('.scw-esig__warn'), 'an MSA in flight is not a warning');
});

check('no master shows a red pill and says where to send it', () => {
  const doc = run({ id: '', file: '' });
  const s = strip(doc);
  assert.ok(s.querySelector('.scw-esig__pill--missing'));
  assert.ok(/Not signed/.test(s.querySelector('.scw-esig__pill').textContent));
  assert.ok(/send it from the company page/i.test(s.textContent),
    'and where to go, since there is no button here');
});

check('but it does NOT raise a banner', () => {
  // The company page warns about a missing master for Hakimo accounts
  // only, and Monitoring Type is not on this scene. Warning on every
  // record would shout on every Global Guardian site, which is most of
  // them, and train people past the warnings that do matter.
  const doc = run({ id: '', file: '' });
  assert.strictEqual(strip(doc).querySelector('.scw-esig__warn'), null,
    'a rule this view cannot evaluate must not be guessed at loudly');
});

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
