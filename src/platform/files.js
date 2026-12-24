import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';
import { safeHref } from '../utils/textLinks';

/** Onedesk's own Android plugin (android/.../files): browser downloads do nothing inside an Android app. */
const files = platform === 'android' ? registerPlugin('DaybookFiles') : null;

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** A name every system accepts: no slashes, colons and the like. */
export const safeFileName = (name) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '') || 'Onedesk';

/**
 * Saves a file. True once it is saved, false when you changed your mind, and null when the
 * browser or Windows takes over from here and shows its own download or Save as window.
 */
export async function saveFile(blob, name) {
  if (files) {
    const { saved } = await files.save({ name, type: blob.type, data: await toBase64(blob) });
    return saved;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}

const desktop = typeof window !== 'undefined' ? window.daybookDesktop : undefined;

/**
 * Opens a file in the app that shows it: on a phone the phone's app for it, on Windows the program
 * Windows uses for that kind of file, in a browser a new tab for what browsers show (pictures, PDFs,
 * text, video, sound). Returns false when nothing here can open it, so the caller can offer to save it.
 */
export async function openFile(blob, name) {
  if (files) {
    try {
      await files.open({ name, type: blob.type, data: await toBase64(blob) });
      return true;
    } catch (err) {
      if (err?.code === 'NO_APP') return false;
      throw err;
    }
  }
  if (desktop?.openFile) {
    const problem = await desktop.openFile(name, await blob.arrayBuffer());
    if (problem) throw new Error(problem);
    return true;
  }
  // A tab opened from here has Onedesk's own address, so a web page or SVG picture would run as Onedesk: only
  // kinds that can't run scripts open in a tab; the rest are saved instead.
  const type = (blob.type || '').toLowerCase();
  const safe = /^(image\/(png|jpe?g|gif|webp|bmp|avif)|video\/|audio\/|text\/(plain|csv))/.test(type) || type === 'application/pdf';
  if (!safe) return false;
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

let lastOpened = { to: '', at: 0 };

/** Opens a web address in the default browser (a new tab when Onedesk is in a browser itself), or an email address in the mail app. */
export async function openLink(url) {
  const to = safeHref(url);
  if (!to) throw new Error("This link isn't a web address.");
  // A double click opens it once.
  const now = Date.now();
  if (lastOpened.to === to && now - lastOpened.at < 500) return undefined;
  lastOpened = { to, at: now };
  if (files) return files.openLink({ url: to });
  if (/^mailto:/i.test(to)) window.location.href = to; // a new tab would stay behind, empty
  else window.open(to, '_blank', 'noopener');
  return undefined;
}

/**
 * The Share button: hands a file to the system's own Share window: the phone's Share screen on
 * Android, Windows' Share window in the Windows app, the browser's where it has one. Resolves
 * false when you closed it without sharing, true otherwise; throws with a message when it can't.
 */
export const shareFile = (blob, name, title = name) => shareFiles([{ blob, name }], title);

/** Shares several files at once, the same way as shareFile. list: [{ blob, name }]. */
export async function shareFiles(list, title = list[0]?.name) {
  if (files) {
    const parts = await Promise.all(list.map(async ({ blob, name }) => ({ name, type: blob.type, data: await toBase64(blob) })));
    await files.share({ title, files: parts });
    return true;
  }
  if (desktop?.shareFiles) {
    const parts = await Promise.all(list.map(async ({ blob, name }) => ({ name, data: await blob.arrayBuffer() })));
    return desktopAnswer(await desktop.shareFiles(parts, title));
  }
  const made = list.map(({ blob, name }) => new File([blob], name, { type: blob.type }));
  if (!navigator.canShare?.({ files: made })) throw new Error('This browser has no Share window. Save a copy and send that instead.');
  return browserShare({ files: made, title });
}

/** Shares text (a login's details) the same way as shareFile. */
export async function shareText(text, title = 'Onedesk') {
  if (files) {
    await files.share({ title, text });
    return true;
  }
  if (desktop?.shareText) return desktopAnswer(await desktop.shareText(text, title));
  if (!navigator.share) throw new Error('This browser has no Share window.');
  return browserShare({ text, title });
}

/** Whether there is a Share window here at all (phones, Windows, and browsers with one). */
export const canShare = () => Boolean(files || desktop?.shareFiles || (typeof navigator !== 'undefined' && navigator.share));

function desktopAnswer(answer) {
  if (answer === 'shared') return true;
  if (answer === 'closed') return false;
  throw new Error(answer);
}

async function browserShare(data) {
  try {
    await navigator.share(data);
    return true;
  } catch (err) {
    if (err?.name === 'AbortError') return false;
    throw err;
  }
}
