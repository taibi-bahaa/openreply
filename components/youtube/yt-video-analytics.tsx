"use client";

import Link from "next/link";

interface Video {
  id: string;
  title: string;
  thumbnail: string;
  views: number;
  likes: number;
  comments: number;
  linkClicks: number;
  ctr: string;
  activeAutomations?: number;
  publishedAt: string;
}

interface YTVideoAnalyticsProps {
  videos: Video[];
  accountId?: string;
}

export default function YTVideoAnalytics({
  videos,
  accountId,
}: YTVideoAnalyticsProps) {
  return (
    <div className="panel rounded p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Channel Videos &amp; Performance
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Synced directly from YouTube Data API v3
          </p>
        </div>
        <span className="text-xs text-muted">{videos.length} videos</span>
      </div>
      {videos.length === 0 ? (
        <p className="text-sm text-muted py-8 text-center">
          No videos synced yet. Click <strong>Sync Channel</strong> above to load
          your channel&apos;s latest videos.
        </p>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[780px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-zinc-500 border-b border-border">
                <th className="py-2 pr-4 font-medium w-20">Video</th>
                <th className="py-2 pr-4 font-medium">Title</th>
                <th className="py-2 px-3 font-medium text-right">Views</th>
                <th className="py-2 px-3 font-medium text-right">Likes</th>
                <th className="py-2 px-3 font-medium text-right">Comments</th>
                <th className="py-2 px-3 font-medium text-right">Clicks</th>
                <th className="py-2 px-3 font-medium text-right">CTR</th>
                <th className="py-2 px-3 font-medium text-right">Published</th>
                <th className="py-2 pl-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {videos.map((v) => (
                <tr
                  key={v.id}
                  className="border-b border-border last:border-0 hover:bg-surface-hover/50"
                >
                  <td className="py-3 pr-4">
                    {v.thumbnail ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={v.thumbnail}
                        alt=""
                        className="w-16 h-10 object-cover rounded bg-zinc-200"
                      />
                    ) : (
                      <div className="w-16 h-10 rounded bg-zinc-200/80 flex items-center justify-center text-[10px] text-zinc-500">
                        YT
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-foreground font-medium max-w-[260px]">
                    <a
                      href={`https://www.youtube.com/watch?v=${v.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-accent hover:underline block truncate"
                      title={v.title}
                    >
                      {v.title}
                    </a>
                    {v.activeAutomations ? (
                      <span className="mt-1 inline-block rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-medium text-success">
                        {v.activeAutomations} active{" "}
                        {v.activeAutomations === 1 ? "rule" : "rules"}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 px-3 text-right text-muted">
                    {v.views.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-muted">
                    {v.likes.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-muted">
                    {v.comments.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-muted">
                    {v.linkClicks.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right text-muted">{v.ctr}</td>
                  <td className="py-3 px-3 text-right text-zinc-500 whitespace-nowrap">
                    {new Date(v.publishedAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 pl-3 text-right whitespace-nowrap">
                    <Link
                      href={`/youtube/automations/new?${new URLSearchParams({
                        ...(accountId ? { accountId } : {}),
                        videoId: v.id,
                      }).toString()}`}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Automate
                    </Link>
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
