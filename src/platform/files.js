import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';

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
  if (!/^(image|video|audio|text)\//.test(blob.type) && blob.type !== 'application/pdf') return false;
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Opens a web address in the browser: on Android the phone's own, elsewhere a new tab or the default browser. */
export async function openLink(url) {
  if (files) return files.openLink({ url });
  window.open(url, '_blank', 'noopener');
  return undefined;
}
