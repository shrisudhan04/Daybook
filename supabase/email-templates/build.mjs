/**
 * Writes the Supabase Auth email templates in Onedesk's look: `node supabase/email-templates/build.mjs`.
 * Paste each .html into Supabase › Authentication › Emails (subject lines are in SUBJECTS below).
 * Email apps ignore <style> and web fonts, so everything is inline, laid out with tables.
 */
import { writeFileSync } from 'node:fs';

const SITE = 'https://dailiassist.vercel.app';
const C = { accent: '#2f55d4', accentSoft: '#e6ecfc', accentText: '#2442a8', text: '#182034', text2: '#4a5468', text3: '#6f788b', border: '#dde2ea', page: '#f2f4f8', card: '#ffffff' };
const UI = "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif";
const DISPLAY = "Georgia, 'Times New Roman', serif";

export const SUBJECTS = { 'magic-link': 'Your Onedesk sign-in code', 'confirm-signup': 'Welcome to Onedesk: your sign-in code' };

const email = ({ preheader, title, lead }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
        <tr>
          <td style="padding:0 4px 18px;font-family:${UI};">
            <img src="${SITE}/icon-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px;border:0;">
            <span style="vertical-align:middle;margin-left:8px;font-size:18px;font-weight:700;color:${C.text};">Onedesk</span>
          </td>
        </tr>
        <tr>
          <td style="background:${C.card};border:1px solid ${C.border};border-radius:16px;padding:32px 28px;font-family:${UI};">
            <h1 style="margin:0 0 8px;font-family:${DISPLAY};font-size:26px;line-height:1.25;font-weight:600;color:${C.text};">${title}</h1>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:${C.text2};">${lead}</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td align="center" style="background:${C.accentSoft};border-radius:12px;padding:20px 12px;">
                  <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${C.accentText};font-weight:600;margin-bottom:6px;">Your code</div>
                  <div style="font-family:Consolas, 'SF Mono', Menlo, monospace;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:8px;color:${C.accent};">{{ .Token }}</div>
                </td>
              </tr>
            </table>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:22px auto 0;">
              <tr>
                <td align="center" style="border-radius:10px;background:${C.accent};">
                  <a href="${SITE}/#signin={{ .Token }}&email={{ .Email }}" style="display:inline-block;padding:12px 26px;font-family:${UI};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">Sign in to Onedesk</a>
                </td>
              </tr>
            </table>
            <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:${C.text2};">The button signs you in on the web. In the Windows or Android app, type the code in the sign-in box instead; double-click or long-press the code to copy it. It works for a short time and only once.</p>
            <p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:${C.text3};">Didn't ask for this? Someone may have typed your email by mistake. You can ignore this email; nobody can sign in without the code.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 8px 0;font-family:${UI};font-size:12px;line-height:1.7;color:${C.text3};">
            Sent to {{ .Email }} by Onedesk, your tasks, notes and plans in one place.<br>
            <a href="mailto:onedesk.supportteam@gmail.com" style="color:${C.text3};">Help</a> &nbsp;·&nbsp;
            <a href="${SITE}/privacy" style="color:${C.text3};">Privacy</a> &nbsp;·&nbsp;
            <a href="${SITE}/terms" style="color:${C.text3};">Terms</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;

const here = new URL('.', import.meta.url);
writeFileSync(new URL('magic-link.html', here), email({ preheader: 'Your Onedesk sign-in code is inside.', title: 'Your sign-in code', lead: 'Use this code to sign in to Onedesk and see your own tasks, notes and plans.' }));
writeFileSync(new URL('confirm-signup.html', here), email({ preheader: 'Welcome to Onedesk. Your sign-in code is inside.', title: 'Welcome to Onedesk', lead: 'Your account is ready. Use this code to sign in for the first time.' }));
console.log('Wrote magic-link.html and confirm-signup.html. Subjects:', SUBJECTS);
