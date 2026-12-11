"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import YTVideoPicker, {
  type PickedYouTubeVideo,
} from "@/components/youtube/yt-video-picker";
import KeywordInput from "@/components/keyword-input";
import YTCampaignPreview from "@/components/youtube/yt-campaign-preview";

interface YouTubeChannelOption {
  id: string;
  channelId: string;
  title: string;
  customUrl: string | null;
}

function NewYouTubeAutomationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [channels, setChannels] = useState<YouTubeChannelOption[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    searchParams.get("accountId") || ""
  );

  const [name, setName] = useState("");
  const [targetVideo, setTargetVideo] = useState<string | null>(
    searchParams.get("videoId")
  );
  const [targetVideoMeta, setTargetVideoMeta] =
    useState<PickedYouTubeVideo | null>(null);
  const [matchAnyVideo, setMatchAnyVideo] = useState(
    !searchParams.get("videoId")
  );

  const [keywords, setKeywords] = useState<string[]>([]);
  const [matchMode, setMatchMode] = useState<"whole" | "substring" | "any">(
    "whole"
  );

  const [replyMode, setReplyMode] = useState<"TEMPLATE" | "AI_GENERATED">(
    "TEMPLATE"
  );
  const [templates, setTemplates] = useState<string[]>([""]);
  const [aiInstructions, setAiInstructions] = useState("");
  const [aiModel, setAiModel] = useState("gemini-2.0-flash");

  const [trackedLink, setTrackedLink] = useState("");

  const [subscriberGate, setSubscriberGate] = useState(false);
  const [notSubscribedMessage, setNotSubscribedMessage] = useState(
    "Subscribe to the channel and comment again to get the link!"
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/youtube/channels")
      .then((res) => res.json())
      .then((list) => {
        if (Array.isArray(list)) {
          setChannels(list);
          if (!selectedAccountId && list.length > 0) {
            setSelectedAccountId(list[0].id);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingChannels(false));
  }, [selectedAccountId]);

  const handleSubmit = async () => {
    setError(null);
    if (!selectedAccountId) {
      return setError("Connect a YouTube channel first");
    }
    if (!name.trim()) return setError("Please enter an automation name");
    if (!matchAnyVideo && !targetVideo) {
      return setError("Please select a target video or enable Match any video");
    }
    if (matchMode !== "any" && keywords.length === 0) {
      return setError("Please enter at least one trigger keyword");
    }
    const cleanTemplates = templates.map((t) => t.trim()).filter(Boolean);
    if (replyMode === "TEMPLATE" && cleanTemplates.length === 0) {
      return setError("Please write at least one reply template");
    }

    setSaving(true);
    try {
      const res = await fetch("/api/youtube/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtubeAccountId: selectedAccountId,
          name: name.trim(),
          videoId: matchAnyVideo ? null : targetVideo,
          videoTitle: matchAnyVideo ? null : targetVideoMeta?.title ?? null,
          videoThumbnail: matchAnyVideo
            ? null
            : targetVideoMeta?.thumbnailUrl ?? null,
          matchAnyVideo,
          keywords: matchMode === "any" ? [] : keywords,
          matchAnyWord: matchMode === "any",
          wholeWordMatch: matchMode === "whole",
          replyMode,
          replyTemplates: cleanTemplates,
          aiPrompt: replyMode === "AI_GENERATED" ? aiInstructions : null,
          aiModel,
          requireSubscribe: subscriberGate,
          notSubscribedReply: subscriberGate ? notSubscribedMessage : null,
          destinationUrl: trackedLink.trim() || undefined,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not create automation");
      }
      router.push("/youtube/automations");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save automation"
      );
    } finally {
      setSaving(false);
    }
  };

  if (!loadingChannels && channels.length === 0) {
    return (
      <div className="panel rounded p-8 text-center max-w-lg mx-auto">
        <h1 className="text-lg font-semibold text-foreground">
          Connect a YouTube channel first
        </h1>
        <p className="text-sm text-muted mt-2">
          You need at least one connected YouTube channel before creating a
          comment reply automation.
        </p>
        <a
          href="/api/youtube/connect"
          className="mt-5 inline-block rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
        >
          Connect YouTube Channel
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">
          New YouTube Automation
        </h1>
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={saving}
          className="rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? "Saving..." : "Create Automation"}
        </button>
      </div>

      {error && (
        <div className="rounded border border-error/20 bg-error/10 p-3 text-sm text-error">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6 min-w-0">
          <div className="panel rounded p-6 space-y-5">
            {channels.length > 0 && (
              <div>
                <label className="text-sm font-semibold text-foreground block mb-2">
                  YouTube Channel
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => {
                    setSelectedAccountId(e.target.value);
                    setTargetVideo(null);
                    setTargetVideoMeta(null);
                  }}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent/40 focus:outline-none"
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title} {ch.customUrl ? `(${ch.customUrl})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">
                Automation Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. PROFIT Calculator Link Auto-Reply"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent/40 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">
                Target Video
              </label>
              <label className="flex items-center gap-2 mb-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={matchAnyVideo}
                  onChange={(e) => setMatchAnyVideo(e.target.checked)}
                />
                <span className="text-sm text-muted">
                  Match any recent video on this channel
                </span>
              </label>
              {!matchAnyVideo && (
                <YTVideoPicker
                  accountId={selectedAccountId || null}
                  value={targetVideo}
                  onChange={(vid, meta) => {
                    setTargetVideo(vid);
                    setTargetVideoMeta(meta ?? null);
                  }}
                />
              )}
            </div>

            <div>
              <label className="text-sm font-semibold text-foreground block mb-2">
                Trigger Keywords
              </label>
              <select
                value={matchMode}
                onChange={(e) =>
                  setMatchMode(e.target.value as "whole" | "substring" | "any")
                }
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground mb-2"
              >
                <option value="whole">Exact word match</option>
                <option value="substring">Partial match</option>
                <option value="any">Any comment</option>
              </select>
              {matchMode !== "any" && (
                <KeywordInput keywords={keywords} onChange={setKeywords} />
              )}
            </div>

            <div className="border-t border-border pt-4">
              <label className="text-sm font-semibold text-foreground block mb-2">
                Reply Configuration
              </label>
              <div className="flex gap-4 mb-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    checked={replyMode === "TEMPLATE"}
                    onChange={() => setReplyMode("TEMPLATE")}
                  />
                  Template Mode
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    checked={replyMode === "AI_GENERATED"}
                    onChange={() => setReplyMode("AI_GENERATED")}
                  />
                  AI Mode
                </label>
              </div>

              {replyMode === "TEMPLATE" ? (
                <div className="space-y-2">
                  {templates.map((tpl, idx) => (
                    <textarea
                      key={idx}
                      value={tpl}
                      onChange={(e) => {
                        const next = [...templates];
                        next[idx] = e.target.value;
                        setTemplates(next);
                      }}
                      placeholder="Thanks {username}! Here is the free resource: {link}"
                      className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground h-20"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => setTemplates([...templates, ""])}
                    className="text-xs text-accent hover:underline"
                  >
                    + Add reply variant
                  </button>
                  <p className="text-xs text-muted">
                    Variables: {"{username}, {link}, {video_title}"}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <select
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
                  >
                    <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                    <option value="gpt-4o-mini">GPT-4o Mini</option>
                  </select>
                  <textarea
                    value={aiInstructions}
                    onChange={(e) => setAiInstructions(e.target.value)}
                    placeholder="Instructions for AI replies (tone, language, call to action)..."
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground h-28"
                  />
                </div>
              )}
            </div>

            <div className="border-t border-border pt-4 space-y-3">
              <div>
                <label className="text-sm font-semibold text-foreground block mb-1">
                  Tracked Destination Link (optional)
                </label>
                <input
                  type="url"
                  value={trackedLink}
                  onChange={(e) => setTrackedLink(e.target.value)}
                  placeholder="https://codscale.io/ar/founder-blog/cod-profit-leak-calculator"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent/40 focus:outline-none"
                />
                <p className="text-xs text-muted mt-1">
                  OpenReply generates a short tracked link and substitutes it for{" "}
                  <code>{"{link}"}</code>.
                </p>
              </div>

              <label className="flex items-center gap-2 text-sm text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={subscriberGate}
                  onChange={(e) => setSubscriberGate(e.target.checked)}
                />
                Require commenter to be subscribed (optional)
              </label>

              {subscriberGate && (
                <textarea
                  value={notSubscribedMessage}
                  onChange={(e) => setNotSubscribedMessage(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground h-16"
                />
              )}
            </div>
          </div>
        </div>

        <YTCampaignPreview
          replyText={
            replyMode === "TEMPLATE"
              ? templates[0] || ""
              : aiInstructions || "AI reply preview..."
          }
          trackedLink={trackedLink || undefined}
        />
      </div>
    </div>
  );
}

export default function NewYouTubeAutomationPage() {
  return (
    <Suspense
      fallback={
        <div className="panel h-64 rounded p-8 text-sm text-muted">
          Loading builder...
        </div>
      }
    >
      <NewYouTubeAutomationForm />
    </Suspense>
  );
}
