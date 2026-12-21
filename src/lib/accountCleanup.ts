import { getPrisma } from "@/lib/db/prisma";
import { deleteR2Object, isR2Configured } from "@/lib/storage/r2";

export async function collectUserAssetStorageKeys(
  userId: string,
): Promise<string[]> {
  const prisma = getPrisma();
  const assets = await prisma.asset.findMany({
    where: { userId },
    select: { storageKey: true },
  });
  return assets
    .map((a) => a.storageKey)
    .filter((k): k is string => Boolean(k && !k.startsWith("db:")));
}

export async function deleteR2KeysBestEffort(keys: string[]): Promise<void> {
  if (!isR2Configured() || keys.length === 0) return;
  await Promise.allSettled(keys.map((key) => deleteR2Object(key)));
}

export async function clearUserCloudWorkspaceData(
  userId: string,
): Promise<void> {
  const prisma = getPrisma();
  const r2Keys = await collectUserAssetStorageKeys(userId);

  await prisma.$transaction(async (tx) => {
    await tx.accessRequest.deleteMany({ where: { requesterId: userId } });
    await tx.noteCollaborator.deleteMany({ where: { userId } });
    await tx.folderCollaborator.deleteMany({ where: { userId } });
    await tx.asset.deleteMany({ where: { userId } });
    await tx.stickyNote.deleteMany({ where: { userId } });
    await tx.note.deleteMany({ where: { userId } });
    await tx.folder.deleteMany({ where: { userId } });
    await tx.workspace.deleteMany({ where: { userId } });
  });

  await deleteR2KeysBestEffort(r2Keys);
}
