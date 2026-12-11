"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import StatusBadge from "@/components/status-badge";

interface YouTubeAutomationRow {
  id: string;
  name: string;
  videoId: string | null;
  videoTitle: string | null;
  matchAnyVideo: boolean;
  keywords: string[];
  matchAnyWord: boolean;
  replyMode: "TEMPLATE" | "AI_GENERATED";
  isActive: boolean;
  youtubeAccount?: {
    id: string;
    title: string;
    customUrl: string | null;
  };
  trackedLinks?: Array<{
    id: string;
    slug: string;
    destinationUrl: string;
    clicks: number;
  }>;
  _count?: {
    commentLogs: number;
  };
}

export default function YouTubeAutomationsPage() {
  const [automations, setAutomations] = useState<YouTubeAutomationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAutomations = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/youtube/automations");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not load YouTube automations");
      }
      setAutomations(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load automations"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAutomations();
  }, [loadAutomations]);

  async function toggleStatus(id: string, current: boolean) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/youtube/automations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !current }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not update automation");
      }
      setAutomations((prev) =>
        prev.map((a) => (a.id === id ? { ...a, isActive: !current } : a))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteAutomation(id: string, name: string) {
    if (!confirm(`Delete YouTube automation "${name}"?`)) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/youtube/automations/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not delete automation");
      }
      setAutomations((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <div className="panel h-64 rounded p-8 text-sm text-muted">Loading automations...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            YouTube Automations
          </h1>
          <p className="text-sm text-muted mt-1">
            Keyword-triggered public comment replies &amp; tracked links (polled
            automatically every 3 minutes).
          </p>
        </div>
        <Link
          href="/youtube/automations/new"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover transition-colors shrink-0"
        >
          New Automation
        </Link>
      </div>

      {error && (
        <div className="rounded border border-error/20 bg-error/10 p-3 text-sm text-error">
          {error}
        </div>
      )}

      {automations.length === 0 ? (
        <div className="panel rounded p-8 text-center border border-border">
          <p className="text-sm text-muted">No YouTube automations yet</p>
          <Link
            href="/youtube/automations/new"
            className="mt-4 inline-block rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Create your first YouTube automation
          </Link>
        </div>
      ) : (
        <div className="panel rounded overflow-x-auto">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Channel</th>
                <th className="py-3 px-4 font-medium">Video Target</th>
                <th className="py-3 px-4 font-medium">Keywords</th>
                <th className="py-3 px-4 font-medium">Mode</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Replies</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {automations.map((a) => (
                <tr
                  key={a.id}
                  className="border-b border-border last:border-0 hover:bg-surface-hover/50"
                >
                  <td className="py-3 px-4 text-foreground font-medium">
                    <div>{a.name}</div>
                    {a.trackedLinks && a.trackedLinks.length > 0 && (
                      <div className="text-[11px] text-muted truncate max-w-[200px]">
                        🔗 {a.trackedLinks[0].destinationUrl} (
                        {a.trackedLinks[0].clicks} clicks)
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-muted">
                    {a.youtubeAccount?.customUrl || a.youtubeAccount?.title || "—"}
                  </td>
                  <td className="py-3 px-4 text-muted max-w-[200px] truncate">
                    {a.matchAnyVideo
                      ? "Any recent video"
                      : a.videoTitle || a.videoId || "—"}
                  </td>
                  <td className="py-3 px-4 text-muted">
                    {a.matchAnyWord ? "Any comment" : a.keywords.join(", ")}
                  </td>
                  <td className="py-3 px-4 text-muted">
                    {a.replyMode === "AI_GENERATED" ? "AI" : "Template"}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={a.isActive ? "active" : "inactive"} />
                  </td>
                  <td className="py-3 px-4 text-right text-muted">
                    {a._count?.commentLogs ?? 0}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => void toggleStatus(a.id, a.isActive)}
                      className="text-xs font-medium text-accent hover:underline disabled:opacity-50"
                    >
                      {a.isActive ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === a.id}
                      onClick={() => void deleteAutomation(a.id, a.name)}
                      className="text-xs font-medium text-error hover:underline disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
