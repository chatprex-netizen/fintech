"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus, Sparkles, CheckCircle2, ShieldCheck, QrCode, RefreshCw, Send, ExternalLink } from "lucide-react";
import { api } from "@/lib/api-client";
import { AI_AGENTS, AI_PROVIDERS, AI_PROVIDER_LIST, isAiProviderId, type AiAgentId, type AiProviderId } from "@/lib/ai-providers";
import type { SocialChannelKey, SocialIntegrationsStatus } from "@/lib/social-config";
import type { SmtpStatus } from "@/lib/mailer";
import { ASSIGNABLE_ROLES, ROLES, type Role } from "@/lib/constants";
import { ROLE_HIERARCHY } from "@/lib/permissions";
import { date, dateTime, percent } from "@/lib/format";
import { annualRate, LENDING_DEFAULTS } from "@/lib/loan";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, DescriptionList, Divider, PageHeader } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  supervisorId?: string | null;
  active: boolean;
  createdAt: string;
};

export type IntegrationStatus = {
  appUrl: string;
  meta: {
    mock: boolean;
    configured: boolean;
    version: string;
    phoneNumberId: string;
    wabaId: string;
    tokenMasked: string;
    appSecretMasked: string;
    verifyTokenMasked: string;
    otpTemplate: string;
  };
  cronConfigured: boolean;
  ai?: {
    providers: Record<
      AiProviderId,
      { configured: boolean; source: "env" | "db" | "none"; masked: string }
    >;
    customBaseUrl: string;
  };
  social?: SocialIntegrationsStatus;
  smtp?: SmtpStatus;
};

export type AuditLogItem = {
  id: string;
  type: string;
  description: string;
  userName: string;
  userRole: string | null;
  targetLabel: string;
  createdAt: string;
};

type TabKey = "producto" | "empresa" | "equipo" | "ia" | "integraciones" | "auditoria";

