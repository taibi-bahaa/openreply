import { prisma } from "@/lib/db/client";
import { getYTQueue } from "@/lib/queue/client";
import {
  getChannelVideos,
  getVideoComments,
  TokenExpiredError,
} from "@/lib/youtube/client";
import { getValidYouTubeAccessToken } from "@/lib/youtube/oauth";
import { consumeQuota, QUOTA_COSTS } from "@/lib/youtube/quota";

const YT_POLL_MAX_PER_SWEEP = Number(process.env.YT_POLL_MAX_PER_SWEEP ?? 50);

export interface PollYouTubeStats {
  accountsChecked: number;
  videosPolled: number;
  commentsQueued: number;
  errors: number;
}

export async function pollYouTubeComments(): Promise<PollYouTubeStats> {
  const stats: PollYouTubeStats = {
    accountsChecked: 0,
    videosPolled: 0,
    commentsQueued: 0,
    errors: 0,
  };

  const automations = await prisma.youTubeAutomation.findMany({
    where: { isActive: true },
    include: { youtubeAccount: true },
  });

  const accountAutomationsMap = new Map<string, typeof automations>();
  for (const automation of automations) {
    const arr = accountAutomationsMap.get(automation.youtubeAccountId) || [];
    arr.push(automation);
    accountAutomationsMap.set(automation.youtubeAccountId, arr);
  }

  for (const [, accountAutomations] of accountAutomationsMap.entries()) {
    const account = accountAutomations[0].youtubeAccount;
    stats.accountsChecked += 1;

    let accessToken: string;
    try {
      accessToken = await getValidYouTubeAccessToken(account);
    } catch (err) {
      stats.errors += 1;
      console.error(
        `[YT Poller] Failed to resolve valid token for channel ${account.channelId}:`,
        err
      );
      continue;
    }

    const videoIds = new Set<string>();
    let needsRecentVideos = false;
    for (const automation of accountAutomations) {
      if (automation.videoId) {
        videoIds.add(automation.videoId);
      } else if (automation.matchAnyVideo) {
        needsRecentVideos = true;
      }
    }

    if (needsRecentVideos) {
      let recentVideos = await prisma.youTubeVideoAnalytics.findMany({
        where: { youtubeAccountId: account.id },
        orderBy: { publishedAt: "desc" },
        take: 10,
      });

      if (recentVideos.length === 0) {
        try {
          const listQuota = await consumeQuota(QUOTA_COSTS.VIDEO_LIST * 2);
          if (listQuota.allowed) {
            const { videos } = await getChannelVideos(accessToken, account.channelId, 10);
            for (const video of videos) {
              await prisma.youTubeVideoAnalytics.upsert({
                where: {
                  youtubeAccountId_videoId: {
                    youtubeAccountId: account.id,
                    videoId: video.id,
                  },
                },
                create: {
                  youtubeAccountId: account.id,
                  videoId: video.id,
                  title: video.title,
                  thumbnailUrl: video.thumbnailUrl,
                  publishedAt: new Date(video.publishedAt),
                  viewCount: video.viewCount,
                  likeCount: video.likeCount,
                  commentCount: video.commentCount,
                },
                update: {
                  title: video.title,
                  thumbnailUrl: video.thumbnailUrl,
                  viewCount: video.viewCount,
                  likeCount: video.likeCount,
                  commentCount: video.commentCount,
                },
              });
            }
            recentVideos = await prisma.youTubeVideoAnalytics.findMany({
              where: { youtubeAccountId: account.id },
              orderBy: { publishedAt: "desc" },
              take: 10,
            });
          }
        } catch (err) {
          stats.errors += 1;
          console.error(
            `[YT Poller] Failed to fetch recent videos for channel ${account.channelId}:`,
            err
          );
        }
      }

      recentVideos.forEach((v) => videoIds.add(v.videoId));
    }

    if (videoIds.size === 0) continue;

    for (const videoId of videoIds) {
      try {
        const quota = await consumeQuota(QUOTA_COSTS.COMMENT_LIST);
        if (!quota.allowed) {
          console.warn(
            `[YT Poller] Skipping video ${videoId} for account ${account.channelId}: Quota exceeded`
          );
          break;
        }

        let commentsResult;
        try {
          commentsResult = await getVideoComments(
            accessToken,
            videoId,
            YT_POLL_MAX_PER_SWEEP
          );
        } catch (error) {
          if (error instanceof TokenExpiredError) {
            accessToken = await getValidYouTubeAccessToken(account, {
              forceRefresh: true,
            });
            commentsResult = await getVideoComments(
              accessToken,
              videoId,
              YT_POLL_MAX_PER_SWEEP
            );
          } else {
            throw error;
          }
        }

        stats.videosPolled += 1;

        for (const comment of commentsResult.comments) {
          // Never auto-reply to comments authored by our own channel.
          if (comment.authorChannelId && comment.authorChannelId === account.channelId) {
            continue;
          }

          const existing = await prisma.youTubeProcessedComment.findUnique({
            where: { commentId: comment.id },
          });

          if (!existing) {
            await prisma.youTubeProcessedComment.create({
              data: {
                youtubeAccountId: account.id,
                commentId: comment.id,
                source: "POLLING",
              },
            });

            await getYTQueue().add("process-yt-comment", {
              youtubeAccountId: account.channelId,
              videoId: comment.videoId,
              commentId: comment.id,
              commentText: comment.textDisplay,
              authorName: comment.authorDisplayName,
              authorChannelId: comment.authorChannelId,
              source: "POLLING",
            });
            stats.commentsQueued += 1;
          }
        }
      } catch (error) {
        stats.errors += 1;
        console.error(`[YT Poller] Failed to poll comments for video ${videoId}:`, error);
      }
    }
  }

  return stats;
}
