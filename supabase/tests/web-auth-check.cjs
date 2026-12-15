// End-to-end check of the website auth flows against a local GoTrue (see README.md).
const { chromium } = require('playwright');
const fs = require('fs');
const MAILS = process.env.MAIL_DIR || '/tmp/smtp/mails';
const BASE = process.env.WEB_URL || 'http://localhost:3000';
const email = `owner${Date.now()}@example.test`;

async function waitMail(subjectRe, since) {
  for (let i = 0; i < 40; i++) {
    const files = fs.readdirSync(MAILS).filter((f) => Number(f.split('-')[0]) >= since).sort();
    for (const f of files) {
      const m = JSON.parse(fs.readFileSync(`${MAILS}/${f}`, 'utf8'));
      if (m.to.includes(email) && subjectRe.test(m.subject)) return m;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('no mail ' + subjectRe);
}
function linkFrom(mail) {
  const href = /href="([^"]+)"/.exec(mail.html)[1].replace(/&amp;/g, '&');
  const u = new URL(href);
  return { token: u.searchParams.get('token'), type: u.searchParams.get('type') };
}
const log = (...a) => console.log('✓', ...a);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  // Protected page redirects to login
  await page.goto(`${BASE}/account`);
  if (!page.url().includes('/login?next=%2Faccount')) throw new Error('no redirect: ' + page.url());
  log('/account redirects to login when signed out');

  // Sign up validation
  await page.goto(`${BASE}/signup`);
  await page.fill('input[name=fullName]', 'Raj Test');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'short');
  await page.click('button[type=submit]');
  await page.getByText('Use at least 8 characters.').waitFor();
  log('weak password rejected');

  let t0 = Date.now();
  await page.fill('input[name=password]', 'printnex123');
  await page.check('input[name=terms]');
  await page.click('button[type=submit]');
  await page.getByText('We sent a confirmation link').waitFor();
  log('sign up sends confirmation');

  // Sign in before confirming
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'printnex123');
  await page.click('button[type=submit]');
  await page.getByText('Confirm your email first').waitFor();
  log('unconfirmed sign-in refused');

  const confirm = linkFrom(await waitMail(/confirm/i, t0));
  await page.goto(`${BASE}/auth/confirm?token_hash=${confirm.token}&type=${confirm.type}&next=/account`);
  await page.waitForURL(`${BASE}/account`);
  await page.getByText('Hello, Raj Test').waitFor();
  log('confirmation link signs in and lands on /account');
  await page.getByText('Could not load your shop.').waitFor();
  log('(expected locally: no PostgREST, shop lookup shows error state)');

  // Reused link fails
  await page.goto(`${BASE}/auth/confirm?token_hash=${confirm.token}&type=${confirm.type}&next=/account`);
  await page.getByText('expired or was already used').waitFor();
  log('used confirmation link is rejected');

  // Session persists across navigation; sign out
  await page.goto(`${BASE}/account`);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login\?signedout=1/);
  await page.goto(`${BASE}/account`);
  if (!page.url().includes('/login')) throw new Error('still signed in after sign out');
  log('sign out clears the session');

  // Wrong password
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'wrongpass1');
  await page.click('button[type=submit]');
  await page.getByText('Email or password is incorrect.').waitFor();
  log('wrong password shows a clear error');

  // Forgot password
  t0 = Date.now();
  await page.goto(`${BASE}/forgot-password`);
  await page.fill('input[name=email]', email);
  await page.click('button[type=submit]');
  await page.getByText('we sent it a link').waitFor();
  const recovery = linkFrom(await waitMail(/reset/i, t0));
  // Unknown email gets the same answer
  await page.goto(`${BASE}/forgot-password`);
  await page.fill('input[name=email]', 'nobody@example.test');
  await page.click('button[type=submit]');
  await page.getByText('we sent it a link').waitFor();
  log('reset request answers the same for unknown emails');

  await page.goto(`${BASE}/reset-password`);
  await page.getByText('expired or was already used').waitFor();
  log('reset page without a valid link refuses');

  await page.goto(`${BASE}/auth/confirm?token_hash=${recovery.token}&type=recovery&next=/reset-password`);
  await page.waitForURL(`${BASE}/reset-password`);
  await page.fill('input[name=password]', 'newpass456');
  await page.fill('input[name=confirm]', 'newpass457');
  await page.click('button[type=submit]');
  await page.getByText('The passwords do not match.').waitFor();
  await page.fill('input[name=password]', 'newpass456');
  await page.fill('input[name=confirm]', 'newpass456');
  await page.click('button[type=submit]');
await page.waitForURL(`${BASE}/account?password=updated`);
  await page.getByText('Your password was changed.').waitFor();
  log('password reset via emailed link works');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'printnex123');
  await page.click('button[type=submit]');
  await page.getByText('Email or password is incorrect.').waitFor();
  await page.fill('input[name=password]', 'newpass456');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/account`);
  log('old password refused, new password signs in');

  // Open redirect guard
  await page.goto(`${BASE}/auth/confirm?token_hash=x&type=recovery&next=//evil.example`);
  if (!page.url().startsWith(BASE)) throw new Error('open redirect');
  log('next parameter cannot redirect off-site');

  // CSRF: cross-origin POST to sign-out is blocked
  const res = await page.request.post(`${BASE}/auth/signout`, { headers: { origin: 'https://evil.example' }, maxRedirects: 0 });
  if (res.status() !== 403) throw new Error('csrf not blocked: ' + res.status());
  const res2 = await page.request.post(`${BASE}/api/shops/00000000-0000-0000-0000-000000000000/devices/00000000-0000-0000-0000-000000000000/revoke`, { headers: { origin: BASE } });
  if (res2.status() !== 404 && res2.status() !== 403) throw new Error('revoke for foreign shop: ' + res2.status() + ' ' + (await res2.text()));
  log(`revoke route refuses a shop the user does not belong to (${res2.status()})`);

  await browser.close();
  console.log('ALL WEB AUTH CHECKS PASSED');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
