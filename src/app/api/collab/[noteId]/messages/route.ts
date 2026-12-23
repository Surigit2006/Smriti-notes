import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma, getPrismaHttp } from "@/lib/db/prisma";
import {
  createCollabMessageAcid,
  listCollabMessagesAcid,
} from "@/lib/collab/acidPersistence";
import {
  canComment,
  canManageSharing,
  canRead,
  resolveEffectiveRole,
} from "@/lib/collab/permissions";
import {
  handleAcidError,
  parseShareTokenFromRequest,
} from "@/lib/collab/routeHelpers";
import type { CollabAnchorData, CollabAnchorType } from "@/lib/collab/types";

const VALID_ANCHOR_TYPES: ReadonlySet<CollabAnchorType> = new Set([
  "PAGE",
  "BLOCK",
  "TEXT_RANGE",
  "CANVAS_CARD",
  "CANVAS_POINT",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const { noteId } = await context.params;
    const user = await getAuthenticatedUser(request);
    const shareToken = parseShareTokenFromRequest(request);
    const prisma = getPrismaHttp();

    const access = await resolveEffectiveRole(
      prisma,
      noteId,
      user?.id ?? null,
      shareToken,
    );

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canRead(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const url = new URL(request.url);
    const sinceSeq = Number(url.searchParams.get("sinceSeq") || "0") || 0;
    const result = await listCollabMessagesAcid(prisma, noteId, sinceSeq);
    return NextResponse.json(result);
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json(
        { error: "Sign in to post chat messages or comments." },
        { status: 401 },
      );
    }

    const { noteId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      body?: string;
      threadRootId?: string | null;
      anchorType?: CollabAnchorType;
      anchorData?: CollabAnchorData | null;
      mentions?: string[];
      clientMutationId?: string;
      shareToken?: string;
    };

    const trimmedBody = body.body?.trim();
    if (!trimmedBody) {
      return NextResponse.json(
        { error: "Message body cannot be empty." },
        { status: 400 },
      );
    }

    const prisma = getPrisma();
    const shareToken =
      body.shareToken?.trim() || parseShareTokenFromRequest(request);
    const access = await resolveEffectiveRole(
      prisma,
      noteId,
      user.id,
      shareToken,
    );

    if (!access.exists) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canComment(access.role)) {
      return NextResponse.json(
        { error: "You need comment or edit access to post in chat." },
        { status: 403 },
      );
    }

    if (
      access.isPublic &&
      !access.publicAllowComments &&
      !canManageSharing(access.role)
    ) {
      return NextResponse.json(
        { error: "Public comments are disabled on this document." },
        { status: 403 },
      );
    }

    const anchorType: CollabAnchorType =
      body.anchorType && VALID_ANCHOR_TYPES.has(body.anchorType)
        ? body.anchorType
        : "PAGE";

    const clientMutationId =
      body.clientMutationId?.trim() ||
      `mut_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    const result = await createCollabMessageAcid(prisma, {
      noteId,
      authorId: user.id,
      body: trimmedBody,
      threadRootId: body.threadRootId ?? null,
      anchorType,
      anchorData: body.anchorData ?? null,
      mentions: Array.isArray(body.mentions) ? body.mentions : [],
      clientMutationId,
    });

    return NextResponse.json(result, {
      status: result.deduplicated ? 200 : 201,
    });
  } catch (error) {
    return handleAcidError(error);
  }
}
