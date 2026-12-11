import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";

export async function POST(request: NextRequest) {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (!canManageWorkspace(context.role)) {
    return NextResponse.json(
      { success: false, error: "Only owners and admins can disconnect channels" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const youtubeAccountId =
    typeof body.youtubeAccountId === "string" ? body.youtubeAccountId : null;

  await prisma.youTubeAccount.deleteMany({
    where: {
      workspaceId: context.workspaceId,
      ...(youtubeAccountId ? { id: youtubeAccountId } : {}),
    },
  });

  return NextResponse.json({ success: true });
}
