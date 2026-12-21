export interface ChatGifItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  tags: string[];
}

function makeAnimatedStickerSvgDataUri(params: {
  bg1: string;
  bg2: string;
  emoji: string;
  caption: string;
  accent: string;
}): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150" viewBox="0 0 240 150">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${params.bg1}"/>
      <stop offset="100%" stop-color="${params.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="240" height="150" rx="18" fill="url(#g)"/>
  <circle cx="40" cy="34" r="6" fill="${params.accent}" opacity="0.45">
    <animate attributeName="r" values="4;8;4" dur="1.8s" repeatCount="indefinite"/>
  </circle>
  <circle cx="204" cy="40" r="5" fill="${params.accent}" opacity="0.4">
    <animate attributeName="cy" values="40;28;40" dur="1.5s" repeatCount="indefinite"/>
  </circle>
  <g transform="translate(120 62)">
    <text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-size="44">
      ${params.emoji}
      <animateTransform attributeName="transform" type="scale" values="1;1.14;1" dur="1.2s" repeatCount="indefinite"/>
    </text>
  </g>
  <text x="120" y="122" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" fill="#ffffff" letter-spacing="0.4">${params.caption}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const CURATED_REACTION_GIFS: ChatGifItem[] = [
  {
    id: "ship-it",
    title: "Ship It",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#0f172a",
      bg2: "#2563eb",
      emoji: "🚀",
      caption: "SHIP IT!",
      accent: "#93c5fd",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#0f172a",
      bg2: "#2563eb",
      emoji: "🚀",
      caption: "SHIP IT!",
      accent: "#93c5fd",
    }),
    tags: ["ship", "rocket", "launch", "deploy", "go"],
  },
  {
    id: "celebrate",
    title: "Celebrate",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#4c1d95",
      bg2: "#db2777",
      emoji: "🎉",
      caption: "CELEBRATE!",
      accent: "#fbcfe8",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#4c1d95",
      bg2: "#db2777",
      emoji: "🎉",
      caption: "CELEBRATE!",
      accent: "#fbcfe8",
    }),
    tags: ["party", "celebrate", "congrats", "win", "yay"],
  },
  {
    id: "lgtm",
    title: "Looks Good",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#064e3b",
      bg2: "#10b981",
      emoji: "👍",
      caption: "LGTM!",
      accent: "#a7f3d0",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#064e3b",
      bg2: "#10b981",
      emoji: "👍",
      caption: "LGTM!",
      accent: "#a7f3d0",
    }),
    tags: ["ok", "good", "thumbs", "approve", "lgtm", "yes"],
  },
  {
    id: "fire",
    title: "On Fire",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#7c2d12",
      bg2: "#ea580c",
      emoji: "🔥",
      caption: "SO GOOD!",
      accent: "#fed7aa",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#7c2d12",
      bg2: "#ea580c",
      emoji: "🔥",
      caption: "SO GOOD!",
      accent: "#fed7aa",
    }),
    tags: ["fire", "awesome", "lit", "hot", "cool"],
  },
  {
    id: "thinking",
    title: "Thinking",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#312e81",
      bg2: "#6366f1",
      emoji: "🤔",
      caption: "HMM...",
      accent: "#c7d2fe",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#312e81",
      bg2: "#6366f1",
      emoji: "🤔",
      caption: "HMM...",
      accent: "#c7d2fe",
    }),
    tags: ["think", "hmm", "wonder", "question"],
  },
  {
    id: "mind-blown",
    title: "Mind Blown",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#4a044e",
      bg2: "#9333ea",
      emoji: "🤯",
      caption: "MIND BLOWN",
      accent: "#e9d5ff",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#4a044e",
      bg2: "#9333ea",
      emoji: "🤯",
      caption: "MIND BLOWN",
      accent: "#e9d5ff",
    }),
    tags: ["wow", "mind", "blown", "amazing"],
  },
  {
    id: "applause",
    title: "Applause",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#78350f",
      bg2: "#d97706",
      emoji: "👏",
      caption: "BRAVO!",
      accent: "#fde68a",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#78350f",
      bg2: "#d97706",
      emoji: "👏",
      caption: "BRAVO!",
      accent: "#fde68a",
    }),
    tags: ["clap", "bravo", "nice", "great"],
  },
  {
    id: "coffee",
    title: "Coffee Break",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#3f2e21",
      bg2: "#92400e",
      emoji: "☕",
      caption: "BRB COFFEE",
      accent: "#fcd34d",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#3f2e21",
      bg2: "#92400e",
      emoji: "☕",
      caption: "BRB COFFEE",
      accent: "#fcd34d",
    }),
    tags: ["coffee", "break", "brb", "tea"],
  },
  {
    id: "magic",
    title: "Sparkles",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#0f766e",
      bg2: "#0284c7",
      emoji: "✨",
      caption: "MAGIC!",
      accent: "#bae6fd",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#0f766e",
      bg2: "#0284c7",
      emoji: "✨",
      caption: "MAGIC!",
      accent: "#bae6fd",
    }),
    tags: ["magic", "sparkle", "clean", "polish"],
  },
  {
    id: "hundred",
    title: "100%",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#7f1d1d",
      bg2: "#dc2626",
      emoji: "💯",
      caption: "100%!",
      accent: "#fecaca",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#7f1d1d",
      bg2: "#dc2626",
      emoji: "💯",
      caption: "100%!",
      accent: "#fecaca",
    }),
    tags: ["100", "perfect", "agree", "yes"],
  },
  {
    id: "hello",
    title: "Hello",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#1e3a8a",
      bg2: "#0ea5e9",
      emoji: "👋",
      caption: "HELLO!",
      accent: "#bae6fd",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#1e3a8a",
      bg2: "#0ea5e9",
      emoji: "👋",
      caption: "HELLO!",
      accent: "#bae6fd",
    }),
    tags: ["hi", "hello", "hey", "wave", "welcome"],
  },
  {
    id: "love-it",
    title: "Love It",
    url: makeAnimatedStickerSvgDataUri({
      bg1: "#881337",
      bg2: "#e11d48",
      emoji: "❤️",
      caption: "LOVE IT!",
      accent: "#fecdd3",
    }),
    previewUrl: makeAnimatedStickerSvgDataUri({
      bg1: "#881337",
      bg2: "#e11d48",
      emoji: "❤️",
      caption: "LOVE IT!",
      accent: "#fecdd3",
    }),
    tags: ["love", "heart", "thanks", "thank"],
  },
];

export function filterCuratedGifs(query: string): ChatGifItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURATED_REACTION_GIFS;
  return CURATED_REACTION_GIFS.filter(
    (g) =>
      g.title.toLowerCase().includes(q) ||
      g.tags.some((t) => t.includes(q)),
  );
}
