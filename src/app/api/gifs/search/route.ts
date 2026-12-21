import { NextResponse } from "next/server";
import { filterCuratedGifs, type ChatGifItem } from "@/lib/chat/gifLibrary";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() || "";

  const tenorKey = process.env.TENOR_API_KEY?.trim();
  if (tenorKey) {
    try {
      const endpoint = q
        ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(tenorKey)}&limit=16&media_filter=gif,tinygif`
        : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorKey)}&limit=16&media_filter=gif,tinygif`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{
            id: string;
            content_description?: string;
            media_formats?: {
              gif?: { url?: string };
              tinygif?: { url?: string };
            };
          }>;
        };
        const items: ChatGifItem[] = (data.results ?? [])
          .map((item) => ({
            id: item.id,
            title: item.content_description || "GIF",
            url: item.media_formats?.gif?.url || item.media_formats?.tinygif?.url || "",
            previewUrl: item.media_formats?.tinygif?.url || item.media_formats?.gif?.url || "",
            tags: [],
          }))
          .filter((item) => Boolean(item.url));
        if (items.length > 0) {
          return NextResponse.json({ items, provider: "tenor" });
        }
      }
    } catch {
      // Fallback to built-in curated reactions
    }
  }

  const giphyKey = process.env.GIPHY_API_KEY?.trim();
  if (giphyKey) {
    try {
      const endpoint = q
        ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyKey)}&q=${encodeURIComponent(q)}&limit=16&rating=pg`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyKey)}&limit=16&rating=pg`;
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = (await res.json()) as {
          data?: Array<{
            id: string;
            title?: string;
            images?: {
              fixed_width?: { url?: string };
              original?: { url?: string };
            };
          }>;
        };
        const items: ChatGifItem[] = (data.data ?? [])
          .map((item) => ({
            id: item.id,
            title: item.title || "GIF",
            url: item.images?.original?.url || item.images?.fixed_width?.url || "",
            previewUrl: item.images?.fixed_width?.url || item.images?.original?.url || "",
            tags: [],
          }))
          .filter((item) => Boolean(item.url));
        if (items.length > 0) {
          return NextResponse.json({ items, provider: "giphy" });
        }
      }
    } catch {
      // Fallback to built-in curated reactions
    }
  }

  return NextResponse.json({
    items: filterCuratedGifs(q),
    provider: "curated",
  });
}
