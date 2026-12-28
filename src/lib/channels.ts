export type OmniChannel =
  | "whatsapp"
  | "messenger"
  | "instagram"
  | "chatweb"
  | "telegram"
  | "tiktok";

export type ChannelMeta = {
  id: OmniChannel;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
};

export const OMNI_CHANNELS: Record<OmniChannel, ChannelMeta> = {
  whatsapp: {
    id: "whatsapp",
    label: "WhatsApp",
    shortLabel: "WA",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
    dotClass: "bg-emerald-500",
  },
  messenger: {
    id: "messenger",
    label: "Messenger",
    shortLabel: "MSG",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200/80",
    dotClass: "bg-blue-500",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "IG",
    badgeClass: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200/80",
    dotClass: "bg-fuchsia-500",
  },
  chatweb: {
    id: "chatweb",
    label: "Chat Web",
    shortLabel: "WEB",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
    dotClass: "bg-indigo-500",
  },
  telegram: {
    id: "telegram",
    label: "Telegram",
    shortLabel: "TG",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/80",
    dotClass: "bg-sky-500",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TT",
    badgeClass: "bg-zinc-100 text-zinc-800 border-zinc-300/80",
    dotClass: "bg-zinc-800",
  },
};

export const OMNI_CHANNEL_LIST: ChannelMeta[] = [
  OMNI_CHANNELS.whatsapp,
  OMNI_CHANNELS.messenger,
  OMNI_CHANNELS.instagram,
  OMNI_CHANNELS.chatweb,
  OMNI_CHANNELS.telegram,
  OMNI_CHANNELS.tiktok,
];

export function getChannelMeta(channel: string | null | undefined): ChannelMeta {
  if (channel && channel in OMNI_CHANNELS) {
    return OMNI_CHANNELS[channel as OmniChannel];
  }
  return OMNI_CHANNELS.whatsapp;
}

export function formatContactIdentifier(
  contactKey: string,
  channel?: string | null,
  externalId?: string | null,
): string {
  const ch = (channel || "whatsapp") as OmniChannel;
  if (ch === "whatsapp" && /^\d{8,15}$/.test(contactKey)) {
    return `+${contactKey.slice(0, 2)} ${contactKey.slice(2, 5)} ${contactKey.slice(5, 8)} ${contactKey.slice(8)}`.trim();
  }
  if (externalId) return externalId;
  return contactKey.replace(/^(messenger|instagram|chatweb|telegram|tiktok):/, "");
}
