import type { NextConfig } from 'next';
const config: NextConfig = { devIndicators: false, logging: { incomingRequests: { ignore: [/^\/auth\/confirm(?:[/?]|$)/] } } };
export default config;
