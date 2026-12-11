"use client";

import { useSearchParams } from "next/navigation";

const MESSAGES: Record<
  string,
  { tone: "error" | "warning" | "success"; title: string; detail: string }
> = {
  denied: {
    tone: "warning",
    title: "YouTube connection cancelled",
    detail:
      "You declined the Google permission prompt. Start again and approve YouTube access to enable comment automations.",
  },
  forbidden: {
    tone: "error",
    title: "Not permitted",
    detail:
      "Only workspace owners and admins can connect a YouTube channel.",
  },
  missing_params: {
    tone: "error",
    title: "Incomplete YouTube callback",
    detail:
      "The OAuth callback was missing required parameters. Click Connect YouTube Channel to try again.",
  },
  invalid_state: {
    tone: "error",
    title: "YouTube login expired",
    detail:
      "The authorization link expired before completion. Click Connect YouTube Channel to start a fresh attempt.",
  },
  failed: {
    tone: "error",
    title: "Could not connect YouTube channel",
    detail:
      "Make sure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set, YouTube Data API v3 is enabled, and your Google email is an approved test user.",
  },
};

const TONE_CLASSES = {
  error: "border-error/20 bg-error/10 text-error",
  warning: "border-warning/20 bg-warning/10 text-warning",
  success: "border-success/20 bg-success/10 text-success",
};

export function YouTubeConnectNotice() {
  const searchParams = useSearchParams();
  const status = searchParams.get("youtube");

  if (!status) return null;

  const msg = MESSAGES[status] ?? MESSAGES.failed;
  return (
    <div
      role="alert"
      className={`rounded border p-4 text-sm ${TONE_CLASSES[msg.tone]}`}
    >
      <p className="font-semibold">{msg.title}</p>
      <p className="mt-1 opacity-90">{msg.detail}</p>
    </div>
  );
}
