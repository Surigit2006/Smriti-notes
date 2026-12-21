export type UrlCategory = "video" | "image" | "link";

export type VideoProvider = "youtube" | "vimeo" | "video" | "audio";

export interface ParsedVideoInfo {
  provider: VideoProvider;
  embedUrl: string;
  videoId?: string;
}

export interface ClassifiedUrl {
  url: string;
  category: UrlCategory;
  videoInfo?: ParsedVideoInfo;
}

const YOUTUBE_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;

export function extractYouTubeVideoId(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const match = rawUrl.trim().match(YOUTUBE_REGEX);
  return match?.[1] ?? null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

export function getYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}

const VIMEO_REGEX =
  /(?:https?:\/\/)?(?:www\.)?(?:vimeo\.com\/)(?:channels\/(?:\w+\/)?|groups\/([^\/]*)\/videos\/|album\/(?:\d+\/)?video\/|video\/|)(\d+)/i;

const IMAGE_EXTENSION_REGEX =
  /\.(jpe?g|png|gif|webp|svg|avif|bmp|ico)(?:[?#].*)?$/i;

const VIDEO_EXTENSION_REGEX =
  /\.(mp4|webm|ogg|ogv|mov|m4v)(?:[?#].*)?$/i;

const AUDIO_EXTENSION_REGEX =
  /\.(mp3|wav|ogg|m4a|aac|flac|oga)(?:[?#].*)?$/i;

/**
 * Validates and classifies a raw string into a video embed, image, or web link.
 * Returns null if the string is not a valid HTTP/HTTPS URL.
 */
export function classifyUrl(rawInput: string): ClassifiedUrl | null {
  if (!rawInput || typeof rawInput !== "string") return null;

  const trimmed = rawInput.trim();

  // Basic sanity check: Must look like an HTTP/HTTPS URL
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    const cleanUrl = parsed.toString();

    // 1. YouTube
    const videoId = extractYouTubeVideoId(cleanUrl);
    if (videoId) {
      return {
        url: cleanUrl,
        category: "video",
        videoInfo: {
          provider: "youtube",
          videoId,
          embedUrl: getYouTubeEmbedUrl(videoId),
        },
      };
    }

    // 2. Vimeo
    const vimeoMatch = cleanUrl.match(VIMEO_REGEX);
    if (vimeoMatch && vimeoMatch[2]) {
      const videoId = vimeoMatch[2];
      return {
        url: cleanUrl,
        category: "video",
        videoInfo: {
          provider: "vimeo",
          videoId,
          embedUrl: `https://player.vimeo.com/video/${videoId}`,
        },
      };
    }

    // 3. Direct Video file
    if (VIDEO_EXTENSION_REGEX.test(parsed.pathname)) {
      return {
        url: cleanUrl,
        category: "video",
        videoInfo: {
          provider: "video",
          embedUrl: cleanUrl,
        },
      };
    }

    // 4. Direct Audio file
    if (AUDIO_EXTENSION_REGEX.test(parsed.pathname)) {
      return {
        url: cleanUrl,
        category: "video",
        videoInfo: {
          provider: "audio",
          embedUrl: cleanUrl,
        },
      };
    }

    // 5. Image URL
    if (
      IMAGE_EXTENSION_REGEX.test(parsed.pathname) ||
      parsed.hostname === "images.unsplash.com" ||
      parsed.hostname === "i.imgur.com"
    ) {
      return {
        url: cleanUrl,
        category: "image",
      };
    }

    // 6. Generic web link
    return {
      url: cleanUrl,
      category: "link",
    };
  } catch {
    return null;
  }
}
