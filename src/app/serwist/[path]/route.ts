import { createSerwistRoute } from '@serwist/turbopack';

// Serves the bundled service worker at /serwist/sw.js (Next.js 16 + Turbopack, no webpack plugin).
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
  },
);
