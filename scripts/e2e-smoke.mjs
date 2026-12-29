import assert from 'node:assert/strict';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}: ${err?.message || err}`);
    process.exitCode = 1;
  }
}

async function run() {
  await check('GET /api/health returns ok:true', async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
  });

  await check('GET /api/geo/search?q=indiranagar proxies Nominatim cleanly', async () => {
    const res = await fetch(`${BASE_URL}/api/geo/search?q=indiranagar`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.ok(Array.isArray(json.data));
  });

  await check('GET /api/ifixit/guides/search returns 200 graceful response', async () => {
    const res = await fetch(`${BASE_URL}/api/ifixit/guides/search?q=laptop%20battery`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(typeof json.ok, 'boolean');
  });

  await check('POST /api/triage/ai enforces lethal hazard safety gate on microwave', async () => {
    const res = await fetch(`${BASE_URL}/api/triage/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applianceId: 'microwave',
        applianceName: 'Microwave Oven',
        category: 'kitchen_electronics',
        symptoms: ['No heat'],
        faultDescription: 'Makes buzzing noise but does not heat',
      }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    const diag = json?.diagnosis || json?.data;
    assert.ok(diag, 'Diagnosis payload must exist');
    assert.equal(diag.safetyLevel, 'lethal_hazard');
    assert.equal(diag.diyAllowed, false);
    assert.equal(diag.needsProfessional, true);
  });

  await check('POST /api/triage/ai rejects invalid SVG photo data URL with HTTP 400', async () => {
    const res = await fetch(`${BASE_URL}/api/triage/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        applianceId: 'ceiling_fan',
        applianceName: 'Ceiling Fan',
        category: 'climate_airflow',
        symptoms: ['Slow spin'],
        photoDataUrls: ['data:image/svg+xml;base64,PHN2Zz4='],
      }),
    });
    assert.equal(res.status, 400);
  });

  await check('POST /api/repairs rejects unauthenticated / spoofed header requests with HTTP 401', async () => {
    const res = await fetch(`${BASE_URL}/api/repairs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-revive-uid': 'spoofed_user',
        'x-revive-role': 'admin',
      },
      body: JSON.stringify({
        applianceId: 'ceiling_fan',
        symptomName: 'Slow spin',
      }),
    });
    assert.equal(res.status, 401);
  });

  await check('Frontend routes return HTTP 200 HTML shell', async () => {
    for (const route of ['/', '/repair/new', '/fixers', '/diy', '/unknown-404']) {
      const res = await fetch(`${BASE_URL}${route}`);
      assert.equal(res.status, 200, `Expected 200 on ${route}`);
      const html = await res.text();
      assert.ok(html.includes('<div id="root">'), `Missing root mount on ${route}`);
    }
  });

  if (process.exitCode && process.exitCode !== 0) {
    process.exit(process.exitCode);
  }
  console.log('\nAll E2E smoke checks passed.');
}

run();
