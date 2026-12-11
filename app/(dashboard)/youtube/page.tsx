"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import StatCard from "@/components/stat-card";
import YTSubscriberChart from "@/components/youtube/yt-subscriber-chart";
import YTVideoAnalytics from "@/components/youtube/yt-video-analytics";
import YTQuotaBar from "@/components/youtube/yt-quota-bar";

interface YouTubeChannelSummary {
  id: string;
  channelId: string;
  title: string;
  customUrl: string | null;
  thumbnailUrl: string | null;
  subscriberCount: number;
  videoCount: number;
  connectedAt: string;
}

interface YouTubeOverviewData {
  channels: YouTubeChannelSummary[];
  selectedChannel: YouTubeChannelSummary | null;
  stats: {
    subscribers: number;
    totalViews: number;
    videoCount: number;
    totalAutomations: number;
    activeAutomations: number;
    repliesToday: number;
    repliesWeek: number;
    repliesMonth: number;
    totalReplies: number;
    failedMonth: number;
    skippedMonth: number;
    linkClicks: number;
    ctr: string;
  };
  dailyReplies: { date: string; count: number }[];
  subscriberHistory: { date: string; subscriberCount: number }[];
  topKeywords: { keyword: string; count: number }[];
  videos: Array<{
    id: string;
    title: string;
    thumbnail: string;
    views: number;
    likes: number;
    comments: number;
    linkClicks: number;
    ctr: string;
    activeAutomations: number;
    publishedAt: string;
  }>;
  recentLogs: Array<{
    id: string;
    videoId: string;
    videoTitle: string;
    authorName: string;
    commentText: string;
    replyText: string;
    replyMode: string;
    matchedKeyword: string | null;
    status: string;
    repliedAt: string;
    automationName: string;
  }>;
  quota: {
    used: number;
    budget: number;
    remaining: number;
  };
  syncWarning: string | null;
}

