export interface Platform {
  id: string;
  label: string;
  group: string;
  width: number;
  height: number;
  aspectLabel: string;
  note?: string;
}

export const PLATFORMS: Platform[] = [
  {
    id: "tiktok",
    label: "TikTok",
    group: "TikTok",
    width: 1080,
    height: 1920,
    aspectLabel: "9:16",
    note: "Up to 500 MB",
  },
  {
    id: "instagram_reel",
    label: "Instagram Reels / Stories",
    group: "Instagram",
    width: 1080,
    height: 1920,
    aspectLabel: "9:16",
  },
  {
    id: "instagram_feed_square",
    label: "Instagram Feed (Square)",
    group: "Instagram",
    width: 1080,
    height: 1080,
    aspectLabel: "1:1",
  },
  {
    id: "instagram_feed_vertical",
    label: "Instagram Feed (4:5)",
    group: "Instagram",
    width: 1080,
    height: 1350,
    aspectLabel: "4:5",
  },
  {
    id: "youtube_hd",
    label: "YouTube (HD Landscape)",
    group: "YouTube",
    width: 1920,
    height: 1080,
    aspectLabel: "16:9",
  },
  {
    id: "youtube_shorts",
    label: "YouTube Shorts",
    group: "YouTube",
    width: 1080,
    height: 1920,
    aspectLabel: "9:16",
  },
  {
    id: "facebook_reel",
    label: "Facebook Reels",
    group: "Facebook",
    width: 1080,
    height: 1920,
    aspectLabel: "9:16",
  },
  {
    id: "facebook_square",
    label: "Facebook (Square)",
    group: "Facebook",
    width: 1080,
    height: 1080,
    aspectLabel: "1:1",
  },
  {
    id: "facebook_landscape",
    label: "Facebook (Landscape)",
    group: "Facebook",
    width: 1920,
    height: 1080,
    aspectLabel: "16:9",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    group: "LinkedIn",
    width: 1080,
    height: 1080,
    aspectLabel: "1:1",
  },
  {
    id: "twitter_landscape",
    label: "Twitter / X (Landscape)",
    group: "Twitter / X",
    width: 1280,
    height: 720,
    aspectLabel: "16:9",
  },
  {
    id: "twitter_square",
    label: "Twitter / X (Square)",
    group: "Twitter / X",
    width: 1080,
    height: 1080,
    aspectLabel: "1:1",
  },
];

export const PLATFORM_GROUPS = Array.from(new Set(PLATFORMS.map((p) => p.group)));

export function getPlatform(id: string): Platform {
  return PLATFORMS.find((p) => p.id === id) ?? PLATFORMS[0];
}
