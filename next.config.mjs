// Sent with every response, static files included. Keeps other sites from framing the app
// (clickjacking) and browsers from guessing content types. Vercel already sends HSTS.
export const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  // The planner's lists record voice notes; the microphone stays off for other origins and frames.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
];

// The voice test and the book pages run a speech model in the browser. Cross-origin isolation lets them use every core
// (SharedArrayBuffer); `credentialless` still loads the CDN and Hugging Face files, which send CORS.
// Only Books' pages get it (the library links to them with plain links, so they load fresh with it).
export const voiceTestHeaders = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
];

// The planner's old pages became tabs of /todos (Nov 2026). Old bookmarks and links land there; a
// redirect keeps its query string, so /todos/lists?list=…&item=… still opens that item.
export const plannerRedirects = [
  ...['stats', 'lists', 'review', 'goals', 'search'].map((page) => ({ source: `/todos/${page}`, destination: '/todos', permanent: false })),
  { source: '/planner-next', destination: '/todos', permanent: false },
];

// The movie app's old pages became four tabs under /reel-radar (Dec 2026). The query is kept,
// so /search?q=… searches and /person/1 opens that person.
const RR = '/reel-radar';
export const movieRedirects = [
  ...['discover', 'search', 'similar'].map((page) => ({ source: `/${page}`, destination: `${RR}/find`, permanent: false })),
  { source: '/watchlist', destination: `${RR}/library`, permanent: false },
  ...['watched', 'dismissed'].map((tab) => ({ source: `/${tab}`, destination: `${RR}/library?tab=${tab}`, permanent: false })),
  { source: '/analysis', destination: `${RR}/stats`, permanent: false },
  { source: '/recommendations', destination: RR, permanent: false },
  { source: '/person/:id', destination: `${RR}/person/:id`, permanent: false },
];

// Money became Now, Month and Future (Dec 2026). A link to a month opens it under Month.
export const moneyRedirects = [
  { source: '/money', has: [{ type: 'query', key: 'month', value: '(?<m>\\d{4}-\\d{2})' }], destination: '/money/month', permanent: false },
  { source: '/money/savings/table', destination: '/money/savings/details', permanent: false },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { remotePatterns: [{ protocol: 'https', hostname: 'image.tmdb.org' }] },
  async redirects() {
    return [...plannerRedirects, ...movieRedirects, ...moneyRedirects];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/books/:id', headers: voiceTestHeaders },
    ];
  },
};
export default nextConfig;
