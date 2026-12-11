import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getCurrentWorkspaceId } from "@/lib/auth";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";
import { generateTrackedLinkSlug } from "@/lib/tracking/server";

export async function GET(request: NextRequest) {
  try {
    const workspaceId = await getCurrentWorkspaceId();
    if (!workspaceId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const accountId = request.nextUrl.searchParams.get("accountId");

    const automations = await prisma.youTubeAutomation.findMany({
      where: {
        workspaceId,
        ...(accountId && accountId !== "all" ? { youtubeAccountId: accountId } : {}),
      },
      include: {
        youtubeAccount: {
          select: { id: true, title: true, customUrl: true },
        },
        trackedLinks: {
          select: { id: true, slug: true, destinationUrl: true, clicks: true },
        },
        _count: {
          select: { commentLogs: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(automations);
  } catch (err) {
    console.error("YouTube automations GET error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await getCurrentWorkspaceContext();
    if (!context) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!canManageWorkspace(context.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const workspaceId = context.workspaceId;

    const body = await request.json();
    const {
      youtubeAccountId,
      name,
      goal,
      videoId,
      videoTitle,
      videoThumbnail,
      matchAnyVideo,
      keywords,
      matchAnyWord,
      wholeWordMatch,
      replyMode,
      replyTemplates,
      aiPrompt,
      aiModel,
      requireSubscribe,
      notSubscribedReply,
      isActive,
      destinationUrl,
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Automation name is required" }, { status: 400 });
    }

    const account = youtubeAccountId
      ? await prisma.youTubeAccount.findFirst({
          where: { id: youtubeAccountId, workspaceId },
        })
      : await prisma.youTubeAccount.findFirst({
          where: { workspaceId },
          orderBy: { connectedAt: "desc" },
        });

    if (!account) {
      return NextResponse.json(
        { error: "Connect a YouTube channel before creating an automation" },
        { status: 400 }
      );
    }

    const normalizedMode =
      replyMode === "AI_GENERATED" || replyMode === "AI"
        ? "AI_GENERATED"
        : "TEMPLATE";

    const cleanTemplates = Array.isArray(replyTemplates)
      ? replyTemplates.map((t: unknown) => String(t ?? "").trim()).filter(Boolean)
      : [];

    if (normalizedMode === "TEMPLATE" && cleanTemplates.length === 0) {
      return NextResponse.json(
        { error: "At least one reply template is required in Template mode" },
        { status: 400 }
      );
    }

    const cleanKeywords = Array.isArray(keywords)
      ? keywords.map((k: unknown) => String(k ?? "").trim()).filter(Boolean)
      : [];

    if (!matchAnyWord && cleanKeywords.length === 0) {
      return NextResponse.json(
        { error: "Add at least one trigger keyword or enable Any comment" },
        { status: 400 }
      );
    }

    const automation = await prisma.youTubeAutomation.create({
      data: {
        workspaceId,
        youtubeAccountId: account.id,
        name: name.trim(),
        goal: typeof goal === "string" ? goal.trim() || null : null,
        videoId: matchAnyVideo ? null : videoId || null,
        videoTitle: matchAnyVideo ? null : videoTitle || null,
        videoThumbnail: matchAnyVideo ? null : videoThumbnail || null,
        matchAnyVideo: Boolean(matchAnyVideo),
        keywords: cleanKeywords,
        matchAnyWord: Boolean(matchAnyWord),
        wholeWordMatch: wholeWordMatch ?? true,
        replyMode: normalizedMode,
        replyTemplates: cleanTemplates,
        aiPrompt: typeof aiPrompt === "string" ? aiPrompt.trim() || null : null,
        aiModel: aiModel || "gemini-2.0-flash",
        requireSubscribe: Boolean(requireSubscribe),
        notSubscribedReply:
          typeof notSubscribedReply === "string" ? notSubscribedReply.trim() || null : null,
        isActive: isActive ?? true,
      },
      include: {
        youtubeAccount: {
          select: { id: true, title: true, customUrl: true },
        },
        trackedLinks: true,
      },
    });

    if (typeof destinationUrl === "string" && destinationUrl.trim()) {
      await prisma.trackedLink.create({
        data: {
          workspaceId,
          youtubeAutomationId: automation.id,
          slug: generateTrackedLinkSlug(),
          destinationUrl: destinationUrl.trim(),
        },
      });
    }

    return NextResponse.json(automation, { status: 201 });
  } catch (err) {
    console.error("YouTube automations POST error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
