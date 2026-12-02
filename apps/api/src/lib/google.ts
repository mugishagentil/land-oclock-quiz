import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { googleClientId } from "./env.js";
import { HttpError } from "./errors.js";

/** Google's public signing keys (cached and refreshed by jose). Tests swap in their own keys. */
let keys: JWTVerifyGetKey | undefined;
const googleKeys = () => (keys ??= createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs")));
export function setGoogleKeysForTests(k: JWTVerifyGetKey | undefined) {
  keys = k;
}

export type GoogleProfile = { googleId: string; email: string; name: string; picture: string | null };

/**
 * Checks the ID token from the "Sign in with Google" button: signed by Google, issued for
 * our client ID, not expired, and the email is verified by Google.
 */
export async function verifyGoogleCredential(credential: string): Promise<GoogleProfile> {
  const clientId = googleClientId();
  if (!clientId) throw new HttpError(403, "FORBIDDEN", "Google sign-in isn't set up on this site");
  let payload;
  try {
    ({ payload } = await jwtVerify(credential, googleKeys(), {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      algorithms: ["RS256"],
      clockTolerance: 30,
    }));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Google sign-in failed. Please try again.");
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!payload.sub || !email || payload.email_verified !== true) {
    throw new HttpError(401, "UNAUTHORIZED", "Your Google account's email isn't verified");
  }
  const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : email.split("@")[0]!;
  const picture = typeof payload.picture === "string" && payload.picture.startsWith("https://") ? payload.picture : null;
  return { googleId: payload.sub, email, name: name.slice(0, 80), picture };
}
