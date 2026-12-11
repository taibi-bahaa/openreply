"use client";

import { useState, useEffect, useCallback } from "react";

export interface PickedYouTubeVideo {
  id: string;
  title: string;
  thumbnailUrl?: string;
  publishedAt: string;
  viewCount?: number;
}

interface YTVideoPickerProps {
  accountId: string | null;
  value: string | null;
  onChange: (videoId: string, video?: PickedYouTubeVideo) => void;
}

export default function YTVideoPicker({
  accountId,
  value,
  onChange,
}: YTVideoPickerProps) {
  const [videos, setVideos] = useState<PickedYouTubeVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadVideos = useCallback(async () => {
    if (!accountId) {
      setVideos([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/youtube/videos?accountId=${encodeURIComponent(accountId)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not load videos from YouTube");
      }
      setVideos(Array.isArray(data.videos) ? data.videos : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load videos");
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  if (!accountId) {
    return (
      <div className="text-sm text-muted">
        Select a YouTube channel first to pick a video.
      </div>
    );
  }

  if (loading) {
    return <div className="text-sm text-muted">Loading videos from YouTube...</div>;
  }

  if (error) {
    return (
      <div className="rounded border border-error/20 bg-error/10 p-3 text-xs text-error flex items-center justify-between gap-2">
        <span>{error}</span>
        <button
          type="button"
          onClick={() => void loadVideos()}
          className="underline font-medium shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="text-sm text-muted">
        No public videos found on this channel yet. You can still use{" "}
        <strong>Match any video</strong>.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <select
          value={value || ""}
          onChange={(e) => {
            const vid = videos.find((v) => v.id === e.target.value);
            onChange(e.target.value, vid);
          }}
          className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground focus:border-accent/40 focus:outline-none"
        >
          <option value="" disabled>
            Select a video ({videos.length} loaded)...
          </option>
          {videos.map((vid) => (
            <option key={vid.id} value={vid.id}>
              {vid.title} ({new Date(vid.publishedAt).toLocaleDateString()})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadVideos()}
          className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted hover:text-foreground transition-colors"
        >
          Refresh
        </button>
      </div>
    </div>
  );
}
