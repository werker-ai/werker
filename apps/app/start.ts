import { request_body_limit } from '@werkerai/domain';

/**
 * Starts the built web app. adapter-node takes its request body limit
 * only from BODY_SIZE_LIMIT, so it is set here from the attachment
 * limits rather than by whoever hosts Werker. `pnpm start` and
 * deploy/start.ts both start the app through this file.
 */
process.env.BODY_SIZE_LIMIT ??= String(request_body_limit);

// A path in a variable: the build does not exist until `vp build`.
const server = './build/index.js';

await import(server);
