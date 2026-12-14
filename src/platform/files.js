import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';

/** Daybook's own Android plugin (android/.../files): browser downloads do nothing inside an Android app. */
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
  name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '') || 'Daybook';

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
