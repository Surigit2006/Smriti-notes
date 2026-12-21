export type CollaboratorRole =
  | "OWNER"
  | "CO_OWNER"
  | "EDITOR"
  | "COMMENTER"
  | "VIEWER";

export type CollaboratorMembershipType = "MEMBER" | "GUEST";

export type AccessRequestStatus = "PENDING" | "APPROVED" | "DECLINED";

export type LinkSharePolicy = "PRIVATE" | "VIEW" | "COMMENT" | "EDIT";

export type CollabAnchorType =
  | "PAGE"
  | "BLOCK"
  | "TEXT_RANGE"
  | "CANVAS_CARD"
  | "CANVAS_POINT";

export type CollabThreadStatus = "OPEN" | "RESOLVED";

export interface CollabAnchorData {
  blockId?: string;
  threadId?: string;
  cardId?: string;
  cardTitle?: string;
  quoteText?: string;
  worldX?: number;
  worldY?: number;
  pinNumber?: number;
  surface?: "page" | "sketchbook" | "workbench";
  gifUrl?: string;
  gifTitle?: string;
}

export interface CollaboratorDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: CollaboratorRole;
  membershipType: CollaboratorMembershipType;
  canReshare: boolean;
  expiresAt: string | null;
  cursorColor: string;
  isOwnerRecord?: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface ShareInviteDTO {
  id: string;
  noteId: string;
  email: string | null;
  role: CollaboratorRole;
  membershipType: CollaboratorMembershipType;
  requireApproval: boolean;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
}

export interface AccessRequestDTO {
  id: string;
  noteId: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  requestedRole: CollaboratorRole;
  requestedMembership: CollaboratorMembershipType;
  message: string | null;
  status: AccessRequestStatus;
  reviewedById: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollabAuditLogDTO {
  id: string;
  noteId: string;
  actorId: string;
  actorName: string;
  action: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
}

export interface SharingSummaryDTO {
  noteId: string;
  effectiveRole: CollaboratorRole;
  isPrimaryOwner: boolean;
  membershipType: CollaboratorMembershipType | null;
  canReshare: boolean;
  sharePolicy: LinkSharePolicy;
  hasShareLink: boolean;
  isPublic: boolean;
  publicAllowComments: boolean;
  publicAllowCopy: boolean;
  publicSearchIndex: boolean;
  publicExpiresAt: string | null;
  isLocked: boolean;
  requireMemberApproval: boolean;
  isSharedOrPublic: boolean;
  folderInfo?: {
    id: string;
    name: string;
    isPrivate: boolean;
    sharePolicy: LinkSharePolicy;
    isPublic: boolean;
  } | null;
  owner: {
    userId: string;
    name: string;
    email: string;
  };
  collaborators: CollaboratorDTO[];
  pendingInvites: ShareInviteDTO[];
  pendingRequests: AccessRequestDTO[];
  myPendingRequest: AccessRequestDTO | null;
  auditLogs: CollabAuditLogDTO[];
}

export interface CollabMessageDTO {
  id: string;
  noteId: string;
  threadRootId: string | null;
  authorId: string;
  authorName: string;
  authorEmail?: string;
  body: string;
  anchorType: CollabAnchorType;
  anchorData: CollabAnchorData | null;
  mentions: string[];
  status: CollabThreadStatus;
  resolvedById: string | null;
  resolvedAt: string | null;
  seq: number;
  clientMutationId: string;
  version: number;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollabPresenceUser {
  clientId: string;
  userId: string;
  name: string;
  color: string;
  role: CollaboratorRole;
  surface: "page" | "sketchbook" | "workbench";
  cursor?: { x: number; y: number } | null;
  tool?: string | null;
  activeCardId?: string | null;
  isTyping?: boolean;
  updatedAt: number;
}

export const COLLABORATOR_COLORS = [
  "#2563eb", // Blue
  "#059669", // Emerald
  "#d97706", // Amber
  "#db2777", // Pink
  "#7c3aed", // Violet
  "#0891b2", // Cyan
  "#dc2626", // Red
  "#4f46e5", // Indigo
] as const;

export function pickCollaboratorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % COLLABORATOR_COLORS.length;
  return COLLABORATOR_COLORS[index];
}

export function roleLabel(role: CollaboratorRole): string {
  switch (role) {
    case "OWNER":
      return "Owner";
    case "CO_OWNER":
      return "Co-owner";
    case "EDITOR":
      return "Can edit";
    case "COMMENTER":
      return "Can comment";
    case "VIEWER":
      return "Can view";
  }
}

export function membershipLabel(type: CollaboratorMembershipType): string {
  return type === "MEMBER" ? "Member" : "Guest";
}

export const ROLE_RANK: Record<CollaboratorRole, number> = {
  VIEWER: 1,
  COMMENTER: 2,
  EDITOR: 3,
  CO_OWNER: 4,
  OWNER: 5,
};

export function maxRole(
  a: CollaboratorRole | null,
  b: CollaboratorRole | null,
): CollaboratorRole | null {
  if (!a) return b;
  if (!b) return a;
  return ROLE_RANK[a] >= ROLE_RANK[b] ? a : b;
}

export function canRead(role: CollaboratorRole | null): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK.VIEWER;
}

export function canComment(role: CollaboratorRole | null): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK.COMMENTER;
}

export function canEdit(role: CollaboratorRole | null): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK.EDITOR;
}

export function canManageSharing(role: CollaboratorRole | null): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK.CO_OWNER;
}

export function isPrimaryOwnerRole(role: CollaboratorRole | null): boolean {
  return role === "OWNER";
}

export interface ProjectedNoteFields {
  title?: string;
  content?: string;
  sketchbookData?: string | null;
  icon?: string | null;
  cover?: string | null;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return "";
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