export default function YouTubeOverviewPage() {
  const [data, setData] = useState<YouTubeOverviewData | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(
    async (accountId?: string, sync = false) => {
      if (sync) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const params = new URLSearchParams();
        if (accountId) params.set("accountId", accountId);
        if (sync) params.set("sync", "1");
        const res = await fetch(
          `/api/youtube/overview${params.size ? `?${params}` : ""}`
        );
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(payload.error || "Could not load YouTube overview");
        }
        setData(payload.data);
        if (!accountId && payload.data.selectedChannel?.id) {
          setSelectedAccountId(payload.data.selectedChannel.id);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load YouTube dashboard"
        );
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview(selectedAccountId || undefined, false);
  }, [selectedAccountId, loadOverview]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="panel rounded p-4 h-24 sm:p-5">
              <div className="h-4 w-16 bg-surface-hover rounded" />
              <div className="mt-3 h-6 w-20 bg-surface-hover/60 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="panel rounded p-8 text-center">
        <p className="text-sm text-error">{error}</p>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void loadOverview(selectedAccountId || undefined, false)}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-hover"
          >
            Retry
          </button>
          <a
            href="/api/youtube/connect"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Connect YouTube Channel
          </a>
        </div>
      </div>
    );
  }

  if (!data || !data.selectedChannel) {
    return (
      <div className="panel rounded p-10 text-center max-w-xl mx-auto">
        <h1 className="text-xl font-bold text-foreground">
          Connect your YouTube channel
        </h1>
        <p className="mt-2 text-sm text-muted">
          Automate keyword-triggered YouTube comment replies, share tracked links,
          and monitor live video analytics and API quota usage.
        </p>
        <a
          href="/api/youtube/connect"
          className="mt-6 inline-block rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover transition-colors"
        >
          Connect YouTube Channel
        </a>
      </div>
    );
  }

  const channel = data.selectedChannel;
  const maxDaily = Math.max(...data.dailyReplies.map((d) => d.count), 1);

  return (
    <div className="space-y-6">
      {/* Header matching Instagram Dashboard */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {channel.thumbnailUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={channel.thumbnailUrl}
              alt={channel.title}
              className="w-12 h-12 rounded-full border border-border object-cover shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-accent/15 text-accent font-bold flex items-center justify-center shrink-0">
              {channel.title.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-foreground truncate sm:text-2xl">
                {channel.title}
              </h1>
              {channel.customUrl && (
                <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted">
                  {channel.customUrl}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {data.stats.subscribers.toLocaleString()} subscribers ·{" "}
              {data.stats.videoCount.toLocaleString()} videos ·{" "}
              <Link href="/youtube/logs" className="text-accent hover:underline">
                See reply logs
              </Link>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.channels.length > 1 && (
            <select
              value={channel.id}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              {data.channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.title} {ch.customUrl ? `(${ch.customUrl})` : ""}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void loadOverview(channel.id, true)}
            className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-surface-hover disabled:opacity-50 transition-colors"
          >
            {syncing ? "Syncing..." : "Sync Channel"}
          </button>
          <a
            href="/api/youtube/connect"
            className="rounded-lg border border-border px-3.5 py-2 text-xs font-medium text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            + Add Channel
          </a>
          <Link
            href="/youtube/automations/new"
            className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover transition-colors"
          >
            New Automation
          </Link>
        </div>
      </div>

      {data.syncWarning && (
        <div className="rounded border border-warning/25 bg-warning/10 px-4 py-3 text-xs text-warning">
          {data.syncWarning}
        </div>
      )}

      {/* 6 KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        <StatCard
          label="Subscribers"
          value={data.stats.subscribers.toLocaleString()}
        />
        <StatCard
          label="Total Views"
          value={data.stats.totalViews.toLocaleString()}
        />
        <StatCard
          label="Active Rules"
          value={`${data.stats.activeAutomations} / ${data.stats.totalAutomations}`}
        />
        <StatCard
          label="Replies Today"
          value={data.stats.repliesToday}
        />
        <StatCard
          label="Link Clicks"
          value={data.stats.linkClicks.toLocaleString()}
        />
        <StatCard label="Avg CTR" value={data.stats.ctr} />
      </div>

      {/* Daily YouTube API Quota Bar */}
      <YTQuotaBar used={data.quota.used} limit={data.quota.budget} />

      {/* 7-Day Replies Chart + Top Keywords */}
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="panel rounded p-4 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Automated Replies (Last 7 Days)
              </h2>
              <p className="text-xs text-muted mt-0.5">
                {data.stats.repliesMonth} sent this month ·{" "}
                {data.stats.skippedMonth} skipped · {data.stats.failedMonth}{" "}
                failed
              </p>
            </div>
            <Link
              href="/youtube/automations"
              className="text-xs text-accent hover:underline"
            >
              Manage rules
            </Link>
          </div>
          <div className="flex items-end gap-2 h-40 pt-4">
            {data.dailyReplies.map((d) => {
              const pct = Math.max((d.count / maxDaily) * 100, d.count > 0 ? 8 : 2);
              return (
                <div
                  key={d.date}
                  className="flex-1 flex flex-col items-center gap-2 h-full justify-end"
                >
                  <span className="text-[11px] font-medium text-muted">
                    {d.count}
                  </span>
                  <div className="w-full bg-surface-hover rounded-t h-full flex items-end overflow-hidden">
                    <div
                      className="w-full bg-accent rounded-t transition-all"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-zinc-500">
                    {new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, {
                      weekday: "short",
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel rounded p-4 sm:p-6">
          <h2 className="text-sm font-semibold text-foreground mb-4">
            Top Triggered Keywords
          </h2>
          {data.topKeywords.length === 0 ? (
            <p className="text-xs text-muted py-6 text-center">
              No keyword matches logged yet. Create an automation and comment on
              your video to test!
            </p>
          ) : (
            <div className="space-y-3">
              {data.topKeywords.map((kw) => (
                <div
                  key={kw.keyword}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="rounded bg-surface-hover px-2 py-0.5 text-xs font-medium text-foreground">
                    {kw.keyword}
                  </span>
                  <span className="text-xs font-semibold text-muted">
                    {kw.count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Subscriber Growth Chart (when snapshots exist) */}
      {data.subscriberHistory.length > 1 && (
        <YTSubscriberChart data={data.subscriberHistory} />
      )}

      {/* Recent Reply Activity */}
      <div className="panel rounded p-4 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-foreground">
            Recent Reply Activity
          </h2>
          <Link href="/youtube/logs" className="text-xs text-accent hover:underline">
            View all logs
          </Link>
        </div>
        {data.recentLogs.length === 0 ? (
          <p className="text-sm text-muted py-6 text-center">
            No automated replies yet. The unified background worker polls active
            YouTube automations every 3 minutes.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {data.recentLogs.map((log) => (
              <div
                key={log.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="text-foreground font-medium truncate">
                    @{log.authorName}{" "}
                    <span className="text-xs font-normal text-muted">
                      on {log.videoTitle}
                    </span>
                  </p>
                  <p className="text-xs text-muted truncate mt-0.5">
                    &ldquo;{log.commentText}&rdquo; → {log.replyText || log.status}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full ${
                      log.status === "SENT"
                        ? "bg-success/15 text-success"
                        : log.status.startsWith("SKIPPED")
                        ? "bg-warning/15 text-warning"
                        : "bg-error/15 text-error"
                    }`}
                  >
                    {log.status}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {new Date(log.repliedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Channel Videos Table */}
      <YTVideoAnalytics videos={data.videos} accountId={channel.id} />
    </div>
  );
}
