import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { metaConfig } from "@/lib/meta";

const STATUS_MAP: Record<string, string> = {
  APPROVED: "aprobada",
  PENDING: "pendiente",
  REJECTED: "rechazada",
};

const CATEGORY_MAP: Record<string, string> = {
  UTILITY: "utility",
  MARKETING: "marketing",
  AUTHENTICATION: "authentication",
};

type MetaTemplate = {
  name: string;
  language?: string;
  category?: string;
  status?: string;
  components?: { type?: string; text?: string }[];
};

export async function POST() {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const cfg = metaConfig();
  if (cfg.mock) {
    return ok({
      mock: true,
      synced: 0,
      message:
        "Estás en modo prueba (META_MOCK_MODE=true). Para sincronizar plantillas reales desde Meta Business Manager, configura META_MOCK_MODE=false, META_WABA_ID y META_ACCESS_TOKEN.",
    });
  }

  if (!cfg.wabaId || !cfg.token) {
    return fail("Falta configurar META_WABA_ID o META_ACCESS_TOKEN", 400);
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.version}/${cfg.wabaId}/message_templates?limit=100`,
      { headers: { Authorization: `Bearer ${cfg.token}` } },
    );
    const json = (await res.json()) as { data?: MetaTemplate[]; error?: { message?: string } };
    if (!res.ok) {
      return fail(json.error?.message || `Error HTTP ${res.status} de Meta`, 400);
    }

    let synced = 0;
    for (const item of json.data ?? []) {
      const bodyComp = item.components?.find((c) => c.type === "BODY");
      const body = bodyComp?.text ?? "";
      const status = STATUS_MAP[item.status ?? ""] ?? "pendiente";
      const category = CATEGORY_MAP[item.category ?? ""] ?? "utility";
      const language = item.language ?? "es";

      await db.template.upsert({
        where: { name: item.name },
        create: {
          name: item.name,
          language,
          category,
          body,
          status,
        },
        update: {
          language,
          category,
          body,
          status,
        },
      });
      synced++;
    }

    const templates = await db.template.findMany({ orderBy: { name: "asc" } });
    return ok({ mock: false, synced, templates, message: `Se sincronizaron ${synced} plantillas desde Meta.` });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Error de red al conectar con Meta", 500);
  }
}
