import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { getValidYouTubeAccessToken } from "@/lib/youtube/oauth";
import {
  getChannelInfo,
  getChannelVideos,
  TokenExpiredError,
} from "@/lib/youtube/client";
import { getQuotaBudget, getQuotaUsed } from "@/lib/youtube/quota";
import { calculateCtr, normalizeTopKeywords } from "@/lib/tracking/analytics";

export async function GET(request: NextRequest) {
  try {
    const workspaceId = await getCurrentWorkspaceId();
    if (!workspaceId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const requestedAccountId = searchParams.get("accountId");
    const forceSync = searchParams.get("sync") === "1";

    const accounts = await prisma.youTubeAccount.findMany({
      where: { workspaceId },
      orderBy: { connectedAt: "desc" },
    });

    const [quotaUsed, quotaBudget] = await Promise.all([
      getQuotaUsed().catch(() => 0),
      getQuotaBudget().catch(() => 10_000),
    ]);

    if (accounts.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          channels: [],
          selectedChannel: null,
          stats: {
            subscribers: 0,
            totalViews: 0,
            videoCount: 0,
            totalAutomations: 0,
            activeAutomations: 0,
            repliesToday: 0,
            repliesWeek: 0,
            repliesMonth: 0,
            totalReplies: 0,
            failedMonth: 0,
            skippedMonth: 0,
            linkClicks: 0,
            ctr: "0.0%",
          },
          dailyReplies: [],
          subscriberHistory: [],
          topKeywords: [],
          videos: [],
          recentLogs: [],
          quota: {
            used: quotaUsed,
            budget: quotaBudget,
            remaining: Math.max(0, quotaBudget - quotaUsed),
          },
          syncWarning: null,
        },
      });
    }

    const selected =
      (requestedAccountId && requestedAccountId !== "all"
        ? accounts.find((a) => a.id === requestedAccountId)
        : null) ?? accounts[0];

    let syncWarning: string | null = null;
    const cachedVideoCount = await prisma.youTubeVideoAnalytics.count({
      where: { youtubeAccountId: selected.id },
    });

    // Sync live channel metadata & videos on explicit refresh or first-time load.
    if (forceSync || cachedVideoCount === 0) {
      try {
        let token = await getValidYouTubeAccessToken(selected);
        let info;
        try {
          info = await getChannelInfo(token);
        } catch (err) {
          if (err instanceof TokenExpiredError) {
            token = await getValidYouTubeAccessToken(selected, { forceRefresh: true });
            info = await getChannelInfo(token);
          } else {
            throw err;
          }
        }

        await prisma.youTubeAccount.update({
          where: { id: selected.id },
          data: {
            title: info.title,
            customUrl: info.customUrl ?? selected.customUrl,
            thumbnailUrl: info.thumbnailUrl ?? selected.thumbnailUrl,
            subscriberCount: info.subscriberCount,
            videoCount: info.videoCount,
          },
        });
        selected.title = info.title;
        selected.customUrl = info.customUrl ?? selected.customUrl;
        selected.thumbnailUrl = info.thumbnailUrl ?? selected.thumbnailUrl;
        selected.subscriberCount = info.subscriberCount;
        selected.videoCount = info.videoCount;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        await prisma.youTubeSubscriberSnapshot.upsert({
          where: {
            youtubeAccountId_date: {
              youtubeAccountId: selected.id,
              date: today,
            },
          },
          create: {
            youtubeAccountId: selected.id,
            date: today,
            subscriberCount: info.subscriberCount,
            videoCount: info.videoCount,
            viewCount: BigInt(info.viewCount || "0"),
          },
          update: {
            subscriberCount: info.subscriberCount,
            videoCount: info.videoCount,
            viewCount: BigInt(info.viewCount || "0"),
          },
        });

        const { videos } = await getChannelVideos(token, selected.channelId, 20);
        for (const v of videos) {
          await prisma.youTubeVideoAnalytics.upsert({
            where: {
              youtubeAccountId_videoId: {
                youtubeAccountId: selected.id,
                videoId: v.id,
              },
            },
            create: {
              youtubeAccountId: selected.id,
              videoId: v.id,
              title: v.title,
              thumbnailUrl: v.thumbnailUrl,
              publishedAt: new Date(v.publishedAt),
              viewCount: v.viewCount,
              likeCount: v.likeCount,
              commentCount: v.commentCount,
            },
            update: {
              title: v.title,
              thumbnailUrl: v.thumbnailUrl,
              viewCount: v.viewCount,
              likeCount: v.likeCount,
              commentCount: v.commentCount,
            },
          });
        }
      } catch (err) {
        syncWarning =
          err instanceof Error
            ? `Could not refresh live YouTube stats (${err.message}). Showing cached data.`
            : "Could not refresh live YouTube stats. Showing cached data.";
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalAutomations,
      activeAutomations,
      repliesToday,
      repliesWeek,
      repliesMonth,
      totalReplies,
      statusGroupsMonth,
      topKeywordRows,
      recentLogs,
      videoRows,
      snapshots,
      automationsWithLinks,
    ] = await Promise.all([
      prisma.youTubeAutomation.count({
        where: { workspaceId, youtubeAccountId: selected.id },
      }),
      prisma.youTubeAutomation.count({
        where: { workspaceId, youtubeAccountId: selected.id, isActive: true },
      }),
      prisma.youTubeCommentLog.count({
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          status: "SENT",
          repliedAt: { gte: todayStart },
        },
      }),
      prisma.youTubeCommentLog.count({
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          status: "SENT",
          repliedAt: { gte: weekStart },
        },
      }),
      prisma.youTubeCommentLog.count({
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          status: "SENT",
          repliedAt: { gte: monthStart },
        },
      }),
      prisma.youTubeCommentLog.count({
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          status: "SENT",
        },
      }),
      prisma.youTubeCommentLog.groupBy({
        by: ["status"],
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          repliedAt: { gte: monthStart },
        },
        _count: { _all: true },
      }),
      prisma.youTubeCommentLog.groupBy({
        by: ["matchedKeyword"],
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          matchedKeyword: { not: null },
        },
        _count: { _all: true },
      }),
      prisma.youTubeCommentLog.findMany({
        where: { workspaceId, youtubeAccountId: selected.id },
        orderBy: { repliedAt: "desc" },
        take: 10,
        include: {
          automation: { select: { name: true } },
        },
      }),
      prisma.youTubeVideoAnalytics.findMany({
        where: { youtubeAccountId: selected.id },
        orderBy: { publishedAt: "desc" },
        take: 25,
      }),
      prisma.youTubeSubscriberSnapshot.findMany({
        where: { youtubeAccountId: selected.id },
        orderBy: { date: "asc" },
        take: 30,
      }),
      prisma.youTubeAutomation.findMany({
        where: { workspaceId, youtubeAccountId: selected.id },
        select: {
          id: true,
          videoId: true,
          isActive: true,
          trackedLinks: {
            select: {
              _count: { select: { clicks: true } },
            },
          },
          _count: {
            select: { commentLogs: true },
          },
        },
      }),
    ]);

    const dailyReplies: { date: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dayStart = new Date(todayStart);
      dayStart.setDate(dayStart.getDate() - i);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const count = await prisma.youTubeCommentLog.count({
        where: {
          workspaceId,
          youtubeAccountId: selected.id,
          status: "SENT",
          repliedAt: { gte: dayStart, lt: dayEnd },
        },
      });
      dailyReplies.push({
        date: dayStart.toISOString().split("T")[0],
        count,
      });
    }

    let failedMonth = 0;
    let skippedMonth = 0;
    for (const row of statusGroupsMonth) {
      if (row.status === "FAILED") failedMonth += row._count._all;
      if (row.status.startsWith("SKIPPED")) skippedMonth += row._count._all;
    }

    let totalLinkClicks = 0;
    const clicksByVideo = new Map<string, number>();
    const repliesByVideo = new Map<string, number>();
    const activeAutoByVideo = new Map<string, number>();

    for (const auto of automationsWithLinks) {
      const autoClicks = auto.trackedLinks.reduce((sum, l) => sum + l._count.clicks, 0);
      totalLinkClicks += autoClicks;
      if (auto.videoId) {
        clicksByVideo.set(
          auto.videoId,
          (clicksByVideo.get(auto.videoId) ?? 0) + autoClicks
        );
        repliesByVideo.set(
          auto.videoId,
          (repliesByVideo.get(auto.videoId) ?? 0) + auto._count.commentLogs
        );
        if (auto.isActive) {
          activeAutoByVideo.set(
            auto.videoId,
            (activeAutoByVideo.get(auto.videoId) ?? 0) + 1
          );
        }
      }
    }

    const totalViews =
      snapshots.length > 0
        ? Number(snapshots[snapshots.length - 1].viewCount)
        : videoRows.reduce((sum, v) => sum + v.viewCount, 0);

    const ctrNum = calculateCtr(totalLinkClicks, totalReplies);
    const videoTitleById = new Map(videoRows.map((v) => [v.videoId, v.title]));

    return NextResponse.json({
      success: true,
      data: {
        channels: accounts.map((a) => ({
          id: a.id,
          channelId: a.channelId,
          title: a.title,
          customUrl: a.customUrl,
          thumbnailUrl: a.thumbnailUrl,
          subscriberCount: a.subscriberCount,
          videoCount: a.videoCount,
          connectedAt: a.connectedAt.toISOString(),
        })),
        selectedChannel: {
          id: selected.id,
          channelId: selected.channelId,
          title: selected.title,
          customUrl: selected.customUrl,
          thumbnailUrl: selected.thumbnailUrl,
          subscriberCount: selected.subscriberCount,
          videoCount: selected.videoCount,
          connectedAt: selected.connectedAt.toISOString(),
        },
        stats: {
          subscribers: selected.subscriberCount,
          totalViews,
          videoCount: selected.videoCount,
          totalAutomations,
          activeAutomations,
          repliesToday,
          repliesWeek,
          repliesMonth,
          totalReplies,
          failedMonth,
          skippedMonth,
          linkClicks: totalLinkClicks,
          ctr: `${ctrNum.toFixed(1)}%`,
        },
        dailyReplies,
        subscriberHistory: snapshots.map((s) => ({
          date: s.date.toISOString().split("T")[0],
          subscriberCount: s.subscriberCount,
        })),
        topKeywords: normalizeTopKeywords(topKeywordRows, 5),
        videos: videoRows.map((v) => {
          const vClicks = clicksByVideo.get(v.videoId) ?? 0;
          const vReplies = repliesByVideo.get(v.videoId) ?? 0;
          const vCtr = calculateCtr(vClicks, vReplies);
          return {
            id: v.videoId,
            title: v.title,
            thumbnail: v.thumbnailUrl ?? "",
            views: v.viewCount,
            likes: v.likeCount,
            comments: v.commentCount,
            linkClicks: vClicks,
            ctr: `${vCtr.toFixed(1)}%`,
            activeAutomations: activeAutoByVideo.get(v.videoId) ?? 0,
            publishedAt: v.publishedAt.toISOString(),
          };
        }),
        recentLogs: recentLogs.map((l) => ({
          id: l.id,
          videoId: l.videoId,
          videoTitle: videoTitleById.get(l.videoId) ?? l.videoId,
          authorName: l.authorName,
          commentText: l.commentText,
          replyText: l.replyText ?? "",
          replyMode: l.replyMode,
          matchedKeyword: l.matchedKeyword,
          status: l.status,
          errorMessage: l.errorMessage,
          repliedAt: l.repliedAt.toISOString(),
          automationName: l.automation?.name ?? "Manual",
        })),
        quota: {
          used: quotaUsed,
          budget: quotaBudget,
          remaining: Math.max(0, quotaBudget - quotaUsed),
        },
        syncWarning,
      },
    });
  } catch (err) {
    console.error("YouTube overview error:", err);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
