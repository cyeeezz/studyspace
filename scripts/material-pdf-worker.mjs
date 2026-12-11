import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// PDF.js requires factory URLs ending in '/'; Node accepts forward slashes in Windows paths.
const packageDirectory = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')).replaceAll('\\', '/');
const task = getDocument({
  cMapUrl: packageDirectory + '/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: packageDirectory + '/standard_fonts/',
  data: workerData.bytes,
  stopAtErrors: true,
  disableFontFace: true,
  useSystemFonts: false,
  useWasm: false,
  useWorkerFetch: false,
  enableXfa: false,
});
try {
  const pdf = await task.promise;
  if (pdf.numPages > workerData.pageLimit) {
    parentPort.postMessage({ error: 'limit' });
  } else {
    const pages = [];
    let count = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const stream = page.streamTextContent().getReader();
      let text = '';
      try {
        while (true) {
          const { value, done } = await stream.read();
          if (done) break;
          for (const item of value.items) {
            if (!('str' in item)) continue;
            const separator = item.hasEOL ? '\n' : ' ';
            count += item.str.length + separator.length;
            if (count > workerData.textLimit) throw new RangeError('text limit');
            text += item.str + separator;
          }
        }
      } finally {
        await stream.cancel().catch(() => {});
        page.cleanup();
      }
      pages.push(text);
    }
    parentPort.postMessage({ pages });
  }
} catch (error) {
  parentPort.postMessage({
    error: error?.name === 'PasswordException' ? 'encrypted' :
      error instanceof RangeError ? 'limit' : 'unreadable',
  });
} finally {
  await task.destroy().catch(() => {});
}
