import { db } from "./db";
import { decryptSecret, maskApiKey } from "./ai-crypto";

export type SocialChannelKey = "messenger" | "instagram" | "telegram" | "tiktok";

export type SocialTokenStatus = {
  configured: boolean;
  source: "env" | "db" | "none";
  masked: string;
};

export type SocialIntegrationsStatus = {
  messenger: SocialTokenStatus & { enabled: boolean; pageId: string };
  instagram: SocialTokenStatus & { enabled: boolean; accountId: string };
  telegram: SocialTokenStatus & { enabled: boolean; botUsername: string };
  tiktok: SocialTokenStatus & { enabled: boolean; handle: string };
  chatweb: { enabled: boolean; welcome: string };
};

const ENV_MAP: Record<SocialChannelKey, string[]> = {
  messenger: ["META_PAGE_ACCESS_TOKEN", "META_ACCESS_TOKEN"],
  instagram: ["META_IG_ACCESS_TOKEN", "META_PAGE_ACCESS_TOKEN", "META_ACCESS_TOKEN"],
  telegram: ["TELEGRAM_BOT_TOKEN"],
  tiktok: ["TIKTOK_ACCESS_TOKEN"],
};

async function loadSocialSettings(): Promise<Record<string, string>> {
  try {
    const rows = await db.setting.findMany({
      where: { key: { startsWith: "social_" } },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch {
    return {};
  }
}

export async function resolveSocialToken(
  channel: SocialChannelKey,
  settingsMap?: Record<string, string>,
): Promise<{ token: string; source: "env" | "db" | "none" }> {
  const settings = settingsMap ?? (await loadSocialSettings());

  // Primero token cifrado en BD específico del canal
  const dbToken = decryptSecret(settings[`social_key_${channel}_token`]);
  if (dbToken) return { token: dbToken, source: "db" };

  // Luego variables de entorno
  for (const envName of ENV_MAP[channel]) {
    const val = process.env[envName]?.trim();
    if (val) return { token: val, source: "env" };
  }

  return { token: "", source: "none" };
}

export async function getSocialIntegrationsStatus(): Promise<SocialIntegrationsStatus> {
  const s = await loadSocialSettings();

  const [msgTok, igTok, tgTok, ttTok] = await Promise.all([
    resolveSocialToken("messenger", s),
    resolveSocialToken("instagram", s),
    resolveSocialToken("telegram", s),
    resolveSocialToken("tiktok", s),
  ]);

  return {
    messenger: {
      enabled: s.social_messenger_enabled !== "false",
      pageId: s.social_messenger_page_id ?? "",
      configured: Boolean(msgTok.token),
      source: msgTok.source,
      masked: maskApiKey(msgTok.token),
    },
    instagram: {
      enabled: s.social_instagram_enabled !== "false",
      accountId: s.social_instagram_account_id ?? "",
      configured: Boolean(igTok.token),
      source: igTok.source,
      masked: maskApiKey(igTok.token),
    },
    telegram: {
      enabled: s.social_telegram_enabled !== "false",
      botUsername: s.social_telegram_bot_username ?? "",
      configured: Boolean(tgTok.token),
      source: tgTok.source,
      masked: maskApiKey(tgTok.token),
    },
    tiktok: {
      enabled: s.social_tiktok_enabled === "true",
      handle: s.social_tiktok_handle ?? "",
      configured: Boolean(ttTok.token),
      source: ttTok.source,
      masked: maskApiKey(ttTok.token),
    },
    chatweb: {
      enabled: s.social_chatweb_enabled !== "false",
      welcome: s.social_chatweb_welcome ?? "",
    },
  };
}
