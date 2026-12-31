/**
 * Where the game server lives.
 * - Set VITE_SERVER_URL when website and server are hosted separately.
 * - During development the server runs next to Vite on port 2567.
 * - Otherwise the server that delivered this page is also the game server.
 */
export const SERVER_URL: string = (
  import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:2567` : location.origin)
).replace(/\/$/, "");
