import type { NextConfig } from 'next';
const config: NextConfig = { devIndicators: false, outputFileTracingIncludes: { '/account/materials/api': ['./scripts/material-pdf-worker.mjs', './node_modules/pdfjs-dist/package.json', './node_modules/pdfjs-dist/legacy/build/**/*', './node_modules/pdfjs-dist/cmaps/**/*', './node_modules/pdfjs-dist/standard_fonts/**/*', './node_modules/@napi-rs/canvas/**/*', './node_modules/@napi-rs/canvas-linux*/**/*'] }, logging: { incomingRequests: { ignore: [/^\/auth\/confirm(?:[/?]|$)/] } } };
export default config;
