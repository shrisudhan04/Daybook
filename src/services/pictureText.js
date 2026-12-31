/** Reads the words in a picture, on this device: the picture is sent nowhere. English and other Latin letters. */
import core from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import english from '../assets/ocr/eng.bin?url';

const SMALL = 1600; // a small screenshot reads better made larger

/** The picture on white, larger when it is small. */
async function ready(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(3, Math.max(1, SMALL / Math.max(img.naturalWidth, 1)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Lines as read, without the empty ones doubled. */
export const cleanText = (text) => text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** The text of the picture at this address. `onProgress` hears how far it is, from 0 to 1. */
export const readPicture = (url, onProgress) => readPages([() => ready(url)], { onProgress });

/** The text of a scan's pages. Each of `pages` gives its canvas; once `enough(text)` says so the rest are left out. */
export async function readPages(pages, { onProgress, enough } = {}) {
  const { createWorker } = await import('tesseract.js');
  const full = (path) => new URL(path, window.location.href).href;
  const worker = await createWorker('eng', 1, {
    // It asks for langPath/eng.traineddata.gz: after a # that part is ignored, so it gets our own file.
    langPath: `${full(english)}#`,
    workerPath: full(workerPath),
    corePath: full(core),
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m) => m.status === 'recognizing text' && onProgress?.(m.progress),
  });
  try {
    let text = '';
    for (const page of pages) {
      text = cleanText(`${text}\n${(await worker.recognize(await page())).data.text}`);
      if (enough?.(text)) break;
    }
    return text;
  } finally {
    await worker.terminate();
  }
}
