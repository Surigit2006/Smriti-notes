import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrismaHttp } from "@/lib/db/prisma";
import { canRead, resolveEffectiveRole } from "@/lib/collab/permissions";
import { parseShareTokenFromRequest } from "@/lib/collab/routeHelpers";
import { createPresignedDownloadUrl, isR2Configured } from "@/lib/storage/r2";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getAuthenticatedUser(request);
  const shareToken = parseShareTokenFromRequest(request);

  if (!user && !shareToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const raw = url.searchParams.get("raw") === "1";

  const prisma = getPrismaHttp();

  const assetMeta = await prisma.asset.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      userId: true,
      noteId: true,
      storageKey: true,
      mime: true,
      name: true,
      size: true,
      ...(raw ? { data: true } : {}),
    },
  });

  if (!assetMeta) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  if (!user || assetMeta.userId !== user.id) {
    const access = await resolveEffectiveRole(
      prisma,
      assetMeta.noteId,
      user?.id ?? null,
      shareToken,
    );
    if (!canRead(access.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (raw) {
    const assetData = (assetMeta as { data?: Uint8Array | null }).data;
    if (!assetData) {
      return NextResponse.json(
        { error: "Asset binary not found." },
        { status: 404 },
      );
    }

    return new Response(new Uint8Array(assetData), {
      status: 200,
      headers: {
        "Content-Type": assetMeta.mime || "application/octet-stream",
        "Content-Length": String(assetData.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  if (!assetMeta.storageKey.startsWith("db:") && isR2Configured()) {
    const downloadUrl = await createPresignedDownloadUrl({
      key: assetMeta.storageKey,
    });
    return NextResponse.json({
      downloadUrl,
      mime: assetMeta.mime,
      name: assetMeta.name,
      size: assetMeta.size,
    });
  }

  const shareQuery = shareToken
    ? `&shareToken=${encodeURIComponent(shareToken)}`
    : "";

  return NextResponse.json({
    downloadUrl: `/api/assets/${encodeURIComponent(assetMeta.id)}/download?raw=1${shareQuery}`,
    mime: assetMeta.mime,
    name: assetMeta.name,
    size: assetMeta.size,
  });
}
