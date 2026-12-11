import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  decryptToken,
  encryptToken,
  getGoogleAuthorizationUrl,
  getValidYouTubeAccessToken,
} from "../lib/youtube/oauth";

const originalFetch = global.fetch;

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv(
    "ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  );
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-google-client-secret");
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("YouTube OAuth token helper", () => {
  it("builds Google authorization URL with offline consent and youtube scopes", () => {
    const url = new URL(
      getGoogleAuthorizationUrl("https://openreply.example.com/api/youtube/callback", "state_yt")
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("test-google-client-id.apps.googleusercontent.com");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("scope")).toContain("youtube.force-ssl");
    expect(url.searchParams.get("state")).toBe("state_yt");
  });

  it("decrypts and returns a still-valid access token without refreshing", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const persistToken = vi.fn(async () => {});
    const account = {
      id: "yt_acc_1",
      accessToken: encryptToken("ya29.valid-access-token"),
      refreshToken: encryptToken("1//refresh-token"),
      tokenExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };

    const token = await getValidYouTubeAccessToken(account, { persistToken });
    expect(token).toBe("ya29.valid-access-token");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(persistToken).not.toHaveBeenCalled();
  });

  it("refreshes, re-encrypts, and persists an expired access token", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        access_token: "ya29.refreshed-token",
        expires_in: 3600,
      }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    let persistedEncrypted = "";
    let persistedExpiry: Date | null = null;
    const persistToken = vi.fn(async (_id: string, encrypted: string, expiresAt: Date) => {
      persistedEncrypted = encrypted;
      persistedExpiry = expiresAt;
    });

    const account = {
      id: "yt_acc_2",
      accessToken: encryptToken("ya29.expired-token"),
      refreshToken: encryptToken("1//valid-refresh"),
      tokenExpiresAt: new Date(Date.now() - 60 * 1000),
    };

    const token = await getValidYouTubeAccessToken(account, { persistToken });
    expect(token).toBe("ya29.refreshed-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(persistToken).toHaveBeenCalledTimes(1);
    expect(decryptToken(persistedEncrypted)).toBe("ya29.refreshed-token");
    expect(persistedExpiry).not.toBeNull();
    expect(decryptToken(account.accessToken)).toBe("ya29.refreshed-token");
  });

  it("forces refresh when forceRefresh is true even if expiry is in the future", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        access_token: "ya29.force-refreshed",
        expires_in: 3600,
      }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const persistToken = vi.fn(async () => {});
    const account = {
      id: "yt_acc_3",
      accessToken: encryptToken("ya29.stale-revoked"),
      refreshToken: encryptToken("1//refresh-3"),
      tokenExpiresAt: new Date(Date.now() + 45 * 60 * 1000),
    };

    const token = await getValidYouTubeAccessToken(account, {
      forceRefresh: true,
      persistToken,
    });
    expect(token).toBe("ya29.force-refreshed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(persistToken).toHaveBeenCalledTimes(1);
  });
});
