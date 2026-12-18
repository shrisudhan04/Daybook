/**
 * Writes the public policy pages Razorpay asks for (Terms, Privacy, Refunds, Contact, Pricing) into public/, as plain
 * HTML so they open without signing in and without JavaScript. Edit legal.config.json, then `npm run legal`.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const here = new URL('.', import.meta.url);
const c = JSON.parse(readFileSync(new URL('legal.config.json', here), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const fill = (value, label) => (value ? esc(value) : `<mark class="todo">[${label}]</mark>`);

const seller = fill(c.seller, 'Your legal name, as on your PAN');
const location = fill(c.location, 'City, State, India');
const email = c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : fill('', 'Support email');
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const monthly = rupees(c.prices.monthly);
const yearly = rupees(c.prices.yearly);
const saving = c.prices.monthly * 12 - c.prices.yearly;

const PAGES = [
  ['pricing', 'Pricing'],
  ['terms', 'Terms and Conditions'],
  ['privacy', 'Privacy Policy'],
  ['refunds', 'Refunds and Cancellation'],
  ['contact', 'Contact us'],
];

const page = (id, title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Onedesk</title>
<meta name="description" content="${title} for Onedesk, the planner for your tasks, notes and plans.">
<link rel="icon" href="/favicon.svg">
<link rel="stylesheet" href="/legal.css">
</head>
<body>
<header class="top">
  <a class="brand" href="/">Onedesk</a>
  <nav>${PAGES.map(([p, t]) => `<a href="/${p}"${p === id ? ' aria-current="page"' : ''}>${t.replace('Terms and Conditions', 'Terms').replace('Refunds and Cancellation', 'Refunds').replace('Privacy Policy', 'Privacy')}</a>`).join('')}</nav>
</header>
<main>
<h1>${title}</h1>
<p class="updated">Last updated ${esc(c.updated)}</p>
${body}
</main>
<footer>Onedesk is made by ${seller}, ${location}. Questions: ${email}. <a href="/">Open Onedesk</a></footer>
</body>
</html>
`;

const BODIES = {
  pricing: `
<p>Onedesk is free to use. <strong>Onedesk Premium</strong> unlocks Meetings, Tickets and the Excel features for one account, on every device it signs in on.</p>
<div class="plans">
  <section><h2>Free</h2><p class="price">₹0</p><ul><li>Tasks, reminders and the calendar</li><li>Notes</li><li>Modules and tables</li><li>Passwords</li><li>Documents</li><li>Sync between your devices</li></ul></section>
  <section><h2>Premium, monthly</h2><p class="price" data-plan="monthly">${monthly}<small>/month</small></p><ul><li>Everything in Free</li><li>Meetings</li><li>Tickets</li><li>Excel import and export</li><li>Tables linked to Excel files</li><li>The Excel panel</li></ul></section>
  <section><h2>Premium, yearly</h2><p class="price" data-plan="yearly">${yearly}<small>/year</small></p><ul><li>Everything in Premium, monthly</li><li data-saving>${saving > 0 ? `Save ${rupees(saving)} a year compared with paying monthly` : 'Billed once a year'}</li></ul></section>
</div>
<p>Prices are in Indian rupees. The price shown at checkout in Onedesk is the one you pay. You can <strong>pay once</strong> for a month or a year, which doesn't renew (paying again adds the time on), or, where offered, <strong>subscribe</strong>, which renews automatically at the end of each period until you stop it; see <a href="/refunds">Refunds and Cancellation</a>.</p>
<p data-trial hidden></p>
<p>Payments are handled by Razorpay: UPI, debit and credit cards, and net banking.</p>
<script>
// The prices the admin sets in Onedesk; the ones above stay if this can't load.
fetch('https://pibhkkaxktofwvskbvgv.supabase.co/functions/v1/prices')
  .then(function (r) { return r.ok ? r.json() : null; })
  .then(function (d) {
    if (!d || !d.plans) return;
    var inr = function (paise) { return '\u20b9' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
    var by = {};
    d.plans.forEach(function (p) { by[p.id] = p; });
    ['monthly', 'yearly'].forEach(function (id) {
      var el = document.querySelector('[data-plan="' + id + '"]');
      if (!el) return;
      if (by[id]) el.firstChild.textContent = inr(by[id].amount);
      else el.closest('section').hidden = true;
    });
    var save = document.querySelector('[data-saving]');
    if (save && by.monthly && by.yearly) {
      var diff = by.monthly.amount * 12 - by.yearly.amount;
      save.textContent = diff > 0 ? 'Save ' + inr(diff) + ' a year compared with paying monthly' : 'Billed once a year';
    }
    var trial = document.querySelector('[data-trial]');
    if (trial && d.trial_days > 0) {
      trial.textContent = 'New accounts get Premium free for ' + d.trial_days + ' day' + (d.trial_days === 1 ? '' : 's') + '.';
      trial.hidden = false;
    }
  })
  .catch(function () {});
</script>`,

  terms: `
<p>These terms are an agreement between you and ${seller} ("we", "us"), who makes Onedesk. By using Onedesk you agree to them. If you don't agree, please don't use Onedesk.</p>
<h2>1. The service</h2>
<p>Onedesk is an app for tasks, notes, meetings, tables, passwords, documents, reminders and tickets. It works on the web at dailiassist.vercel.app, on Windows and on Android. You sign in with your email; each sign-in uses a code sent to that email.</p>
<h2>2. Your account</h2>
<p>You are responsible for what you do with your account and for keeping access to your email safe. You must be at least 18, or have the permission of a parent or guardian. Don't use Onedesk for anything unlawful, to harm others, or to try to reach other people's data or break the service.</p>
<h2>3. Your content</h2>
<p>What you put into Onedesk stays yours. You allow us to store and copy it only as needed to run the service for you, for example to sync it between your devices. We don't sell it and we don't look at it, except where the law requires it.</p>
<h2>4. Premium and payments</h2>
<p>Some features need Onedesk Premium, paid for once per month or year or as a subscription, as described on the <a href="/pricing">Pricing</a> page. Premium paid once ends at the end of the time paid for, unless you pay again. Payments are processed by Razorpay; we never see or store your card or bank details. A subscription renews automatically at the end of each period and is charged to the payment method you chose, until you stop it in Onedesk under Settings › Premium › Stop renewing. Premium then stays on until the end of the period already paid for.</p>
<p>We may change prices. A new price applies to new subscriptions; we will tell you before a change applies to yours. If a renewal payment fails, Razorpay may retry it; if it keeps failing, Premium ends.</p>
<p>Refunds are covered by our <a href="/refunds">Refunds and Cancellation</a> policy.</p>
<h2>5. Availability</h2>
<p>We work to keep Onedesk running, but we can't promise it will always be available or free of errors. Onedesk keeps your data on your device first, so it keeps working offline. Keep a backup of anything important: Settings › Backup can save everything to a file.</p>
<h2>6. Ending</h2>
<p>You can stop using Onedesk at any time. We may suspend an account that breaks these terms. If we ever close Onedesk, we will give reasonable notice so you can export your data.</p>
<h2>7. Liability</h2>
<p>Onedesk is provided "as is". To the extent the law allows, we are not liable for indirect or consequential losses, or for loss of data, and our total liability is limited to what you paid us in the 12 months before the claim.</p>
<h2>8. Changes and law</h2>
<p>We may update these terms; the date at the top shows the latest version, and continuing to use Onedesk means you accept it. These terms are governed by the laws of India, and the courts of ${location} have jurisdiction.</p>
<p>Questions: ${email}.</p>`,

  privacy: `
<p>This policy explains what ${seller} ("we") collects when you use Onedesk, and why. In short: we keep only what is needed to give you your own data on your own devices, and we don't sell it, share it for advertising, or track you.</p>
<h2>What we collect</h2>
<ul>
<li><strong>Your email address</strong>, to sign you in with emailed codes and to tell your account apart from others.</li>
<li><strong>What you put into Onedesk</strong>: tasks, notes, meetings, tables, tickets, documents and settings. It is kept on your device and, when you are signed in, synced to your account so it appears on your other devices.</li>
<li><strong>Passwords</strong> you keep in Onedesk are locked on your device with your master password before they are synced. We only ever receive scrambled text that we cannot read.</li>
<li><strong>Premium status</strong>: whether your account has Premium, which plan, until when, and Razorpay's subscription reference. We don't receive or store card, UPI or bank details.</li>
</ul>
<p>Onedesk has no advertising, analytics or tracking.</p>
<h2>Who processes it</h2>
<ul>
<li><strong>Supabase</strong> stores your account, synced data and files, with access limited to your own account.</li>
<li><strong>Razorpay</strong> processes payments for Premium, under its own privacy policy.</li>
<li><strong>Vercel</strong> hosts the web app.</li>
<li><strong>Microsoft</strong>, only if you choose to link a table to an Excel file online: Onedesk then reads and writes that file with your Microsoft sign-in.</li>
<li><strong>GitHub</strong> hosts the Windows and Android downloads; the apps check it for updates.</li>
</ul>
<p>Ticket files are read on your device. Voice commands on the web use your browser's own speech recognition.</p>
<h2>How long we keep it</h2>
<p>Your data stays in your account until you delete it. Signing out empties the device but keeps your account. To delete your account and everything in it, email ${email} from the address you sign in with, and we will delete it within 30 days. Payment records may be kept longer where the law requires it.</p>
<h2>Your rights</h2>
<p>You can see, change and export your data in Onedesk at any time (Settings › Backup). You can ask us to correct or delete it. We protect it with encrypted connections and per-account access rules.</p>
<h2>Children</h2>
<p>Onedesk is not meant for children under 13.</p>
<h2>Changes</h2>
<p>If we change this policy, the date at the top changes; for important changes we will tell you in Onedesk.</p>
<p>Questions or requests: ${email}.</p>`,

  refunds: `
<h2>Cancelling</h2>
<p>You can stop Onedesk Premium at any time, in Onedesk: <strong>Settings › Premium › Stop renewing</strong>. It won't renew again, and Premium stays on until the end of the period you have already paid for. Nothing you made in Onedesk is deleted when Premium ends.</p>
<h2>Refunds</h2>
<p>Payments for a period that has started are not refunded, including for the part of a month or year that is left after you stop renewing. The same applies to Premium paid once: it isn't refunded once it has started, and it simply ends at the end of the time paid for.</p>
<p>We do refund in full:</p>
<ul>
<li>a payment charged twice by mistake;</li>
<li>a payment that went through but did not turn Premium on, if we can't fix it;</li>
<li>a renewal charged after you had stopped renewing.</li>
</ul>
<p>To ask for one, email ${email} from the address you sign in with, with the date and amount of the payment, within 30 days of it. Approved refunds go back to the original payment method through Razorpay within 5–7 working days; your bank may take a little longer to show it.</p>
<h2>Shipping</h2>
<p>Onedesk is a digital service; nothing is shipped. Premium turns on in the app as soon as the payment is confirmed.</p>`,

  contact: `
<p>For help with Onedesk, payments, refunds or your data, write to us.</p>
<dl class="contact">
<dt>Email</dt><dd>${email}</dd>
${c.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(c.phone.replace(/\s/g, ''))}">${esc(c.phone)}</a></dd>` : ''}
<dt>Made by</dt><dd>${seller}</dd>
<dt>Location</dt><dd>${location}</dd>
</dl>
<p>Before writing, the <a href="https://onedesk-manual.vercel.app">Onedesk user manual</a> may already have the answer.</p>`,
};

for (const [id, title] of PAGES) writeFileSync(new URL(`../public/${id}.html`, here), page(id, title, BODIES[id].trim()));
const missing = ['seller', 'location', 'email'].filter((k) => !c[k]);
console.log(`Wrote ${PAGES.length} pages to public/.${missing.length ? ` Still to fill in legal/legal.config.json: ${missing.join(', ')}.` : ''}`);
