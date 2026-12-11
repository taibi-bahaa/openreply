import { requireEnv } from "@/lib/env";
import { encryptToken, decryptToken, createOAuthState, verifyOAuthState } from "@/lib/meta/oauth";
import { prisma } from "@/lib/db/client";

// Re-export shared OAuth utilities
export { encryptToken, decryptToken, createOAuthState, verifyOAuthState };

const GOOGLE_OAUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export interface YouTubeTokenAccount {
  id: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: Date | null;
}

export interface GetValidTokenOptions {
  forceRefresh?: boolean;
  persistToken?: (accountId: string, encryptedAccessToken: string, expiresAt: Date) => Promise<void>;
}

/**
 * Returns a valid plaintext Google OAuth access token for a connected YouTubeAccount.
 * Decrypts the stored AES-256-GCM token and transparently refreshes + persists it
 * when expired, within 5 minutes of expiry, or when `forceRefresh` is requested.
 */
export async function getValidYouTubeAccessToken(
  account: YouTubeTokenAccount,
  options: GetValidTokenOptions = {}
): Promise<string> {
  const needsRefresh =
    options.forceRefresh === true ||
    !account.tokenExpiresAt ||
    account.tokenExpiresAt.getTime() - Date.now() <= TOKEN_REFRESH_BUFFER_MS;

  if (!needsRefresh) {
    return decryptToken(account.accessToken);
  }

  if (!account.refreshToken) {
    if (!options.forceRefresh) {
      return decryptToken(account.accessToken);
    }
    throw new Error("YouTube refresh token is missing; please reconnect the channel.");
  }

  const plainRefresh = decryptToken(account.refreshToken);
  const { accessToken, expiresIn } = await refreshGoogleToken(plainRefresh);
  const encryptedAccessToken = encryptToken(accessToken);
  const newExpiry = new Date(Date.now() + expiresIn * 1000);

  if (options.persistToken) {
    await options.persistToken(account.id, encryptedAccessToken, newExpiry);
  } else {
    await prisma.youTubeAccount.update({
      where: { id: account.id },
      data: {
        accessToken: encryptedAccessToken,
        tokenExpiresAt: newExpiry,
      },
    });
  }

  // Keep the caller's in-memory snapshot in sync across sequential API calls.
  account.accessToken = encryptedAccessToken;
  account.tokenExpiresAt = newExpiry;

  return accessToken;
}

export function getGoogleAuthorizationUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: requireEnv("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/userinfo.email",
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `${GOOGLE_OAUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(
  code: string,
  redirectUri: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const body = new URLSearchParams({
    client_id: requireEnv("GOOGLE_CLIENT_ID"),
    client_secret: requireEnv("GOOGLE_CLIENT_SECRET"),
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(
      `Token exchange failed: ${error.error_description || error.error || JSON.stringify(error)}`
    );
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
  };
}

export async function refreshGoogleToken(
  refreshToken: string
): Promise<{ accessToken: string; expiresIn: number }> {
  const body = new URLSearchParams({
    client_id: requireEnv("GOOGLE_CLIENT_ID"),
    client_secret: requireEnv("GOOGLE_CLIENT_SECRET"),
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(
      `Token refresh failed: ${error.error_description || error.error || JSON.stringify(error)}`
    );
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in,
  };
}
