"use client";

import { useEffect, useState, useCallback } from "react";

interface YouTubeLogRow {
  id: string;
  videoId: string;
  videoTitle: string;
  authorName: string;
  commentText: string;
  replyText: string;
  matchedKeyword: string | null;
  replyMode: string;
  status: string;
  errorMessage: string | null;
  repliedAt: string;
  automationName: string;
  channelTitle: string;
  channelHandle: string | null;
}

const STATUS_FILTERS = [
  { key: "ALL", label: "All" },
  { key: "SENT", label: "Sent" },
  { key: "FAILED", label: "Failed" },
  { key: "SKIPPED_QUOTA", label: "Quota Skipped" },
  { key: "SKIPPED_SUBSCRIBER", label: "Sub Gate" },
];

export default function YouTubeLogsPage() {
  const [logs, setLogs] = useState<YouTubeLogRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const res = await fetch(`/api/youtube/logs?${params}`);
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.error || "Could not load YouTube reply logs");
      }
      setLogs(Array.isArray(payload.data) ? payload.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            YouTube Reply Logs
          </h1>
          <p className="text-sm text-muted mt-1">
            Live history of automated YouTube comment replies.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === f.key
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded border border-error/20 bg-error/10 p-3 text-sm text-error">
          {error}
        </div>
      )}

      {loading ? (
        <div className="panel h-64 rounded p-8 text-sm text-muted">
          Loading logs...
        </div>
      ) : logs.length === 0 ? (
        <div className="panel rounded p-8 text-center text-sm text-muted">
          No YouTube comment replies recorded yet
          {statusFilter !== "ALL" ? ` for status ${statusFilter}` : ""}.
        </div>
      ) : (
        <div className="panel rounded overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-zinc-500">
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium">Video</th>
                <th className="py-3 px-4 font-medium">Author</th>
                <th className="py-3 px-4 font-medium">Comment</th>
                <th className="py-3 px-4 font-medium">Reply</th>
                <th className="py-3 px-4 font-medium">Rule</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className="border-b border-border last:border-0 hover:bg-surface-hover/50"
                >
                  <td className="py-3 px-4 text-muted whitespace-nowrap">
                    {new Date(log.repliedAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-muted truncate max-w-[160px]">
                    <a
                      href={`https://www.youtube.com/watch?v=${log.videoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-accent hover:underline"
                    >
                      {log.videoTitle}
                    </a>
                  </td>
                  <td className="py-3 px-4 text-foreground font-medium">
                    @{log.authorName}
                  </td>
                  <td
                    className="py-3 px-4 text-muted max-w-[200px] truncate"
                    title={log.commentText}
                  >
                    {log.commentText}
                  </td>
                  <td
                    className="py-3 px-4 text-muted max-w-[220px] truncate"
                    title={log.replyText || log.errorMessage || ""}
                  >
                    {log.replyText || log.errorMessage || "—"}
                  </td>
                  <td className="py-3 px-4 text-muted truncate max-w-[140px]">
                    {log.automationName}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-1 text-xs rounded-full ${
                        log.status === "SENT"
                          ? "bg-success/15 text-success"
                          : log.status.startsWith("SKIPPED")
                          ? "bg-warning/15 text-warning"
                          : "bg-error/15 text-error"
                      }`}
                    >
                      {log.status}
                    </span>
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
