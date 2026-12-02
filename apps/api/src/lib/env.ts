/** Typed access to environment variables, read lazily so tests can set them first. */
export const isProd = () => process.env.NODE_ENV === "production";
export const isTest = () => process.env.NODE_ENV === "test";

export function jwtSecret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) {
    throw new Error("JWT_SECRET must be set to a random string of at least 32 characters");
  }
  return new TextEncoder().encode(s);
}

/** Public site address, used in emailed links. No trailing slash. */
export const appUrl = () => (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");

/** Google OAuth web client ID (public). Unset = Google sign-in is off. */
export const googleClientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || null;
