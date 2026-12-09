import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  createOAuthState,
  decryptToken,
  encryptToken,
  getAuthorizationUrl,
  isFacebookGraphToken,
  verifyOAuthState,
} from "../lib/meta/oauth";

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("NEXTAUTH_SECRET", "test-secret-with-enough-length");
  vi.stubEnv(
    "ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  );
  vi.stubEnv("INSTAGRAM_APP_ID", "2312651203006966");
});

describe("OAuth state and token encryption", () => {
  it("round-trips encrypted tokens", () => {
    const encrypted = encryptToken("long-lived-token");
    expect(encrypted).not.toBe("long-lived-token");
    expect(decryptToken(encrypted)).toBe("long-lived-token");
  });

  it("signs and verifies Instagram OAuth state", () => {
    const state = createOAuthState("workspace_123");
    expect(verifyOAuthState(state)?.workspaceId).toBe("workspace_123");
  });

  it("rejects tampered OAuth state", () => {
    const state = createOAuthState("workspace_123");
    expect(verifyOAuthState(`${state}tampered`)).toBeNull();
  });

  it("uses legacy Instagram Login URL when INSTAGRAM_LOGIN_CONFIG_ID is unset", () => {
    vi.stubEnv("INSTAGRAM_LOGIN_CONFIG_ID", "");
    const url = new URL(
      getAuthorizationUrl("https://openreply.bahadigital.io/api/instagram/callback", "st_1")
    );
    expect(url.origin + url.pathname).toBe("https://www.instagram.com/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("2312651203006966");
    expect(url.searchParams.get("state")).toBe("st_1");
    expect(isFacebookGraphToken("IGAA12345")).toBe(false);
  });

  it("uses Meta Unified Login URL when INSTAGRAM_LOGIN_CONFIG_ID is set", () => {
    vi.stubEnv("INSTAGRAM_LOGIN_CONFIG_ID", "1705009291358867");
    const url = new URL(
      getAuthorizationUrl("https://openreply.bahadigital.io/api/instagram/callback", "st_2")
    );
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe("2312651203006966");
    expect(url.searchParams.get("config_id")).toBe("1705009291358867");
    expect(url.searchParams.get("override_default_response_type")).toBe("true");
    expect(url.searchParams.get("prompt")).toBe("login");
    expect(url.searchParams.get("state")).toBe("st_2");
    expect(isFacebookGraphToken("EAAToken123")).toBe(true);
    expect(isFacebookGraphToken("IGAA12345")).toBe(false);
  });
});
