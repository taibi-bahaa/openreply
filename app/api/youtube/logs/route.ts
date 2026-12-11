import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getCurrentWorkspaceId } from "@/lib/auth";
import type { YouTubeLogStatus } from "@/app/generated/prisma/client";

const VALID_STATUSES: YouTubeLogStatus[] = [
  "SENT",
  "FAILED",
  "SKIPPED_QUOTA",
  "SKIPPED_SUBSCRIBER",
  "SKIPPED_DEDUP",
];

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
    const accountId = searchParams.get("accountId");
    const statusParam = searchParams.get("status");
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") || "50", 10) || 50, 1),
      200
    );

    const statusFilter =
      statusParam && VALID_STATUSES.includes(statusParam as YouTubeLogStatus)
        ? (statusParam as YouTubeLogStatus)
        : undefined;

    const logs = await prisma.youTubeCommentLog.findMany({
      where: {
        workspaceId,
        ...(accountId && accountId !== "all" ? { youtubeAccountId: accountId } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      orderBy: { repliedAt: "desc" },
      take: limit,
      include: {
        automation: { select: { id: true, name: true } },
        youtubeAccount: { select: { id: true, title: true, customUrl: true } },
      },
    });

    const videoIds = [...new Set(logs.map((l) => l.videoId))];
    const videoRows =
      videoIds.length > 0
        ? await prisma.youTubeVideoAnalytics.findMany({
            where: { videoId: { in: videoIds } },
            select: { videoId: true, title: true },
          })
        : [];
    const videoTitleMap = new Map(videoRows.map((v) => [v.videoId, v.title]));

    return NextResponse.json({
      success: true,
      data: logs.map((l) => ({
        id: l.id,
        videoId: l.videoId,
        videoTitle: videoTitleMap.get(l.videoId) ?? l.videoId,
        authorName: l.authorName,
        commentText: l.commentText,
        replyText: l.replyText ?? "",
        matchedKeyword: l.matchedKeyword,
        replyMode: l.replyMode,
        status: l.status,
        errorMessage: l.errorMessage,
        repliedAt: l.repliedAt.toISOString(),
        automationName: l.automation?.name ?? "Manual",
        channelTitle: l.youtubeAccount.title,
        channelHandle: l.youtubeAccount.customUrl,
      })),
    });
  } catch (err) {
    console.error("YouTube logs GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
