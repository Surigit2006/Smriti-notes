import { NextResponse } from "next/server";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getAuthenticatedUser } from "@/lib/auth-session";
import {
  getPrisma,
  getPrismaHttp,
  isCloudflareWorkerRuntime,
} from "@/lib/db/prisma";
import { handleAcidError } from "@/lib/collab/routeHelpers";
import type {
  CollaboratorMembershipType,
  CollaboratorRole,
  LinkSharePolicy,
} from "@/lib/collab/types";

const VALID_POLICIES: ReadonlySet<LinkSharePolicy> = new Set([
  "PRIVATE",
  "VIEW",
  "COMMENT",
  "EDIT",
]);

const ASSIGNABLE_ROLES: ReadonlySet<CollaboratorRole> = new Set([
  "CO_OWNER",
  "EDITOR",
  "COMMENTER",
  "VIEWER",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ folderId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { folderId } = await context.params;
    const prisma = getPrismaHttp();
    const folder = await prisma.folder.findUnique({
      where: { id: folderId },
      include: {
        user: { select: { id: true, name: true, email: true } },
        collaborators: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!folder || folder.deletedAt !== null) {
      return NextResponse.json({ error: "Collection not found." }, { status: 404 });
    }

    const myCollab = folder.collaborators.find((c) => c.userId === user.id);
    if (folder.userId !== user.id && !myCollab) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({
      folderId: folder.id,
      name: folder.name,
      isOwner: folder.userId === user.id,
      isPrivate: folder.isPrivate,
      sharePolicy: folder.sharePolicy,
      isPublic: folder.isPublic,
      owner: folder.user,
      collaborators: folder.collaborators.map((c) => ({
        id: c.id,
        userId: c.userId,
        name: c.user.name,
        email: c.user.email,
        role: c.role,
        membershipType: c.membershipType,
      })),
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ folderId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { folderId } = await context.params;
    const useHttpClient = isCloudflareWorkerRuntime();
    const prisma = useHttpClient ? getPrismaHttp() : getPrisma();
    const folder = await prisma.folder.findUnique({
      where: { id: folderId },
      select: { id: true, userId: true, deletedAt: true },
    });

    if (!folder || folder.deletedAt !== null) {
      return NextResponse.json({ error: "Collection not found." }, { status: 404 });
    }
    if (folder.userId !== user.id) {
      return NextResponse.json(
        { error: "Only the collection owner can change folder privacy." },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      isPrivate?: boolean;
      sharePolicy?: LinkSharePolicy;
      isPublic?: boolean;
    };

    const nextIsPublic = body.isPublic;
    const nextSharePolicy =
      body.sharePolicy && VALID_POLICIES.has(body.sharePolicy)
        ? body.sharePolicy
        : nextIsPublic === true
          ? "VIEW"
          : body.isPrivate === true
            ? "PRIVATE"
            : undefined;
    const nextIsPrivate =
      body.isPrivate !== undefined
        ? body.isPrivate
        : nextIsPublic === true
          ? false
          : nextSharePolicy && nextSharePolicy !== "PRIVATE"
            ? false
            : nextSharePolicy === "PRIVATE"
              ? true
              : undefined;

    const now = new Date();
    const applyFolderPatch = async (
      tx: PrismaClient | Prisma.TransactionClient,
    ) => {
      const updatedFolder = await tx.folder.update({
        where: { id: folderId },
        data: {
          ...(nextIsPrivate !== undefined ? { isPrivate: nextIsPrivate } : {}),
          ...(nextSharePolicy ? { sharePolicy: nextSharePolicy } : {}),
          ...(nextIsPublic !== undefined
            ? { isPublic: nextIsPublic }
            : nextIsPrivate === true
              ? { isPublic: false }
              : {}),
          updatedAt: now,
        },
        select: {
          id: true,
          isPrivate: true,
          sharePolicy: true,
          isPublic: true,
        },
      });
      await tx.note.updateMany({
        where: { folderId, deletedAt: null },
        data: { updatedAt: now },
      });
      return updatedFolder;
    };

    const saved = useHttpClient
      ? await applyFolderPatch(prisma)
      : await prisma.$transaction(applyFolderPatch);

    return NextResponse.json(saved);
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ folderId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { folderId } = await context.params;
    const useHttpClient = isCloudflareWorkerRuntime();
    const prisma = useHttpClient ? getPrismaHttp() : getPrisma();
    const folder = await prisma.folder.findUnique({
      where: { id: folderId },
      select: { id: true, userId: true, deletedAt: true },
    });
    if (!folder || folder.deletedAt !== null) {
      return NextResponse.json({ error: "Collection not found." }, { status: 404 });
    }
    if (folder.userId !== user.id) {
      return NextResponse.json(
        { error: "Only the collection owner can invite collaborators." },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      role?: CollaboratorRole;
      membershipType?: CollaboratorMembershipType;
    };

    const email = body.email?.trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Email is required." }, { status: 400 });
    }

    const target = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true },
    });
    if (!target || target.id === user.id) {
      return NextResponse.json(
        { error: "User not found or already the collection owner." },
        { status: 404 },
      );
    }

    const role: CollaboratorRole =
      body.role && ASSIGNABLE_ROLES.has(body.role) ? body.role : "EDITOR";
    const membershipType: CollaboratorMembershipType =
      body.membershipType === "GUEST" ? "GUEST" : "MEMBER";

    const now = new Date();
    const applyFolderInvite = async (
      tx: PrismaClient | Prisma.TransactionClient,
    ) => {
      const row = await tx.folderCollaborator.upsert({
        where: {
          folderId_userId: { folderId, userId: target.id },
        },
        create: {
          folderId,
          userId: target.id,
          role,
          membershipType,
          invitedById: user.id,
        },
        update: {
          role,
          membershipType,
        },
      });
      await tx.folder.update({
        where: { id: folderId },
        data: { isPrivate: false, updatedAt: now },
      });
      await tx.note.updateMany({
        where: { folderId, deletedAt: null },
        data: { updatedAt: now },
      });
      return row;
    };

    const collab = useHttpClient
      ? await applyFolderInvite(prisma)
      : await prisma.$transaction(applyFolderInvite);

    return NextResponse.json({
      collaborator: {
        id: collab.id,
        userId: target.id,
        name: target.name,
        email: target.email,
        role: collab.role,
        membershipType: collab.membershipType,
      },
    });
  } catch (error) {
    return handleAcidError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ folderId: string }> },
) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { folderId } = await context.params;
    const url = new URL(request.url);
    const targetUserId = url.searchParams.get("userId");
    if (!targetUserId) {
      return NextResponse.json({ error: "userId is required." }, { status: 400 });
    }

    const prisma = getPrismaHttp();
    const folder = await prisma.folder.findUnique({
      where: { id: folderId },
      select: { id: true, userId: true, deletedAt: true },
    });
    if (!folder || folder.deletedAt !== null) {
      return NextResponse.json({ error: "Collection not found." }, { status: 404 });
    }
    if (folder.userId !== user.id && user.id !== targetUserId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.folderCollaborator.deleteMany({
      where: { folderId, userId: targetUserId },
    });

    const remaining = await prisma.folderCollaborator.count({
      where: { folderId },
    });
    if (remaining === 0) {
      const f = await prisma.folder.findUnique({
        where: { id: folderId },
        select: { isPublic: true, sharePolicy: true },
      });
      if (f && !f.isPublic && f.sharePolicy === "PRIVATE") {
        await prisma.folder.update({
          where: { id: folderId },
          data: { isPrivate: true, updatedAt: new Date() },
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleAcidError(error);
  }
}
