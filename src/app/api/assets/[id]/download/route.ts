import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth-session";
import { getPrisma } from "@/lib/db/prisma";
import { createPresignedDownloadUrl, isR2Configured } from "@/lib/storage/r2";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const raw = url.searchParams.get("raw") === "1";

  const prisma = getPrisma();

  if (raw) {
    const assetWithData = await prisma.asset.findFirst({
      where: {
        id,
        userId: user.id,
        deletedAt: null,
      },
      select: {
        mime: true,
        name: true,
        data: true,
      },
    });

    if (!assetWithData?.data) {
      return NextResponse.json(
        { error: "Asset binary not found." },
        { status: 404 },
      );
    }

    return new Response(new Uint8Array(assetWithData.data), {
      status: 200,
      headers: {
        "Content-Type": assetWithData.mime || "application/octet-stream",
        "Content-Length": String(assetWithData.data.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const asset = await prisma.asset.findFirst({
    where: {
      id,
      userId: user.id,
      deletedAt: null,
    },
    select: {
      id: true,
      storageKey: true,
      mime: true,
      name: true,
      size: true,
    },
  });

  if (!asset) {
    return NextResponse.json({ error: "Asset not found." }, { status: 404 });
  }

  if (!asset.storageKey.startsWith("db:") && isR2Configured()) {
    const downloadUrl = await createPresignedDownloadUrl({
      key: asset.storageKey,
    });
    return NextResponse.json({
      downloadUrl,
      mime: asset.mime,
      name: asset.name,
      size: asset.size,
    });
  }

  return NextResponse.json({
    downloadUrl: `/api/assets/${encodeURIComponent(asset.id)}/download?raw=1`,
    mime: asset.mime,
    name: asset.name,
    size: asset.size,
  });
}