export function SettingsView({
  settings,
  team,
  auditLogs = [],
  integrations,
  canEdit,
  currentUserId,
}: {
  settings: Record<string, string>;
  team: TeamMember[];
  auditLogs?: AuditLogItem[];
  integrations: IntegrationStatus;
  canEdit: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>("producto");
  const [saving, setSaving] = useState(false);
  const [auditQuery, setAuditQuery] = useState("");

  // IA Multi-Proveedor & Agentes
  const initialAppProvider: AiProviderId = isAiProviderId(settings.ai_provider) ? settings.ai_provider : "gemini";
  const [aiProvider, setAiProvider] = useState<AiProviderId>(initialAppProvider);
  const [aiModel, setAiModel] = useState(settings.ai_model ?? AI_PROVIDERS[initialAppProvider].defaultModel);
  const [aiCustomBaseUrl, setAiCustomBaseUrl] = useState(integrations.ai?.customBaseUrl ?? settings.ai_custom_base_url ?? "");
  const [agentProviders, setAgentProviders] = useState<Record<AiAgentId, string>>({
    whatsapp: settings.ai_agent_whatsapp_provider ?? "default",
    leads: settings.ai_agent_leads_provider ?? "default",
    clients: settings.ai_agent_clients_provider ?? "default",
    vision: settings.ai_agent_vision_provider ?? "default",
  });
  const [agentModels, setAgentModels] = useState<Record<AiAgentId, string>>({
    whatsapp: settings.ai_agent_whatsapp_model ?? "",
    leads: settings.ai_agent_leads_model ?? "",
    clients: settings.ai_agent_clients_model ?? "",
    vision: settings.ai_agent_vision_model ?? "",
  });
  const [aiKeyInputs, setAiKeyInputs] = useState<Partial<Record<AiProviderId, string>>>({});
  const [aiStatusState, setAiStatusState] = useState(integrations.ai);
  const [savingAi, setSavingAi] = useState(false);
  const [testingProvider, setTestingProvider] = useState<AiProviderId | null>(null);

  // Redes Sociales Omnicanal
  const [socialStatus, setSocialStatus] = useState(integrations.social);
  const [msgEnabled, setMsgEnabled] = useState(integrations.social?.messenger.enabled ?? true);
  const [msgPageId, setMsgPageId] = useState(integrations.social?.messenger.pageId ?? "");
  const [igEnabled, setIgEnabled] = useState(integrations.social?.instagram.enabled ?? true);
  const [igAccountId, setIgAccountId] = useState(integrations.social?.instagram.accountId ?? "");
  const [tgEnabled, setTgEnabled] = useState(integrations.social?.telegram.enabled ?? true);
  const [tgUsername, setTgUsername] = useState(integrations.social?.telegram.botUsername ?? "");
  const [ttEnabled, setTtEnabled] = useState(integrations.social?.tiktok.enabled ?? false);
  const [ttHandle, setTtHandle] = useState(integrations.social?.tiktok.handle ?? "");
  const [webEnabled, setWebEnabled] = useState(integrations.social?.chatweb.enabled ?? true);
  const [webWelcome, setWebWelcome] = useState(
    integrations.social?.chatweb.welcome || "¡Hola! En Fintech, ¿Qué imprevisto resolvemos hoy?",
  );
  const [socialTokenInputs, setSocialTokenInputs] = useState<Partial<Record<SocialChannelKey, string>>>({});
  const [savingSocial, setSavingSocial] = useState(false);

  // Correo SMTP
  const [smtpStatus, setSmtpStatus] = useState(integrations.smtp);
  const [smtpHost, setSmtpHost] = useState(integrations.smtp?.host ?? "");
  const [smtpPort, setSmtpPort] = useState(String(integrations.smtp?.port ?? 587));
  const [smtpSecure, setSmtpSecure] = useState(integrations.smtp?.secure ?? false);
  const [smtpUser, setSmtpUser] = useState(integrations.smtp?.user ?? "");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState(integrations.smtp?.from ?? "");
  const [smtpTestEmail, setSmtpTestEmail] = useState("");
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);

  // Producto
  const [minAmount, setMinAmount] = useState(settings.min_amount ?? String(LENDING_DEFAULTS.minAmount));
  const [maxAmount, setMaxAmount] = useState(settings.max_amount ?? String(LENDING_DEFAULTS.maxAmount));
  const [minInstallments, setMinInstallments] = useState(
    String(Math.max(3, Math.min(6, Number(settings.min_installments ?? LENDING_DEFAULTS.minInstallments) || LENDING_DEFAULTS.minInstallments))),
  );
  const [maxInstallments, setMaxInstallments] = useState(
    String(Math.max(3, Math.min(6, Number(settings.max_installments ?? LENDING_DEFAULTS.maxInstallments) || LENDING_DEFAULTS.maxInstallments))),
  );
  const [temPct, setTemPct] = useState(
    String(Math.round(Number(settings.monthly_rate ?? LENDING_DEFAULTS.monthlyRate) * 10000) / 100),
  );
  const [disbursementFee, setDisbursementFee] = useState(
    settings.disbursement_fee ?? String(LENDING_DEFAULTS.adminFee),
  );
  const [igvPct, setIgvPct] = useState(
    String(Math.round(Number(settings.igv_rate ?? LENDING_DEFAULTS.igvRate) * 10000) / 100),
  );
  const [lateFeeDailyPct, setLateFeeDailyPct] = useState(
    String(Math.round(Number(settings.late_fee_daily ?? LENDING_DEFAULTS.lateFeeDaily) * 10000) / 100),
  );

  const temDecimal = (Number(temPct) || 0) / 100;
  const teaCalculated = annualRate(temDecimal);

  // Empresa
  const [companyName, setCompanyName] = useState(settings.company_name ?? "Fintech");
  const [companyRuc, setCompanyRuc] = useState(settings.company_ruc ?? "");
  const [companyPhone, setCompanyPhone] = useState(settings.company_phone ?? "");
  const [companyEmail, setCompanyEmail] = useState(settings.company_email ?? "");
  const [companyAddress, setCompanyAddress] = useState(settings.company_address ?? "");
  const [paymentYape, setPaymentYape] = useState(settings.payment_yape ?? "");
  const [paymentYapeQr, setPaymentYapeQr] = useState(settings.payment_yape_qr ?? "");
  const [paymentPlin, setPaymentPlin] = useState(settings.payment_plin ?? "");
  const [paymentPlinQr, setPaymentPlinQr] = useState(settings.payment_plin_qr ?? "");
  const [culqiMode, setCulqiMode] = useState(settings.culqi_mode ?? "sandbox");
  const [culqiPublicKey, setCulqiPublicKey] = useState(settings.culqi_public_key ?? "");
  const [culqiSecretKey, setCulqiSecretKey] = useState(settings.culqi_secret_key ?? "");
  const [wahaEnabled, setWahaEnabled] = useState(settings.waha_enabled === "true");
  const [wahaUrl, setWahaUrl] = useState(settings.waha_url ?? "http://localhost:3001");
  const [wahaApiKey, setWahaApiKey] = useState(settings.waha_api_key ?? "");
  const [wahaSession, setWahaSession] = useState(settings.waha_session ?? "default");
  const [wahaAdminPhone, setWahaAdminPhone] = useState(settings.waha_admin_notify_phone ?? "");
  const [wahaOnlySaved, setWahaOnlySaved] = useState(settings.waha_only_saved_contacts !== "false");
  const [wahaMaxPerHour, setWahaMaxPerHour] = useState(settings.waha_max_per_hour ?? "30");
  const [wahaLoading, setWahaLoading] = useState(false);
  const [wahaTesting, setWahaTesting] = useState(false);
  const [wahaWebhookBusy, setWahaWebhookBusy] = useState(false);
  const [wahaStatus, setWahaStatus] = useState<{
    status: string;
    me?: { id?: string; pushName?: string } | null;
    qrDataUrl?: string | null;
    configuredWebhooks?: string[];
    expectedWebhookUrl?: string;
    lastWebhookAt?: string | null;
    lastWebhookEvent?: string | null;
  } | null>(null);

  async function configureWahaWebhook() {
    setWahaWebhookBusy(true);
    try {
      const info = await api<NonNullable<typeof wahaStatus>>("/api/waha/session", {
        method: "POST",
        json: { action: "configure_webhook" },
      });
      setWahaStatus(info);
      toast("Webhook registrado en WAHA. Envía un WhatsApp para verificar recepción.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo registrar el webhook en WAHA", "error");
    } finally {
      setWahaWebhookBusy(false);
    }
  }

  async function checkWahaQr(autoStart = false) {
    setWahaLoading(true);
    try {
      const info = await api<{
        status: string;
        me?: { id?: string; pushName?: string } | null;
        qrDataUrl?: string | null;
      }>("/api/waha/session", autoStart ? { method: "POST", json: { action: "start" } } : undefined);

      if (!autoStart && (info.status === "STOPPED" || info.status === "FAILED")) {
        const started = await api<{
          status: string;
          me?: { id?: string; pushName?: string } | null;
          qrDataUrl?: string | null;
        }>("/api/waha/session", { method: "POST", json: { action: "start" } });
        setWahaStatus(started);
      } else {
        setWahaStatus(info);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo consultar WAHA", "error");
    } finally {
      setWahaLoading(false);
    }
  }

  async function sendWahaTest() {
    setWahaTesting(true);
    try {
      await api("/api/waha/session", {
        method: "POST",
        json: { action: "test", phone: wahaAdminPhone.trim() },
      });
      toast("Mensaje de prueba enviado por WAHA", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al enviar prueba WAHA", "error");
    } finally {
      setWahaTesting(false);
    }
  }
  const [paymentBank, setPaymentBank] = useState(settings.payment_bank ?? "");
  const [paymentCci, setPaymentCci] = useState(settings.payment_cci ?? "");
  const [paymentLigo, setPaymentLigo] = useState(settings.payment_ligo ?? "");
  const [paymentPagoEfectivo, setPaymentPagoEfectivo] = useState(settings.payment_pagoefectivo ?? "");
  const [paymentDeposito, setPaymentDeposito] = useState(settings.payment_deposito ?? "");
  const [yapeEnabled, setYapeEnabled] = useState(settings.payment_yape_enabled !== "false");
  const [plinEnabled, setPlinEnabled] = useState(settings.payment_plin_enabled !== "false");
  const [transfEnabled, setTransfEnabled] = useState(settings.payment_transferencia_enabled !== "false");
  const [ligoEnabled, setLigoEnabled] = useState(settings.payment_ligo_enabled !== "false");
  const [pagoEfectivoEnabled, setPagoEfectivoEnabled] = useState(settings.payment_pagoefectivo_enabled !== "false");
  const [depositoEnabled, setDepositoEnabled] = useState(settings.payment_deposito_enabled !== "false");

  // Equipo
  const [userModal, setUserModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("analista");
  const [newPassword, setNewPassword] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    const minInst = Math.max(3, Math.min(6, Math.round(Number(minInstallments) || LENDING_DEFAULTS.minInstallments)));
    const maxInst = Math.max(minInst, Math.min(6, Math.round(Number(maxInstallments) || LENDING_DEFAULTS.maxInstallments)));
    setMinInstallments(String(minInst));
    setMaxInstallments(String(maxInst));
    setSaving(true);
    try {
      await api("/api/settings", {
        method: "PATCH",
        json: {
          min_amount: String(Number(minAmount) || LENDING_DEFAULTS.minAmount),
          max_amount: String(Number(maxAmount) || LENDING_DEFAULTS.maxAmount),
          min_installments: String(minInst),
          max_installments: String(maxInst),
          monthly_rate: String((Number(temPct) || 0) / 100),
          disbursement_fee: String(Number(disbursementFee) || 0),
          igv_rate: String((Number(igvPct) || 0) / 100),
          late_fee_daily: String((Number(lateFeeDailyPct) || 0) / 100),
        },
      });
      toast("Parámetros de producto guardados", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  async function saveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    try {
      await api("/api/settings", {
        method: "PATCH",
        json: {
          company_name: companyName.trim(),
          company_ruc: companyRuc.trim(),
          company_phone: companyPhone.trim(),
          company_email: companyEmail.trim(),
          company_address: companyAddress.trim(),
          payment_yape: paymentYape.trim(),
          payment_yape_qr: paymentYapeQr.trim(),
          payment_plin: paymentPlin.trim(),
          payment_plin_qr: paymentPlinQr.trim(),
          culqi_mode: culqiMode,
          culqi_public_key: culqiPublicKey.trim(),
          culqi_secret_key: culqiSecretKey.trim(),
          waha_enabled: String(wahaEnabled),
          waha_url: wahaUrl.trim(),
          waha_api_key: wahaApiKey.trim(),
          waha_session: wahaSession.trim() || "default",
          waha_admin_notify_phone: wahaAdminPhone.trim(),
          waha_only_saved_contacts: String(wahaOnlySaved),
          waha_max_per_hour: String(Number(wahaMaxPerHour) || 30),
          payment_bank: paymentBank.trim(),
          payment_cci: paymentCci.trim(),
          payment_ligo: paymentLigo.trim(),
          payment_pagoefectivo: paymentPagoEfectivo.trim(),
          payment_deposito: paymentDeposito.trim(),
          payment_yape_enabled: String(yapeEnabled),
          payment_plin_enabled: String(plinEnabled),
          payment_transferencia_enabled: String(transfEnabled),
          payment_ligo_enabled: String(ligoEnabled),
          payment_pagoefectivo_enabled: String(pagoEfectivoEnabled),
          payment_deposito_enabled: String(depositoEnabled),
        },
      });
      toast("Datos de empresa guardados", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setCreatingUser(true);
    try {
      await api("/api/users/create", {
        method: "POST",
        json: {
          name: newName,
          email: newEmail,
          role: newRole,
          password: newPassword,
        },
      });
      toast("Usuario creado", "success");
      setUserModal(false);
      setNewName("");
      setNewEmail("");
      setNewRole("asesor");
      setNewPassword("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo crear el usuario", "error");
    } finally {
      setCreatingUser(false);
    }
  }

  async function updateUser(id: string, patch: { role?: string; active?: boolean; supervisorId?: string | null }) {
    if (!canEdit) return;
    setUpdatingId(id);
    try {
      await api(`/api/users/${id}`, { method: "PATCH", json: patch });
      toast("Usuario actualizado", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al actualizar", "error");
    } finally {
      setUpdatingId(null);
    }
  }

  function copyText(text: string, label: string) {
    navigator.clipboard?.writeText(text);
    toast(`${label} copiado`, "success");
  }

  async function saveAiConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSavingAi(true);
    try {
      await api("/api/settings", {
        method: "PATCH",
        json: {
          ai_provider: aiProvider,
          ai_model: aiModel.trim() || AI_PROVIDERS[aiProvider].defaultModel,
          ai_agent_whatsapp_provider: agentProviders.whatsapp,
          ai_agent_whatsapp_model: agentModels.whatsapp.trim(),
          ai_agent_leads_provider: agentProviders.leads,
          ai_agent_leads_model: agentModels.leads.trim(),
          ai_agent_clients_provider: agentProviders.clients,
          ai_agent_clients_model: agentModels.clients.trim(),
          ai_agent_vision_provider: agentProviders.vision,
          ai_agent_vision_model: agentModels.vision.trim(),
        },
      });

      const keysToSave: Record<string, string> = {};
      for (const [k, v] of Object.entries(aiKeyInputs)) {
        if (v && v.trim()) keysToSave[k] = v.trim();
      }
      const res = await api<{ aiStatus: typeof aiStatusState }>("/api/settings/ai", {
        method: "POST",
        json: {
          keys: keysToSave,
          customBaseUrl: aiCustomBaseUrl.trim(),
        },
      });
      if (res.aiStatus) setAiStatusState(res.aiStatus);
      setAiKeyInputs({});
      toast("Configuración de IA guardada", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar configuración de IA", "error");
    } finally {
      setSavingAi(false);
    }
  }

  async function testAiProvider(provider: AiProviderId, model?: string) {
    if (!canEdit) return;
    setTestingProvider(provider);
    try {
      const pendingKey = aiKeyInputs[provider]?.trim();
      const res = await api<{
        testResult?: { ok: boolean; latencyMs: number; message: string };
        aiStatus?: typeof aiStatusState;
      }>("/api/settings/ai", {
        method: "POST",
        json: {
          ...(pendingKey ? { keys: { [provider]: pendingKey } } : {}),
          ...(provider === "custom" ? { customBaseUrl: aiCustomBaseUrl.trim() } : {}),
          testProvider: provider,
          testModel: model?.trim() || undefined,
        },
      });
      if (res.aiStatus) setAiStatusState(res.aiStatus);
      if (pendingKey) setAiKeyInputs((prev) => ({ ...prev, [provider]: "" }));
      if (res.testResult?.ok) {
        toast(res.testResult.message, "success");
      } else {
        toast(res.testResult?.message || "No se pudo conectar", "error");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al probar proveedor", "error");
    } finally {
      setTestingProvider(null);
    }
  }

  async function clearAiKey(provider: AiProviderId) {
    if (!canEdit) return;
    try {
      const res = await api<{ aiStatus?: typeof aiStatusState }>("/api/settings/ai", {
        method: "POST",
        json: { clearKeys: [provider] },
      });
      if (res.aiStatus) setAiStatusState(res.aiStatus);
      toast(`Clave de ${AI_PROVIDERS[provider].label} eliminada`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al limpiar clave", "error");
    }
  }

  async function saveSocialConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSavingSocial(true);
    try {
      const tokens: Record<string, string> = {};
      for (const [k, v] of Object.entries(socialTokenInputs)) {
        if (v && v.trim()) tokens[k] = v.trim();
      }
      const res = await api<{ socialStatus: SocialIntegrationsStatus }>("/api/settings/social", {
        method: "POST",
        json: {
          settings: {
            social_messenger_enabled: String(msgEnabled),
            social_messenger_page_id: msgPageId.trim(),
            social_instagram_enabled: String(igEnabled),
            social_instagram_account_id: igAccountId.trim(),
            social_telegram_enabled: String(tgEnabled),
            social_telegram_bot_username: tgUsername.trim(),
            social_tiktok_enabled: String(ttEnabled),
            social_tiktok_handle: ttHandle.trim(),
            social_chatweb_enabled: String(webEnabled),
            social_chatweb_welcome: webWelcome.trim(),
          },
          tokens,
        },
      });
      setSocialStatus(res.socialStatus);
      setSocialTokenInputs({});
      toast("Configuración de redes sociales guardada", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar redes sociales", "error");
    } finally {
      setSavingSocial(false);
    }
  }

  async function clearSocialToken(channel: SocialChannelKey, label: string) {
    if (!canEdit) return;
    try {
      const res = await api<{ socialStatus: SocialIntegrationsStatus }>("/api/settings/social", {
        method: "POST",
        json: { clearTokens: [channel] },
      });
      setSocialStatus(res.socialStatus);
      toast(`Token de ${label} eliminado`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al eliminar token", "error");
    }
  }

  async function saveSmtpConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSavingSmtp(true);
    try {
      const res = await api<{ smtpStatus: SmtpStatus }>("/api/settings/smtp", {
        method: "POST",
        json: {
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          secure: smtpSecure,
          user: smtpUser.trim(),
          from: smtpFrom.trim(),
          ...(smtpPass.trim() ? { pass: smtpPass.trim() } : {}),
        },
      });
      setSmtpStatus(res.smtpStatus);
      setSmtpPass("");
      toast("Configuración SMTP guardada", "success");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar SMTP", "error");
    } finally {
      setSavingSmtp(false);
    }
  }

  async function testSmtpConfig() {
    if (!canEdit) return;
    setTestingSmtp(true);
    try {
      const res = await api<{ testResult?: { ok: boolean; message: string }; smtpStatus?: SmtpStatus }>("/api/settings/smtp", {
        method: "POST",
        json: {
          host: smtpHost.trim(),
          port: Number(smtpPort) || 587,
          secure: smtpSecure,
          user: smtpUser.trim(),
          from: smtpFrom.trim(),
          ...(smtpPass.trim() ? { pass: smtpPass.trim() } : {}),
          testEmail: smtpTestEmail.trim() || smtpUser.trim(),
        },
      });
      if (res.smtpStatus) setSmtpStatus(res.smtpStatus);
      if (smtpPass.trim()) setSmtpPass("");
      toast(res.testResult?.message || "Prueba completada", res.testResult?.ok ? "success" : "error");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al probar SMTP", "error");
    } finally {
      setTestingSmtp(false);
    }
  }

  const webhookUrl = `${integrations.appUrl}/api/whatsapp/webhook`;
  const cronCommand = `curl -X POST -H "Authorization: Bearer $CRON_SECRET" ${integrations.appUrl}/api/automations/run`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración"
        description={
          canEdit
            ? "Parámetros de crédito, empresa, equipo e integraciones"
            : "Solo lectura — se requiere rol Administrador para editar"
        }
      />

      <div className="border-b border-zinc-200/70">
        <UnderlineTabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "producto", label: "Producto" },
            { id: "empresa", label: "Empresa" },
            { id: "equipo", label: "Equipo", count: team.length },
            { id: "ia", label: "Inteligencia Artificial" },
            { id: "integraciones", label: "Integraciones" },
            ...(canEdit ? [{ id: "auditoria" as const, label: "Auditoría", count: auditLogs.length }] : []),
          ]}
        />
      </div>

      {/* PRODUCTO */}
      {tab === "producto" && (
        <Card className="max-w-2xl">
          <CardHeader
            title="Parámetros del producto de crédito"
            description="Valores por defecto para el simulador público y nuevos préstamos"
          />
          <form onSubmit={saveProduct} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Monto mínimo (PEN)">
                <Input
                  type="number"
                  min={50}
                  step="10"
                  disabled={!canEdit}
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                />
              </Field>
              <Field label="Monto máximo (PEN)">
                <Input
                  type="number"
                  min={100}
                  step="50"
                  disabled={!canEdit}
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                />
              </Field>
              <Field label="Plazo mínimo en cuotas" hint="Créditos en cuotas (mínimo 3)">
                <Input
                  type="number"
                  min={3}
                  max={6}
                  disabled={!canEdit}
                  value={minInstallments}
                  onChange={(e) => setMinInstallments(e.target.value)}
                />
              </Field>
              <Field label="Plazo máximo en cuotas" hint="Créditos en cuotas (máximo 6)">
                <Input
                  type="number"
                  min={3}
                  max={6}
                  disabled={!canEdit}
                  value={maxInstallments}
                  onChange={(e) => setMaxInstallments(e.target.value)}
                />
              </Field>
            </div>

            <Divider />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="TEM por defecto (%)"
                hint={
                  <span>
                    TEA equivalente: <strong className="num font-medium text-zinc-700">{percent(teaCalculated, 2)}</strong>
                  </span>
                }
              >
                <Input
                  type="number"
                  min={0}
                  max={30}
                  step="0.05"
                  disabled={!canEdit}
                  value={temPct}
                  onChange={(e) => setTemPct(e.target.value)}
                />
              </Field>
              <Field label="Gastos administrativos (PEN)" hint="Monto fijo por defecto (editable por préstamo)">
                <Input
                  type="number"
                  min={0}
                  step="1"
                  disabled={!canEdit}
                  value={disbursementFee}
                  onChange={(e) => setDisbursementFee(e.target.value)}
                />
              </Field>
              <Field label="IGV (%)" hint="Aplicado sobre interés + gastos adm. (editable por préstamo)">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!canEdit}
                  value={igvPct}
                  onChange={(e) => setIgvPct(e.target.value)}
                />
              </Field>
              <Field label="Mora diaria (% sobre cuota vencida)" hint="Ej. 0.1 % diario">
                <Input
                  type="number"
                  min={0}
                  max={5}
                  step="0.01"
                  disabled={!canEdit}
                  value={lateFeeDailyPct}
                  onChange={(e) => setLateFeeDailyPct(e.target.value)}
                />
              </Field>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}>
                  Guardar cambios
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}

      {/* EMPRESA */}
      {tab === "empresa" && (
        <Card className="max-w-2xl">
          <CardHeader
            title="Datos de la empresa y cuentas de pago"
            description="Información institucional y cuentas usadas en mensajes de cobranza"
          />
          <form onSubmit={saveCompany} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Razón social / nombre comercial">
                <Input disabled={!canEdit} value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              </Field>
              <Field label="RUC">
                <Input disabled={!canEdit} value={companyRuc} onChange={(e) => setCompanyRuc(e.target.value)} maxLength={11} />
              </Field>
              <Field label="Teléfono de contacto">
                <Input disabled={!canEdit} value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} placeholder="+51 999 888 777" />
              </Field>
              <Field label="Correo de contacto">
                <Input type="email" disabled={!canEdit} value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} placeholder="hola@fintech.pe" />
              </Field>
              <Field label="Dirección" className="sm:col-span-2">
                <Input disabled={!canEdit} value={companyAddress} onChange={(e) => setCompanyAddress(e.target.value)} placeholder="Av. Pardo y Aliaga 640, San Isidro, Lima" />
              </Field>
            </div>

            <Divider />

            <div>
              <h4 className="mb-1 text-[13.5px] font-medium text-zinc-900">Métodos y plataformas de pago</h4>
              <p className="mb-3 text-[12.5px] text-zinc-500">
                Activa las plataformas disponibles y configura las cuentas que verá el cliente en el portal y en Mi cuenta.
              </p>
              <div className="space-y-3">
                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">Yape</span>
                    <Switch checked={yapeEnabled} disabled={!canEdit} onChange={setYapeEnabled} />
                  </div>
                  <Field label="Número / titular Yape">
                    <Input disabled={!canEdit || !yapeEnabled} value={paymentYape} onChange={(e) => setPaymentYape(e.target.value)} placeholder="999 888 777" />
                  </Field>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">Plin</span>
                    <Switch checked={plinEnabled} disabled={!canEdit} onChange={setPlinEnabled} />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Número / titular Plin">
                      <Input disabled={!canEdit || !plinEnabled} value={paymentPlin} onChange={(e) => setPaymentPlin(e.target.value)} placeholder="999 888 777" />
                    </Field>
                    <Field label="URL imagen QR Plin (opcional)">
                      <Input disabled={!canEdit || !plinEnabled} value={paymentPlinQr} onChange={(e) => setPaymentPlinQr(e.target.value)} placeholder="/images/qr-plin.png o https://..." />
                    </Field>
                  </div>
                </div>

                <div className="rounded-xl border border-[#742284]/20 bg-[#742284]/5 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[13px] font-semibold text-[#742284]">
                        Yape Automático · Pasarela Culqi (Código 6 dígitos)
                      </span>
                      <p className="text-[11.5px] text-zinc-600">
                        Concilia pagos al instante sin voucher. Webhook: <code className="font-mono">/api/webhooks/culqi</code>
                      </p>
                    </div>
                    <Select
                      disabled={!canEdit}
                      value={culqiMode}
                      onChange={(e) => setCulqiMode(e.target.value)}
                      className="w-40"
                    >
                      <option value="sandbox">Modo Sandbox (Pruebas)</option>
                      <option value="live">Modo Live (Producción)</option>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="URL imagen QR Yape (opcional)">
                      <Input disabled={!canEdit} value={paymentYapeQr} onChange={(e) => setPaymentYapeQr(e.target.value)} placeholder="/images/qr-yape.png" />
                    </Field>
                    <Field label="Culqi Public Key">
                      <Input disabled={!canEdit} value={culqiPublicKey} onChange={(e) => setCulqiPublicKey(e.target.value)} placeholder="pk_live_..." />
                    </Field>
                    <Field label="Culqi Secret Key">
                      <Input type="password" disabled={!canEdit} value={culqiSecretKey} onChange={(e) => setCulqiSecretKey(e.target.value)} placeholder="sk_live_..." />
                    </Field>
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">Transferencia bancaria</span>
                    <Switch checked={transfEnabled} disabled={!canEdit} onChange={setTransfEnabled} />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Cuenta bancaria">
                      <Input disabled={!canEdit || !transfEnabled} value={paymentBank} onChange={(e) => setPaymentBank(e.target.value)} placeholder="BCP Soles 193-1234567-0-01" />
                    </Field>
                    <Field label="CCI interbancario">
                      <Input disabled={!canEdit || !transfEnabled} value={paymentCci} onChange={(e) => setPaymentCci(e.target.value)} placeholder="002-193-001234567001-12" />
                    </Field>
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">Ligo</span>
                    <Switch checked={ligoEnabled} disabled={!canEdit} onChange={setLigoEnabled} />
                  </div>
                  <Field label="Cuenta / tarjeta / CCI Ligo">
                    <Input disabled={!canEdit || !ligoEnabled} value={paymentLigo} onChange={(e) => setPaymentLigo(e.target.value)} placeholder="CCI Ligo o número de celular afiliado" />
                  </Field>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">PagoEfectivo</span>
                    <Switch checked={pagoEfectivoEnabled} disabled={!canEdit} onChange={setPagoEfectivoEnabled} />
                  </div>
                  <Field label="Instrucciones / código recaudador CIP">
                    <Input disabled={!canEdit || !pagoEfectivoEnabled} value={paymentPagoEfectivo} onChange={(e) => setPaymentPagoEfectivo(e.target.value)} placeholder="Código recaudador o instrucciones de pago CIP" />
                  </Field>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[13px] font-semibold text-emerald-900">
                        Mensajería Híbrida · WAHA (Teléfono propio QR) + Meta Oficial
                      </span>
                      <p className="text-[11.5px] text-zinc-600">
                        WAHA envía alertas automáticas al equipo (solicitudes, pagos, extensiones) y multimedia; Meta Oficial se reserva para plantillas de vencimiento. Webhook WAHA:{" "}
                        <code className="font-mono">/api/waha/webhook</code>
                      </p>
                    </div>
                    <Switch checked={wahaEnabled} disabled={!canEdit} onChange={setWahaEnabled} />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="URL servidor WAHA">
                      <Input disabled={!canEdit || !wahaEnabled} value={wahaUrl} onChange={(e) => setWahaUrl(e.target.value)} placeholder="http://localhost:3001" />
                    </Field>
                    <Field label="WAHA API Key">
                      <Input type="password" disabled={!canEdit || !wahaEnabled} value={wahaApiKey} onChange={(e) => setWahaApiKey(e.target.value)} placeholder="fintech-waha-secret-2026" />
                    </Field>
                    <Field label="Sesión WAHA">
                      <Input disabled={!canEdit || !wahaEnabled} value={wahaSession} onChange={(e) => setWahaSession(e.target.value)} placeholder="default" />
                    </Field>
                    <Field label="WhatsApp del equipo (recibe alertas automáticas)">
                      <Input disabled={!canEdit || !wahaEnabled} value={wahaAdminPhone} onChange={(e) => setWahaAdminPhone(e.target.value)} placeholder="51999888777" />
                    </Field>
                    <Field label="Límite anti-masivos (máx. mensajes/hora)">
                      <Input type="number" min={5} max={200} disabled={!canEdit || !wahaEnabled} value={wahaMaxPerHour} onChange={(e) => setWahaMaxPerHour(e.target.value)} />
                    </Field>
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 ring-1 ring-zinc-200">
                      <div className="pr-2">
                        <div className="text-[12px] font-medium text-zinc-900">Solo contactos guardados</div>
                        <div className="text-[11px] text-zinc-500">Bloquea envíos masivos a números no agendados</div>
                      </div>
                      <Switch checked={wahaOnlySaved} disabled={!canEdit || !wahaEnabled} onChange={setWahaOnlySaved} />
                    </div>
                  </div>

                  {wahaEnabled && (
                    <div className="mt-3.5 rounded-xl bg-white p-3.5 ring-1 ring-emerald-200/80">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12.5px] font-semibold text-zinc-900">Vinculación QR y prueba</span>
                          {wahaStatus && (
                            <Badge
                              tone={
                                wahaStatus.status === "WORKING"
                                  ? "success"
                                  : wahaStatus.status === "SCAN_QR_CODE" || wahaStatus.status === "STARTING"
                                    ? "warning"
                                    : "neutral"
                              }
                              dot
                            >
                              {wahaStatus.status === "WORKING"
                                ? `Conectado${wahaStatus.me?.pushName ? ` · ${wahaStatus.me.pushName}` : ""}`
                                : wahaStatus.status === "SCAN_QR_CODE"
                                  ? "Escanea el QR"
                                  : wahaStatus.status}
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="secondary" loading={wahaLoading} onClick={() => checkWahaQr(false)}>
                            <QrCode className="h-3.5 w-3.5" />
                            {wahaStatus ? "Actualizar estado / QR" : "Ver QR / Estado"}
                          </Button>
                          <Button type="button" size="sm" variant="secondary" loading={wahaWebhookBusy} onClick={configureWahaWebhook}>
                            <RefreshCw className="h-3.5 w-3.5" />
                            Registrar webhook
                          </Button>
                          <Button type="button" size="sm" variant="secondary" loading={wahaTesting} onClick={sendWahaTest}>
                            <Send className="h-3.5 w-3.5" />
                            Enviar prueba
                          </Button>
                          {wahaUrl && (
                            <a
                              href={`${wahaUrl.replace(/\/+$/, "")}/dashboard`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              Dashboard WAHA
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      {wahaStatus?.qrDataUrl && wahaStatus.status !== "WORKING" && (
                        <div className="mt-3 flex flex-col items-center gap-2 rounded-xl bg-zinc-50 p-4 text-center sm:flex-row sm:text-left">
                          <img
                            src={wahaStatus.qrDataUrl}
                            alt="Código QR de WhatsApp WAHA"
                            className="h-44 w-44 rounded-lg bg-white p-2 ring-1 ring-zinc-200"
                          />
                          <div className="space-y-1.5 text-[12.5px] text-zinc-600">
                            <p className="font-semibold text-zinc-900">Escanea este código QR desde tu WhatsApp</p>
                            <p>1. Abre WhatsApp en tu teléfono.</p>
                            <p>2. Ve a <strong>Dispositivos vinculados → Vincular dispositivo</strong>.</p>
                            <p>3. Apunta la cámara al QR y luego haz clic en <strong>Actualizar estado / QR</strong>.</p>
                          </div>
                        </div>
                      )}

                      {wahaStatus && !wahaStatus.qrDataUrl && wahaStatus.status === "STARTING" && (
                        <div className="mt-2.5 flex items-center gap-2 text-[12px] text-amber-700">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          WAHA está iniciando la sesión. Espera 3 segundos y vuelve a presionar &quot;Actualizar estado / QR&quot;.
                        </div>
                      )}

                      {wahaStatus && (
                        <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-[11.5px] text-zinc-600">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              Webhook esperado:{" "}
                              <code className="rounded bg-white px-1.5 py-0.5 text-[11px] text-zinc-800 ring-1 ring-zinc-200">
                                {wahaStatus.expectedWebhookUrl || "/api/waha/webhook"}
                              </code>
                            </span>
                            <span>
                              {wahaStatus.lastWebhookAt ? (
                                <span className="font-medium text-emerald-700">
                                  Último evento recibido ({wahaStatus.lastWebhookEvent || "ok"})
                                </span>
                              ) : (
                                <span className="text-amber-700">
                                  Aún sin eventos de webhook — usa &quot;Registrar webhook&quot; o define WHATSAPP_HOOK_URL en WAHA
                                </span>
                              )}
                            </span>
                          </div>
                        </div>
                      )}

                      {!wahaStatus && (
                        <p className="mt-2 text-[11.5px] text-zinc-500">
                          Primero guarda los cambios arriba y luego haz clic en <strong>Ver QR / Estado</strong> para mostrar el código QR aquí mismo.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-zinc-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[13px] font-medium text-zinc-900">Depósito en agente / ventanilla</span>
                    <Switch checked={depositoEnabled} disabled={!canEdit} onChange={setDepositoEnabled} />
                  </div>
                  <Field label="Cuenta para depósito en agente">
                    <Input disabled={!canEdit || !depositoEnabled} value={paymentDeposito} onChange={(e) => setPaymentDeposito(e.target.value)} placeholder="BCP Soles / Agente BCP" />
                  </Field>
                </div>
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}>
                  Guardar cambios
                </Button>
              </div>
            )}
          </form>
        </Card>
      )}

      {/* EQUIPO */}
      {tab === "equipo" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ASSIGNABLE_ROLES.map((r) => (
              <Card key={r} className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-medium text-zinc-900">{ROLES[r]}</span>
                  <Badge tone="neutral">Nivel {ROLE_HIERARCHY[r].level}</Badge>
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-500">
                  {ROLE_HIERARCHY[r].summary}
                </p>
              </Card>
            ))}
          </div>
          <Card padded={false}>
          <div className="p-5 pb-2">
            <CardHeader
              title="Equipo del backoffice"
              description="Usuarios con acceso al sistema y sus permisos por rol"
              action={
                canEdit && (
                  <Button size="sm" onClick={() => setUserModal(true)}>
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Nuevo usuario
                  </Button>
                )
              }
            />
          </div>
          <Table>
            <THead>
              <Th>Usuario</Th>
              <Th>Correo</Th>
              <Th>Rol</Th>
              <Th>Supervisor</Th>
              <Th>Estado</Th>
              <Th>Alta</Th>
            </THead>
            <TBody>
              {team.map((m) => {
                const isSelf = m.id === currentUserId;
                const supervisors = team.filter(
                  (u) => u.id !== m.id && u.active && (u.role === "supervisor" || u.role === "admin" || u.role === "analista"),
                );
                const supervisorName = team.find((u) => u.id === m.supervisorId)?.name ?? "Sin asignar";
                return (
                  <Tr key={m.id}>
                    <Td className="font-medium text-zinc-900">
                      {m.name}
                      {isSelf && <span className="ml-2 text-[12px] text-zinc-400">(tú)</span>}
                    </Td>
                    <Td className="text-zinc-600">{m.email}</Td>
                    <Td>
                      {canEdit ? (
                        <Select
                          value={m.role}
                          disabled={updatingId === m.id}
                          onChange={(e) => updateUser(m.id, { role: e.target.value })}
                          className="h-8 w-44 text-[13px]"
                        >
                          {ASSIGNABLE_ROLES.map((key) => (
                            <option key={key} value={key}>
                              {ROLES[key]} (Nivel {ROLE_HIERARCHY[key].level})
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span>{ROLES[m.role as Role] ?? m.role}</span>
                      )}
                    </Td>
                    <Td>
                      {canEdit ? (
                        <Select
                          value={m.supervisorId ?? ""}
                          disabled={updatingId === m.id}
                          onChange={(e) => updateUser(m.id, { supervisorId: e.target.value || null })}
                          className="h-8 w-44 text-[13px]"
                        >
                          <option value="">Sin supervisor</option>
                          {supervisors.map((sup) => (
                            <option key={sup.id} value={sup.id}>
                              {sup.name}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-zinc-600">{supervisorName}</span>
                      )}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2.5">
                        {canEdit && (
                          <Switch
                            checked={m.active}
                            disabled={isSelf || updatingId === m.id}
                            onChange={(val) => updateUser(m.id, { active: val })}
                          />
                        )}
                        <Badge tone={m.active ? "success" : "neutral"}>
                          {m.active ? "Activo" : "Inactivo"}
                        </Badge>
                      </div>
                    </Td>
                    <Td className="text-zinc-500">{date(m.createdAt)}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>

          <Modal
            open={userModal}
            onClose={() => setUserModal(false)}
            title="Nuevo usuario"
            description="Se creará con una contraseña temporal para su primer ingreso"
          >
            <form onSubmit={createUser} className="space-y-4">
              <Field label="Nombre completo">
                <Input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej. Lucía Paredes" />
              </Field>
              <Field label="Correo electrónico">
                <Input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="lucia@fintech.pe" />
              </Field>
              <Field label="Rol">
                <Select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                  {ASSIGNABLE_ROLES.map((key) => (
                    <option key={key} value={key}>
                      {ROLES[key]} (Nivel {ROLE_HIERARCHY[key].level})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Contraseña temporal" hint="Mínimo 6 caracteres">
                <Input required type="text" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Fintech2026" />
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setUserModal(false)}>
                  Cancelar
                </Button>
                <Button type="submit" loading={creatingUser}>
                  Crear usuario
                </Button>
              </div>
            </form>
          </Modal>
        </Card>
        </div>
      )}

      {/* INTELIGENCIA ARTIFICIAL */}
      {tab === "ia" && (
        <form onSubmit={saveAiConfig} className="space-y-5">
          <Card>
            <CardHeader
              title="Proveedor principal de IA de la aplicación"
              description="Elige el proveedor y modelo por defecto que usará Fintech en toda la plataforma (OpenAI, Groq, Gemini, xAI Grok, DeepSeek, Kimi o compatible)."
              action={
                <Badge tone="accent">
                  <Sparkles className="mr-1 h-3 w-3" />
                  Multi-Proveedor
                </Badge>
              }
            />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Proveedor principal de la App">
                <Select
                  disabled={!canEdit}
                  value={aiProvider}
                  onChange={(e) => {
                    const next = e.target.value as AiProviderId;
                    setAiProvider(next);
                    setAiModel(AI_PROVIDERS[next].defaultModel);
                  }}
                >
                  {AI_PROVIDER_LIST.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} {p.supportsVision ? "· Texto + Visión" : "· Solo Texto"}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="Modelo principal"
                hint={
                  AI_PROVIDERS[aiProvider].suggestedModels.length > 0
                    ? `Sugeridos: ${AI_PROVIDERS[aiProvider].suggestedModels.join(", ")}`
                    : "Nombre exacto del modelo en tu endpoint"
                }
              >
                <Input
                  disabled={!canEdit}
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={AI_PROVIDERS[aiProvider].defaultModel}
                />
              </Field>
            </div>

            {(aiProvider === "custom" || Object.values(agentProviders).includes("custom")) && (
              <div className="mt-4">
                <Field
                  label="URL Base del proveedor personalizado (OpenAI-compatible)"
                  hint="Ej. https://openrouter.ai/api/v1 o http://localhost:11434/v1"
                >
                  <Input
                    disabled={!canEdit}
                    value={aiCustomBaseUrl}
                    onChange={(e) => setAiCustomBaseUrl(e.target.value)}
                    placeholder="https://openrouter.ai/api/v1"
                  />
                </Field>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2 rounded-lg bg-indigo-50/70 px-3 py-2 text-[12.5px] text-indigo-800">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                Si el proveedor elegido no soporta imágenes (ej. DeepSeek o Kimi), las tareas de Visión (vouchers, DNI, selfies) usarán automáticamente un proveedor multimodal configurado (Gemini, OpenAI, Grok o Groq).
              </span>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Selección independiente por Agente de IA"
              description="Asigna un proveedor específico a cada agente (ej. Groq o OpenAI para WhatsApp, DeepSeek o Kimi para Riesgo, Gemini para Visión KYC)."
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {AI_AGENTS.map((agent) => {
                const selectedProv = agentProviders[agent.id] || "default";
                const resolvedProv = selectedProv !== "default" && isAiProviderId(selectedProv) ? selectedProv : aiProvider;
                return (
                  <div key={agent.id} className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[13.5px] font-semibold text-zinc-900">{agent.label}</div>
                        <p className="mt-0.5 text-[12px] text-zinc-500">{agent.description}</p>
                      </div>
                      {agent.requiresVision && <Badge tone="accent">Requiere Visión</Badge>}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="Proveedor">
                        <Select
                          disabled={!canEdit}
                          value={selectedProv}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAgentProviders((prev) => ({ ...prev, [agent.id]: val }));
                            if (val !== "default" && isAiProviderId(val)) {
                              setAgentModels((prev) => ({ ...prev, [agent.id]: AI_PROVIDERS[val].defaultModel }));
                            }
                          }}
                        >
                          <option value="default">Usar principal ({AI_PROVIDERS[aiProvider].label})</option>
                          {AI_PROVIDER_LIST.filter((p) => !agent.requiresVision || p.supportsVision).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </Select>
                      </Field>

                      <Field label="Modelo (opcional)">
                        <Input
                          disabled={!canEdit || selectedProv === "default"}
                          value={selectedProv === "default" ? aiModel : agentModels[agent.id]}
                          onChange={(e) => setAgentModels((prev) => ({ ...prev, [agent.id]: e.target.value }))}
                          placeholder={AI_PROVIDERS[resolvedProv].defaultModel}
                        />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="API Keys protegidas por proveedor"
              description="Las claves se guardan cifradas (AES-256-GCM) en el servidor o por variables de entorno (.env / Coolify) y nunca se devuelven al navegador."
            />

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {AI_PROVIDER_LIST.map((p) => {
                const status = aiStatusState?.providers[p.id];
                const isEnv = status?.source === "env";
                const isDb = status?.source === "db";
                return (
                  <div key={p.id} className="rounded-xl border border-zinc-200/80 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[13.5px] font-medium text-zinc-900">{p.label}</div>
                        <div className="text-[11.5px] text-zinc-500">
                          Env: <code className="text-zinc-700">{p.envVar}</code>
                        </div>
                      </div>
                      <Badge tone={status?.configured ? "success" : "neutral"}>
                        {isEnv ? "Entorno (.env)" : isDb ? "Cifrada en BD" : "Sin configurar"}
                      </Badge>
                    </div>

                    {status?.configured && (
                      <div className="mt-2 flex items-center justify-between rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[12px] text-emerald-800">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {status.masked}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={testingProvider === p.id}
                            onClick={() => testAiProvider(p.id, p.id === aiProvider ? aiModel : p.defaultModel)}
                            className="font-medium text-emerald-700 hover:underline disabled:opacity-50"
                          >
                            {testingProvider === p.id ? "Probando..." : "Probar"}
                          </button>
                          {isDb && canEdit && (
                            <button
                              type="button"
                              onClick={() => clearAiKey(p.id)}
                              className="font-medium text-rose-600 hover:underline"
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {canEdit && !isEnv && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <Input
                          type="password"
                          autoComplete="new-password"
                          value={aiKeyInputs[p.id] ?? ""}
                          onChange={(e) => setAiKeyInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                          placeholder={isDb ? "Reemplazar API key..." : `Pegar API key de ${p.label}`}
                          className="h-8 text-[12.5px]"
                        />
                        {aiKeyInputs[p.id]?.trim() && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            loading={testingProvider === p.id}
                            onClick={() => testAiProvider(p.id, p.id === aiProvider ? aiModel : p.defaultModel)}
                          >
                            Probar
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {canEdit && (
              <div className="mt-4 flex justify-end">
                <Button type="submit" loading={savingAi}>
                  Guardar configuración de IA
                </Button>
              </div>
            )}
          </Card>
        </form>
      )}

      {/* INTEGRACIONES */}
      {tab === "integraciones" && (
        <div className="space-y-5">
          <form onSubmit={saveSocialConfig}>
            <Card>
              <CardHeader
                title="Redes Sociales y Canales Omnicanal"
                description="Configura Facebook Messenger, Instagram DM, Telegram, TikTok y el Chat Web Fintech para gestionar todas las conversaciones en /app/conversaciones."
                action={
                  canEdit && (
                    <Button type="submit" size="sm" loading={savingSocial}>
                      Guardar redes sociales
                    </Button>
                  )
                }
              />

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Facebook Messenger */}
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-zinc-900">Facebook Messenger</div>
                      <div className="text-[12px] text-zinc-500">Mensajes de tu página de Facebook</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={socialStatus?.messenger.configured ? "success" : "neutral"}>
                        {socialStatus?.messenger.source === "db"
                          ? "Token en BD"
                          : socialStatus?.messenger.source === "env"
                            ? "Entorno (.env)"
                            : "Sin token"}
                      </Badge>
                      <Switch checked={msgEnabled} disabled={!canEdit} onChange={setMsgEnabled} />
                    </div>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <Field label="Facebook Page ID">
                      <Input
                        disabled={!canEdit}
                        value={msgPageId}
                        onChange={(e) => setMsgPageId(e.target.value)}
                        placeholder="Ej. 104598234120987"
                      />
                    </Field>
                    <Field
                      label="Page Access Token"
                      hint={
                        socialStatus?.messenger.configured
                          ? `Actual: ${socialStatus.messenger.masked} (cifrado)`
                          : "Variable opcional: META_PAGE_ACCESS_TOKEN"
                      }
                    >
                      <div className="flex items-center gap-2">
                        <Input
                          type="password"
                          disabled={!canEdit}
                          value={socialTokenInputs.messenger ?? ""}
                          onChange={(e) => setSocialTokenInputs((p) => ({ ...p, messenger: e.target.value }))}
                          placeholder={socialStatus?.messenger.configured ? "Reemplazar token..." : "Pegar Page Access Token"}
                        />
                        {socialStatus?.messenger.source === "db" && canEdit && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => clearSocialToken("messenger", "Messenger")}>
                            Quitar
                          </Button>
                        )}
                      </div>
                    </Field>
                    <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] text-zinc-500">
                      <span className="truncate font-mono">Webhook: {webhookUrl}</span>
                      <button type="button" onClick={() => copyText(webhookUrl, "Webhook Messenger")} className="ml-2 text-accent-600 hover:underline">
                        Copiar
                      </button>
                    </div>
                  </div>
                </div>

                {/* Instagram DM */}
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-zinc-900">Instagram Direct (DM)</div>
                      <div className="text-[12px] text-zinc-500">Mensajes directos de tu cuenta profesional</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={socialStatus?.instagram.configured ? "success" : "neutral"}>
                        {socialStatus?.instagram.source === "db"
                          ? "Token en BD"
                          : socialStatus?.instagram.source === "env"
                            ? "Entorno (.env)"
                            : "Sin token"}
                      </Badge>
                      <Switch checked={igEnabled} disabled={!canEdit} onChange={setIgEnabled} />
                    </div>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <Field label="Instagram Business Account ID / @usuario">
                      <Input
                        disabled={!canEdit}
                        value={igAccountId}
                        onChange={(e) => setIgAccountId(e.target.value)}
                        placeholder="Ej. @fintech.peru"
                      />
                    </Field>
                    <Field
                      label="Instagram / Page Access Token"
                      hint={
                        socialStatus?.instagram.configured
                          ? `Actual: ${socialStatus.instagram.masked} (cifrado)`
                          : "Variable opcional: META_IG_ACCESS_TOKEN"
                      }
                    >
                      <div className="flex items-center gap-2">
                        <Input
                          type="password"
                          disabled={!canEdit}
                          value={socialTokenInputs.instagram ?? ""}
                          onChange={(e) => setSocialTokenInputs((p) => ({ ...p, instagram: e.target.value }))}
                          placeholder={socialStatus?.instagram.configured ? "Reemplazar token..." : "Pegar Instagram Token"}
                        />
                        {socialStatus?.instagram.source === "db" && canEdit && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => clearSocialToken("instagram", "Instagram")}>
                            Quitar
                          </Button>
                        )}
                      </div>
                    </Field>
                    <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] text-zinc-500">
                      <span className="truncate font-mono">Webhook: {webhookUrl}</span>
                      <button type="button" onClick={() => copyText(webhookUrl, "Webhook Instagram")} className="ml-2 text-accent-600 hover:underline">
                        Copiar
                      </button>
                    </div>
                  </div>
                </div>

                {/* Telegram Bot */}
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-zinc-900">Telegram Bot</div>
                      <div className="text-[12px] text-zinc-500">Atención directa vía @BotFather</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={socialStatus?.telegram.configured ? "success" : "neutral"}>
                        {socialStatus?.telegram.source === "db"
                          ? "Token en BD"
                          : socialStatus?.telegram.source === "env"
                            ? "Entorno (.env)"
                            : "Sin token"}
                      </Badge>
                      <Switch checked={tgEnabled} disabled={!canEdit} onChange={setTgEnabled} />
                    </div>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <Field label="Usuario del Bot">
                      <Input
                        disabled={!canEdit}
                        value={tgUsername}
                        onChange={(e) => setTgUsername(e.target.value)}
                        placeholder="Ej. @FintechPeruBot"
                      />
                    </Field>
                    <Field
                      label="Telegram Bot Token"
                      hint={
                        socialStatus?.telegram.configured
                          ? `Actual: ${socialStatus.telegram.masked} (cifrado)`
                          : "Variable opcional: TELEGRAM_BOT_TOKEN"
                      }
                    >
                      <div className="flex items-center gap-2">
                        <Input
                          type="password"
                          disabled={!canEdit}
                          value={socialTokenInputs.telegram ?? ""}
                          onChange={(e) => setSocialTokenInputs((p) => ({ ...p, telegram: e.target.value }))}
                          placeholder={socialStatus?.telegram.configured ? "Reemplazar token..." : "Pegar token de @BotFather"}
                        />
                        {socialStatus?.telegram.source === "db" && canEdit && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => clearSocialToken("telegram", "Telegram")}>
                            Quitar
                          </Button>
                        )}
                      </div>
                    </Field>
                    <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] text-zinc-500">
                      <span className="truncate font-mono">Webhook: {`${integrations.appUrl}/api/social/telegram/webhook`}</span>
                      <button
                        type="button"
                        onClick={() => copyText(`${integrations.appUrl}/api/social/telegram/webhook`, "Webhook Telegram")}
                        className="ml-2 text-accent-600 hover:underline"
                      >
                        Copiar
                      </button>
                    </div>
                  </div>
                </div>

                {/* TikTok + Chat Web Fintech */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-semibold text-zinc-900">TikTok Business DM</div>
                        <div className="text-[12px] text-zinc-500">Cuenta y token de mensajería</div>
                      </div>
                      <Switch checked={ttEnabled} disabled={!canEdit} onChange={setTtEnabled} />
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field label="Usuario TikTok">
                        <Input
                          disabled={!canEdit}
                          value={ttHandle}
                          onChange={(e) => setTtHandle(e.target.value)}
                          placeholder="@fintech.pe"
                        />
                      </Field>
                      <Field label="Access Token">
                        <Input
                          type="password"
                          disabled={!canEdit}
                          value={socialTokenInputs.tiktok ?? ""}
                          onChange={(e) => setSocialTokenInputs((p) => ({ ...p, tiktok: e.target.value }))}
                          placeholder={socialStatus?.tiktok.configured ? socialStatus.tiktok.masked : "Token TikTok"}
                        />
                      </Field>
                    </div>
                  </div>

                  <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-semibold text-zinc-900">Chat Web Fintech (Portal Público)</div>
                        <div className="text-[12px] text-zinc-500">Widget flotante en vivo conectado a /app/conversaciones</div>
                      </div>
                      <Switch checked={webEnabled} disabled={!canEdit} onChange={setWebEnabled} />
                    </div>
                    <div className="mt-3">
                      <Field label="Mensaje de bienvenida del widget">
                        <Input
                          disabled={!canEdit}
                          value={webWelcome}
                          onChange={(e) => setWebWelcome(e.target.value)}
                          placeholder="¡Hola! En Fintech, ¿Qué imprevisto resolvemos hoy?"
                        />
                      </Field>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </form>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Meta WhatsApp Cloud API"
              description="Estado de conexión y webhook de mensajería"
              action={
                <div className="flex items-center gap-2">
                  <Badge tone={integrations.meta.mock ? "warning" : "accent"}>
                    {integrations.meta.mock ? "Modo prueba (mock)" : "Producción"}
                  </Badge>
                  <Badge tone={integrations.meta.configured ? "success" : "neutral"}>
                    {integrations.meta.configured ? "Configurado" : "Sin credenciales"}
                  </Badge>
                </div>
              }
            />

            <DescriptionList
              cols={2}
              items={[
                { label: "Versión Graph API", value: integrations.meta.version },
                { label: "Plantilla OTP", value: integrations.meta.otpTemplate },
                { label: "Phone Number ID", value: integrations.meta.phoneNumberId || "—" },
                { label: "WABA ID", value: integrations.meta.wabaId || "—" },
                { label: "Access Token", value: integrations.meta.tokenMasked },
                { label: "App Secret", value: integrations.meta.appSecretMasked },
              ]}
            />

            <Divider className="my-4" />

            <div className="space-y-3">
              <div>
                <div className="text-[12.5px] text-zinc-500">URL del webhook</div>
                <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-zinc-100/70 px-3 py-2 font-mono text-[12.5px] text-zinc-800">
                  <span className="truncate">{webhookUrl}</span>
                  <button
                    type="button"
                    onClick={() => copyText(webhookUrl, "URL de webhook")}
                    className="shrink-0 text-zinc-500 hover:text-zinc-900"
                    title="Copiar"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[12.5px] text-zinc-500">Verify token (META_WEBHOOK_VERIFY_TOKEN)</div>
                <div className="mt-1 rounded-lg bg-zinc-100/70 px-3 py-2 font-mono text-[12.5px] text-zinc-800">
                  {integrations.meta.verifyTokenMasked}
                </div>
              </div>

              <div className="pt-1 text-[13px] text-zinc-600">
                <div className="mb-1.5 font-medium text-zinc-900">Pasos para conectar</div>
                <ol className="list-inside list-decimal space-y-1 text-[12.5px] text-zinc-500">
                  <li>Configura <code className="text-zinc-700">META_PHONE_NUMBER_ID</code>, <code className="text-zinc-700">META_ACCESS_TOKEN</code> y <code className="text-zinc-700">META_WEBHOOK_VERIFY_TOKEN</code> en el entorno.</li>
                  <li>En Meta for Developers → WhatsApp → Configuration, registra la URL del webhook y suscríbete a <code className="text-zinc-700">messages</code>.</li>
                  <li>Define <code className="text-zinc-700">META_MOCK_MODE=false</code> para enviar mensajes reales.</li>
                </ol>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Cron de automatizaciones"
              description="Ejecución diaria de recordatorios (cuota por vencer y vencida)"
              action={
                <Badge tone={integrations.cronConfigured ? "success" : "warning"}>
                  {integrations.cronConfigured ? "CRON_SECRET activo" : "CRON_SECRET pendiente"}
                </Badge>
              }
            />

            <p className="text-[13px] leading-relaxed text-zinc-600">
              Programa una tarea diaria (por ejemplo a las 08:30 PET) que invoque el endpoint de automatizaciones con el token secreto configurado en <code className="text-zinc-800">CRON_SECRET</code>.
            </p>

            <div className="mt-4">
              <div className="flex items-center justify-between text-[12.5px] text-zinc-500">
                <span>Ejemplo de llamada</span>
                <button
                  type="button"
                  onClick={() => copyText(cronCommand, "Comando curl")}
                  className="inline-flex items-center gap-1 text-accent-600 hover:text-accent-700"
                >
                  <Copy className="h-3 w-3" />
                  Copiar
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-lg bg-zinc-900 p-3 font-mono text-[12px] text-zinc-100">
                {cronCommand}
              </pre>
            </div>
          </Card>
          </div>

          <form onSubmit={saveSmtpConfig}>
            <Card>
              <CardHeader
                title="Correo electrónico SMTP (confirmación de registro y notificaciones)"
                description="Fintech envía prioritariamente al correo del cliente la confirmación de acceso, aprobación de crédito, desembolsos y pagos, y adicionalmente notifica por WhatsApp."
                action={
                  <Badge tone={smtpStatus?.configured ? "success" : "warning"}>
                    {smtpStatus?.configured
                      ? smtpStatus.source === "db"
                        ? "Configurado (cifrado en BD)"
                        : "Configurado (.env)"
                      : "Modo prueba (sin SMTP)"}
                  </Badge>
                }
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Servidor SMTP (Host)">
                  <Input disabled={!canEdit} value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com o smtp.resend.com" />
                </Field>
                <Field label="Puerto">
                  <Input disabled={!canEdit} type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} placeholder="587" />
                </Field>
                <Field label="Usuario SMTP">
                  <Input disabled={!canEdit} value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="notificaciones@fintech.pe" />
                </Field>
                <Field
                  label="Contraseña / App Password"
                  hint={smtpStatus?.configured ? `Actual: ${smtpStatus.passMasked}` : "Se guarda cifrada (AES-256-GCM)"}
                >
                  <Input
                    disabled={!canEdit}
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder={smtpStatus?.configured ? "Reemplazar contraseña..." : "Contraseña SMTP"}
                  />
                </Field>
              </div>

              <div className="mt-4 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                <Field label="Remitente (From)">
                  <Input disabled={!canEdit} value={smtpFrom} onChange={(e) => setSmtpFrom(e.target.value)} placeholder="Fintech <no-reply@fintech.pe>" />
                </Field>
                <Field label="Correo para prueba de envío">
                  <Input disabled={!canEdit} type="email" value={smtpTestEmail} onChange={(e) => setSmtpTestEmail(e.target.value)} placeholder="tu-correo@ejemplo.com" />
                </Field>
                <div className="flex items-center justify-between gap-2 pb-1">
                  <div className="flex items-center gap-2">
                    <Switch checked={smtpSecure} disabled={!canEdit} onChange={setSmtpSecure} />
                    <span className="text-[12.5px] text-zinc-600">TLS/SSL (465)</span>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-2">
                      <Button type="button" size="sm" variant="secondary" loading={testingSmtp} onClick={testSmtpConfig}>
                        Probar SMTP
                      </Button>
                      <Button type="submit" size="sm" loading={savingSmtp}>
                        Guardar SMTP
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </form>
        </div>
      )}

      {/* AUDITORÍA */}
      {tab === "auditoria" && canEdit && (
        <Card padded={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
            <div>
              <h3 className="text-[14.5px] font-medium text-zinc-900">Bitácora de auditoría</h3>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                Últimas 100 acciones registradas en leads, clientes, desembolsos, pagos y cobranza.
              </p>
            </div>
            <Input
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Filtrar por usuario, acción o código..."
              className="h-9 !w-64 text-[13px]"
            />
          </div>
          <Table>
            <THead>
              <Th>Fecha</Th>
              <Th>Usuario</Th>
              <Th>Tipo</Th>
              <Th>Detalle</Th>
              <Th>Registro</Th>
            </THead>
            <TBody>
              {auditLogs
                .filter((a) => {
                  const q = auditQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    a.userName.toLowerCase().includes(q) ||
                    a.description.toLowerCase().includes(q) ||
                    a.targetLabel.toLowerCase().includes(q) ||
                    a.type.toLowerCase().includes(q)
                  );
                })
                .map((a) => (
                  <Tr key={a.id}>
                    <Td className="text-zinc-500">{dateTime(a.createdAt)}</Td>
                    <Td>
                      <span className="font-medium text-zinc-900">{a.userName}</span>
                      {a.userRole && (
                        <span className="ml-1.5 text-[12px] text-zinc-400">
                          ({ROLES[a.userRole as Role] ?? a.userRole})
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone="neutral">{a.type}</Badge>
                    </Td>
                    <Td className="max-w-md whitespace-normal text-zinc-700">{a.description}</Td>
                    <Td className="num text-zinc-500">{a.targetLabel}</Td>
                  </Tr>
                ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
