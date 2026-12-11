import { Worker, type Job } from "bullmq";
import { getRedisConnection, type ProcessYouTubeCommentJob } from "./client";
import { prisma } from "@/lib/db/client";
import { matchKeywords } from "@/lib/utils/keyword-matcher";
import {
  postCommentReply,
  checkSubscription,
  TokenExpiredError,
} from "@/lib/youtube/client";
import { getValidYouTubeAccessToken } from "@/lib/youtube/oauth";
import { consumeQuota, QUOTA_COSTS } from "@/lib/youtube/quota";
import { generateReply } from "@/lib/ai/reply-generator";
import { renderMessageWithTracking } from "@/lib/tracking/message";

export function createYTWorker() {
  return new Worker<ProcessYouTubeCommentJob>(
    "yt-comment-processing",
    async (job) => {
      await processYouTubeComment(job);
    },
    {
      connection: getRedisConnection(),
      concurrency: 3,
    }
  );
}

async function processYouTubeComment(job: Job<ProcessYouTubeCommentJob>): Promise<void> {
  const {
    youtubeAccountId,
    videoId,
    commentId,
    commentText,
    authorName,
    authorChannelId,
  } = job.data;

  const account = await prisma.youTubeAccount.findUnique({
    where: { channelId: youtubeAccountId },
  });

  if (!account) {
    console.error(`[YT Worker] YouTube account ${youtubeAccountId} not found`);
    return;
  }

  // Never reply to the channel's own comments.
  if (authorChannelId && authorChannelId === account.channelId) {
    return;
  }

  const automations = await prisma.youTubeAutomation.findMany({
    where: {
      youtubeAccountId: account.id,
      isActive: true,
      OR: [{ videoId }, { matchAnyVideo: true }],
    },
    include: {
      trackedLinks: true,
    },
    orderBy: { createdAt: "asc" },
  });

  if (automations.length === 0) return;

  const videoRow = await prisma.youTubeVideoAnalytics.findUnique({
    where: {
      youtubeAccountId_videoId: {
        youtubeAccountId: account.id,
        videoId,
      },
    },
    select: { title: true },
  });

  const ytAccount = account;
  let accessToken = await getValidYouTubeAccessToken(ytAccount);

  async function withFreshToken<T>(fn: (token: string) => Promise<T>): Promise<T> {
    try {
      return await fn(accessToken);
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        accessToken = await getValidYouTubeAccessToken(ytAccount, { forceRefresh: true });
        return await fn(accessToken);
      }
      throw error;
    }
  }

  for (const automation of automations) {
    const matchResult = automation.matchAnyWord
      ? { matched: true, matchedKeyword: null }
      : matchKeywords(commentText, automation.keywords, automation.wholeWordMatch);

    if (!matchResult.matched) {
      continue;
    }

    const existingLog = await prisma.youTubeCommentLog.findUnique({
      where: {
        youtubeAccountId_parentCommentId: {
          youtubeAccountId: account.id,
          parentCommentId: commentId,
        },
      },
    });

    if (existingLog) {
      continue;
    }

    const quota = await consumeQuota(QUOTA_COSTS.COMMENT_INSERT);
    if (!quota.allowed) {
      await prisma.youTubeCommentLog.create({
        data: {
          workspaceId: automation.workspaceId,
          youtubeAccountId: account.id,
          automationId: automation.id,
          videoId,
          parentCommentId: commentId,
          authorName,
          authorChannelId,
          commentText,
          matchedKeyword: matchResult.matchedKeyword,
          replyMode: automation.replyMode,
          status: "SKIPPED_QUOTA",
          errorMessage: "Daily YouTube API quota limit reached",
        },
      });
      continue;
    }

    const resolvedVideoTitle = automation.videoTitle || videoRow?.title || "";

    let replyText = "";
    const isSubscribed = automation.requireSubscribe
      ? await withFreshToken((token) =>
          checkSubscription(token, account.channelId, authorChannelId)
        )
      : true;

    if (automation.requireSubscribe && isSubscribed === false) {
      if (!automation.notSubscribedReply) {
        await prisma.youTubeCommentLog.create({
          data: {
            workspaceId: automation.workspaceId,
            youtubeAccountId: account.id,
            automationId: automation.id,
            videoId,
            parentCommentId: commentId,
            authorName,
            authorChannelId,
            commentText,
            matchedKeyword: matchResult.matchedKeyword,
            replyMode: automation.replyMode,
            status: "SKIPPED_SUBSCRIBER",
            errorMessage: "Commenter is not subscribed to the channel",
          },
        });
        continue;
      }
      replyText = renderMessageWithTracking({
        message: automation.notSubscribedReply.replace(/{video_title}/gi, resolvedVideoTitle),
        commenterName: authorName,
        trackedLinks: automation.trackedLinks,
      });
    } else if (automation.replyMode === "TEMPLATE" && automation.replyTemplates.length > 0) {
      const template =
        automation.replyTemplates[
          Math.floor(Math.random() * automation.replyTemplates.length)
        ];
      replyText = renderMessageWithTracking({
        message: template.replace(/{video_title}/gi, resolvedVideoTitle),
        commenterName: authorName,
        trackedLinks: automation.trackedLinks,
      });
    } else if (automation.replyMode === "AI_GENERATED") {
      try {
        const aiResult = await generateReply({
          platform: "youtube",
          videoOrPostTitle: resolvedVideoTitle,
          commentText,
          commenterName: authorName,
          customInstructions: automation.aiPrompt ?? undefined,
        });
        replyText = renderMessageWithTracking({
          message: aiResult.reply.replace(/{video_title}/gi, resolvedVideoTitle),
          commenterName: authorName,
          trackedLinks: automation.trackedLinks,
        });
      } catch (error) {
        await prisma.youTubeCommentLog.create({
          data: {
            workspaceId: automation.workspaceId,
            youtubeAccountId: account.id,
            automationId: automation.id,
            videoId,
            parentCommentId: commentId,
            authorName,
            authorChannelId,
            commentText,
            matchedKeyword: matchResult.matchedKeyword,
            replyMode: automation.replyMode,
            status: "FAILED",
            errorMessage: `AI generation failed: ${error instanceof Error ? error.message : "Unknown error"}`,
          },
        });
        continue;
      }
    } else {
      continue;
    }

    if (!replyText) continue;

    try {
      const replyRes = await withFreshToken((token) =>
        postCommentReply(token, commentId, replyText)
      );
      await prisma.youTubeCommentLog.create({
        data: {
          workspaceId: automation.workspaceId,
          youtubeAccountId: account.id,
          automationId: automation.id,
          videoId,
          parentCommentId: commentId,
          replyCommentId: replyRes.id,
          authorName,
          authorChannelId,
          commentText,
          matchedKeyword: matchResult.matchedKeyword,
          replyText,
          replyMode: automation.replyMode,
          status: "SENT",
        },
      });
      // One reply per parent comment.
      break;
    } catch (error) {
      await prisma.youTubeCommentLog.create({
        data: {
          workspaceId: automation.workspaceId,
          youtubeAccountId: account.id,
          automationId: automation.id,
          videoId,
          parentCommentId: commentId,
          authorName,
          authorChannelId,
          commentText,
          matchedKeyword: matchResult.matchedKeyword,
          replyText,
          replyMode: automation.replyMode,
          status: "FAILED",
          errorMessage: error instanceof Error ? error.message : "Unknown YouTube reply error",
        },
      });
    }
  }
}
