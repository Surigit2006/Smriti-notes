import { getAuth } from "@/lib/auth";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

/**
 * Resolves the authenticated Better Auth user from an incoming Request,
 * returning null when unauthenticated or when session validation fails.
 */
export async function getAuthenticatedUser(
  request: Request,
): Promise<AuthenticatedUser | null> {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session?.user) return null;
    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    };
  } catch {
    return null;
  }
}
