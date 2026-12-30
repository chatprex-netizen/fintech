"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, FileText, History, Home, LogOut, Menu, MessageCircle, Receipt, RefreshCw, Sparkles, UserRound, X } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  DISBURSEMENT_BANKS,
  EMPLOYMENT,
  FREQUENCIES,
  INSTALLMENT_STATUS,
  LOAN_STATUS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  PURPOSES,
  stageLabel,
  stageTone,
  type Tone,
} from "@/lib/constants";
import { date, daysBetween, money, percent, phone as formatPhone, startOfDay } from "@/lib/format";
import {
  CLIENT_AMOUNT_TIERS,
  calculateLoanSettlement,
  isSinglePayment,
  simulate,
  tieredMonthlyRate,
  type CommercialLimits,
} from "@/lib/loan";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, EmptyState, Progress } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { PortalLogo } from "./portal-chrome";
import { PlatformActionsSection } from "./platform-actions-section";
import { ClientYapePlinPay } from "./client-yape-plin-pay";
import { ClientExtendPanel } from "./client-extend-panel";
import { PasskeyManager } from "./passkey-manager";
import type { PaymentPlatformConfig, PaymentPlatformId } from "@/lib/payment-config";

export type ClientPortalData = {
  dni: string;
  code: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  district: string;
  employment: string;
  monthlyIncome: number;
  workplace: string;
  workAddress: string;
  workPhone: string;
  disbursementBank: string;
  disbursementAccount: string;
  documents: {
    id: string;
    type: string;
    mimeType: string;
    size: number;
    createdAt: string;
  }[];
  chargeAdminFee: boolean;
  chargeIgv: boolean;
  limits: CommercialLimits;
  paidLoansCount: number;
  maxEligibleAmount: number;
  isClient: boolean;
  paymentAccounts: {
    companyName: string;
    yape: string;
    plin: string;
    bank: string;
    cci: string;
  };
  paymentPlatforms: PaymentPlatformConfig[];
  culqiMode?: "sandbox" | "live";
  yapeQrUrl?: string;
  plinQrUrl?: string;
  lead: {
    id: string;
    code: string;
    amount: number;
    installments: number;
    purpose: string;
    stage: string;
    createdAt: string;
  } | null;
  loans: {
    id: string;
    code: string;
    principal: number;
    monthlyRate: number;
    installments: number;
    frequency: string;
    fee: number;
    totalAmount: number;
    status: string;
    renewalNumber: number;
    startDate: string;
    renewal: {
      totalCharges: number;
      tenPercentCapital: number;
      requiredAmount: number;
      totalPaid: number;
      missingForRenewal: number;
      missingForExtension: number;
      remainingBalance: number;
      canRenewNow: boolean;
      canExtendNow: boolean;
    };
    schedule: {
      id: string;
      number: number;
      dueDate: string;
      principal: number;
      interest: number;
      amount: number;
      lateFee: number;
      paidAmount: number;
      status: string;
    }[];
    payments: {
      id: string;
      amount: number;
      method: string;
      bank: string | null;
      reference: string | null;
      status: string;
      paidAt: string;
    }[];
  }[];
};

export function ClientPortal({ data }: { data: ClientPortalData }) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"prestamo" | "pagos" | "extender" | "datos" | "historial">("prestamo");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [selfieError, setSelfieError] = useState(false);

  const selfieDoc = data.documents.find((d) => d.type === "selfie");
  const selfieUrl = selfieDoc && !selfieError ? `/api/files/${selfieDoc.id}` : null;
  const initials = `${data.firstName?.slice(0, 1) || ""}${data.lastName?.slice(0, 1) || ""}`.toUpperCase() || "MI";

  // Perfil editable
  const [phone, setPhone] = useState(data.phone);
  const [email, setEmail] = useState(data.email);
  const [address, setAddress] = useState(data.address);
  const [district, setDistrict] = useState(data.district);
  const [employment, setEmployment] = useState(data.employment);
  const [monthlyIncome, setMonthlyIncome] = useState(String(data.monthlyIncome || ""));
  const [workplace, setWorkplace] = useState(data.workplace || "");
  const [workAddress, setWorkAddress] = useState(data.workAddress || "");
  const [workPhone, setWorkPhone] = useState(data.workPhone || "");
  const [disbursementBank, setDisbursementBank] = useState(data.disbursementBank || "BCP");
  const [disbursementAccount, setDisbursementAccount] = useState(data.disbursementAccount || "");
  const [savingProfile, setSavingProfile] = useState(false);

  // Carga de documentos de sustento
  const [docType, setDocType] = useState("recibo_servicio");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Modal solicitar / renovar
  const [loanModal, setLoanModal] = useState(false);
  const [reqAmount, setReqAmount] = useState(() =>
    Math.max(data.limits.minAmount, Math.min(data.maxEligibleAmount, 400)),
  );
  const [reqFreq, setReqFreq] = useState("unico_mensual");
  const [reqInstallments, setReqInstallments] = useState(1);
  const [reqPurpose, setReqPurpose] = useState(data.lead?.purpose ?? "negocio");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("yape");
  const [payRef, setPayRef] = useState("");
  const [submittingLoan, setSubmittingLoan] = useState(false);
  const [recentWhatsappConfirmUrl, setRecentWhatsappConfirmUrl] = useState<string | null>(null);

  // Modal pago multiplataforma desde Mi cuenta
  const [payModal, setPayModal] = useState(false);
  const [voucherPlatform, setVoucherPlatform] = useState("yape");
  const [voucherAmount, setVoucherAmount] = useState("");
  const [voucherBank, setVoucherBank] = useState("Yape");
  const [voucherRef, setVoucherRef] = useState("");
  const [voucherFile, setVoucherFile] = useState<File | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);

  // Modal extensión bajo mismas condiciones
  const [extendModal, setExtendModal] = useState(false);
  const [extPlatform, setExtPlatform] = useState("yape");
  const [extRef, setExtRef] = useState("");
  const [extVoucher, setExtVoucher] = useState<File | null>(null);
  const [submittingExtend, setSubmittingExtend] = useState(false);

  const activeLoan = data.loans.find((l) => ["vigente", "en_mora"].includes(l.status));
  const pendingLoan = data.loans.find((l) => l.status === "pendiente");
  const lastPaidLoan = data.loans.find((l) => l.status === "pagado");

  // Si un cliente recurrente llega desde /solicitar tras autenticarse (clave o huella), abrir directo el modal sin pedir documentos
  useEffect(() => {
    if (typeof window === "undefined" || pendingLoan) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("solicitar") !== "1") return;
    const rawMonto = Number(sp.get("monto"));
    const rawPlazo = sp.get("plazo");
    if (Number.isFinite(rawMonto) && rawMonto >= data.limits.minAmount) {
      setReqAmount(Math.min(data.maxEligibleAmount, Math.max(data.limits.minAmount, rawMonto)));
    }
    if (rawPlazo && ["unico_semanal", "unico_quincenal", "unico_mensual"].includes(rawPlazo)) {
      setReqFreq(rawPlazo);
      setReqInstallments(1);
    }
    if (activeLoan && activeLoan.renewal.missingForRenewal > 0) {
      setPayAmount(activeLoan.renewal.missingForRenewal.toFixed(2));
    }
    setLoanModal(true);
    window.history.replaceState({}, "", "/cuenta");
  }, [activeLoan, pendingLoan, data.limits.minAmount, data.maxEligibleAmount]);

  const effInst = isSinglePayment(reqFreq)
    ? 1
    : Math.max(data.limits.minInstallments, Math.min(data.limits.maxInstallments, reqInstallments));
  const sim = simulate(
    reqAmount,
    effInst,
    undefined,
    reqFreq,
    data.chargeAdminFee ? data.limits.adminFee : 0,
    data.chargeIgv ? data.limits.igvRate : 0,
  );

  async function logout() {
    await fetch("/api/client-auth/logout", { method: "POST" });
    router.push("/cuenta/login");
    router.refresh();
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api("/api/cuenta/profile", {
        method: "PATCH",
        json: {
          phone,
          email,
          address,
          district,
          employment,
          monthlyIncome: Number(monthlyIncome) || undefined,
          workplace,
          workAddress,
          workPhone,
          disbursementBank,
          disbursementAccount,
        },
      });
      toast("Tus datos fueron actualizados");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudieron guardar los cambios", "error");
    } finally {
      setSavingProfile(false);
    }
  }

  async function uploadSupportingDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile) {
      toast("Selecciona un archivo para subir", "error");
      return;
    }
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.set("type", docType);
      fd.set("file", docFile);
      const res = await fetch("/api/cuenta/documents", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo subir el documento");
      toast("Documento subido correctamente");
      setDocFile(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al subir documento", "error");
    } finally {
      setUploadingDoc(false);
    }
  }

  function openPayModal(initialPlatform?: PaymentPlatformId) {
    if (!activeLoan) return;
    const enabled = data.paymentPlatforms.filter((p) => p.enabled);
    const chosen = initialPlatform ?? enabled[0]?.id ?? "yape";
    const nextInst = activeLoan.schedule.find((s) => s.status !== "pagada");
    const suggested = nextInst
      ? Math.max(0, Math.round((nextInst.amount + nextInst.lateFee - nextInst.paidAmount) * 100) / 100)
      : activeLoan.renewal.remainingBalance;
    handlePlatformChange(chosen, false);
    setVoucherAmount(suggested > 0 ? suggested.toFixed(2) : "");
    setVoucherRef("");
    setVoucherFile(null);
    setPayModal(true);
  }

  function handlePlatformChange(method: string, isExt = false) {
    const bankDefaults: Record<string, string> = {
      yape: "Yape",
      plin: "Plin",
      transferencia: "BCP",
      ligo: "Ligo",
      pagoefectivo: "PagoEfectivo",
      deposito: "BCP",
      efectivo: "Efectivo",
    };
    if (isExt) {
      setExtPlatform(method);
    } else {
      setVoucherPlatform(method);
      setVoucherBank(bankDefaults[method] ?? "Otro");
    }
  }

  async function submitClientPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLoan) return;
    if (!voucherFile) {
      toast("Adjunta la imagen o captura del comprobante de pago", "error");
      return;
    }
    setSubmittingPay(true);
    try {
      const fd = new FormData();
      fd.set("loanId", activeLoan.id);
      fd.set("amount", voucherAmount);
      fd.set("method", voucherPlatform);
      fd.set("bank", voucherBank);
      fd.set("reference", voucherRef);
      fd.set("voucher", voucherFile);
      const res = await fetch("/api/public/payments", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo registrar el pago");
      toast("Pago reportado. Verificaremos tu comprobante en breve.");
      setPayModal(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al reportar el pago", "error");
    } finally {
      setSubmittingPay(false);
    }
  }

  async function submitExtension(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLoan) return;
    setSubmittingExtend(true);
    const waWin = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    try {
      const fd = new FormData();
      fd.set("loanId", activeLoan.id);
      if (activeLoan.renewal.missingForExtension > 0.01) {
        fd.set("paymentAmount", activeLoan.renewal.missingForExtension.toFixed(2));
        fd.set("paymentMethod", extPlatform);
        fd.set("paymentReference", extRef);
        if (extVoucher) fd.set("voucher", extVoucher);
      }
      const res = await fetch("/api/cuenta/extend", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo solicitar la extensión");
      toast("Extensión registrada bajo las mismas condiciones");
      if (json.whatsappConfirmUrl) {
        setRecentWhatsappConfirmUrl(json.whatsappConfirmUrl);
        if (waWin && !waWin.closed) {
          waWin.location.href = json.whatsappConfirmUrl;
        } else {
          window.open(json.whatsappConfirmUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        waWin?.close();
      }
      setExtendModal(false);
      router.refresh();
    } catch (err) {
      waWin?.close();
      toast(err instanceof Error ? err.message : "Error al extender el préstamo", "error");
    } finally {
      setSubmittingExtend(false);
    }
  }

  function openLoanModal() {
    if (activeLoan) {
      setPayAmount(
        activeLoan.renewal.missingForRenewal > 0 ? activeLoan.renewal.missingForRenewal.toFixed(2) : "",
      );
    }
    setLoanModal(true);
  }

  async function submitLoanOrRenewal(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingLoan(true);
    const waWin = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    try {
      const res = await api<{ code: string; mode: string; whatsappConfirmUrl?: string | null }>("/api/cuenta/loans", {
        method: "POST",
        json: {
          amount: reqAmount,
          frequency: reqFreq,
          installments: effInst,
          purpose: reqPurpose,
          ...(activeLoan && activeLoan.renewal.missingForRenewal > 0
            ? {
                paymentAmount: Number(payAmount),
                paymentMethod: payMethod,
                paymentReference: payRef,
              }
            : {}),
        },
      });
      toast(
        res.mode === "renewed"
          ? `Renovación ${res.code} registrada correctamente`
          : res.mode === "lead_updated"
            ? `Solicitud ${res.code} actualizada`
            : `Solicitud ${res.code} enviada`,
      );
      if (res.whatsappConfirmUrl) {
        setRecentWhatsappConfirmUrl(res.whatsappConfirmUrl);
        if (waWin && !waWin.closed) {
          waWin.location.href = res.whatsappConfirmUrl;
        } else {
          window.open(res.whatsappConfirmUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        waWin?.close();
      }
      setLoanModal(false);
      router.refresh();
    } catch (err) {
      waWin?.close();
      toast(err instanceof Error ? err.message : "No se pudo procesar la solicitud", "error");
    } finally {
      setSubmittingLoan(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 pb-20 text-zinc-900 md:pb-8">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-8">
          <PortalLogo />
          <div className="hidden items-center gap-3 md:flex">
            <span className="text-[13px] text-zinc-500">
              {data.firstName} {data.lastName} · <span className="num">{data.code}</span>
            </span>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
              Salir
            </Button>
          </div>
          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              aria-label={mobileMenu ? "Cerrar menú" : "Abrir menú"}
              onClick={() => setMobileMenu((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800"
            >
              {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="bg-white px-4 pb-4 pt-1 md:hidden">
            <div className="space-y-1">
              <div className="px-3 py-1.5 text-[12.5px] text-zinc-500">
                {data.firstName} {data.lastName} · <span className="num">{data.code}</span>
              </div>
              {[
                { id: "prestamo" as const, label: "Mi préstamo", icon: Home },
                { id: "pagos" as const, label: "Pagos", icon: Receipt },
                { id: "extender" as const, label: "Extender", icon: RefreshCw },
                { id: "datos" as const, label: "Mis datos", icon: UserRound },
                { id: "historial" as const, label: "Historial", icon: History },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMenu(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium ${
                      tab === item.id ? "bg-accent-50 text-accent-700" : "text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </header>

      <nav
        aria-label="Navegación de Mi cuenta"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-white/95 px-1 py-1.5 backdrop-blur md:hidden"
      >
        {[
          { id: "prestamo" as const, label: "Préstamo", icon: Home },
          { id: "pagos" as const, label: "Pagos", icon: Receipt },
          { id: "extender" as const, label: "Extender", icon: RefreshCw },
          { id: "datos" as const, label: "Datos", icon: UserRound },
          { id: "historial" as const, label: "Historial", icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium ${
                active ? "text-accent-600" : "text-zinc-500"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={active ? 2.1 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4 sm:px-8 sm:py-6">
        <div className="bg-fintech-hero-gradient relative overflow-hidden rounded-2xl px-5 py-5 text-white shadow-md sm:px-6 sm:py-6">
          <div className="relative flex items-center justify-between gap-4">
            {/* Izquierda: Avatar selfie + Nombre y DNI */}
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-white/60 bg-white/15 backdrop-blur-sm sm:h-16 sm:w-16">
                {selfieUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selfieUrl}
                    alt={`Selfie de ${data.firstName}`}
                    onError={() => setSelfieError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[18px] font-semibold tracking-tight text-white">
                    {initials}
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-white backdrop-blur-sm">
                  Mi cuenta Fintech
                </span>
                <h1 className="truncate text-[22px] font-semibold leading-tight tracking-tight text-white sm:text-[26px]">
                  Hola, {data.firstName}
                </h1>
                <p className="truncate text-[13px] text-white/90">
                  DNI <span className="num font-semibold text-white">{data.dni}</span> · {formatPhone(data.phone)}
                </p>
              </div>
            </div>

            {/* Derecha: Imagen de Fintech optimizada */}
            <div className="relative hidden shrink-0 sm:block">
              <Image
                src="/images/fintech-hero.png"
                alt="Fintech — Tu amigo de confianza"
                width={220}
                height={146}
                priority
                className="h-28 w-auto object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.24)] md:h-32"
              />
            </div>
          </div>
        </div>

        <PasskeyManager compact />

        {recentWhatsappConfirmUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-[13px] text-emerald-900">
            <div>
              <p className="font-semibold">¡Solicitud confirmada! Abre tu chat de WhatsApp</p>
              <p className="text-[12px] text-emerald-700">
                Envíanos el resumen prellenado con tus datos, monto y plazo para agilizar tu evaluación.
              </p>
            </div>
            <a
              href={recentWhatsappConfirmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" strokeWidth={2} />
              Confirmar por WhatsApp
            </a>
          </div>
        )}

        <UnderlineTabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "prestamo", label: "Mi préstamo" },
            { id: "pagos", label: "Pagos" },
            { id: "extender", label: "Extender" },
            { id: "datos", label: "Mis datos" },
            { id: "historial", label: "Historial", count: data.loans.length },
          ]}
        />

        {tab === "prestamo" && (
          <div className="space-y-5">
            <PlatformActionsSection
              mode="portal"
              hasActiveLoan={Boolean(activeLoan)}
              platforms={data.paymentPlatforms}
              onSolicitar={openLoanModal}
              onPagar={() => (activeLoan ? openPayModal() : setTab("pagos"))}
              onSelectPlatform={(platformId) => {
                if (activeLoan) {
                  openPayModal(platformId);
                } else {
                  handlePlatformChange(platformId, false);
                  setTab("pagos");
                }
              }}
              onExtender={() => setTab("extender")}
            />

            {pendingLoan && (
              <Card>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <Badge tone="info" dot>
                        Aprobado · Por desembolsar
                      </Badge>
                      <h2 className="mt-2 text-[17px] font-semibold text-zinc-900">
                        Préstamo {pendingLoan.code} · {money(pendingLoan.principal)}
                      </h2>
                      <p className="mt-1 text-[13.5px] text-zinc-500">
                        Modalidad: {FREQUENCIES[pendingLoan.frequency]?.label ?? pendingLoan.frequency} · Total a pagar{" "}
                        <span className="num font-medium text-zinc-800">{money(pendingLoan.totalAmount)}</span>. Un asesor
                        confirmará el desembolso por WhatsApp.
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => router.refresh()}>
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Actualizar estado
                    </Button>
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-1 text-[11.5px]">
                    {[
                      { label: "Solicitud", done: true, active: false },
                      { label: "Evaluación", done: true, active: false },
                      { label: "Aprobado", done: true, active: false },
                      { label: "Desembolso", done: false, active: true },
                    ].map((st, idx) => (
                      <div key={st.label} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full ${
                            st.done ? "bg-emerald-500" : st.active ? "bg-accent-500" : "bg-zinc-200"
                          }`}
                        />
                        <div className="flex items-center gap-1 font-medium text-zinc-700">
                          <span className="num text-zinc-400">{idx + 1}.</span>
                          <span className="truncate">{st.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            )}

            {activeLoan && (
              <>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <Badge tone={(LOAN_STATUS[activeLoan.status]?.tone ?? "neutral") as Tone} dot>
                        {LOAN_STATUS[activeLoan.status]?.label ?? activeLoan.status}
                      </Badge>
                      <h2 className="mt-2 text-[20px] font-semibold text-zinc-900">
                        Préstamo {activeLoan.code}
                      </h2>
                      <p className="mt-0.5 text-[13.5px] text-zinc-500">
                        Capital {money(activeLoan.principal)} · {FREQUENCIES[activeLoan.frequency]?.label ?? activeLoan.frequency}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 text-right">
                      <div>
                        <span className="block text-[12.5px] text-zinc-500">Saldo pendiente</span>
                        <span className="num text-[24px] font-semibold text-zinc-900">
                          {money(activeLoan.renewal.remainingBalance)}
                        </span>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link
                          href={`/prestamos/${activeLoan.id}/resumen?print=1`}
                          target="_blank"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-200/70"
                        >
                          <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Contrato / PDF
                        </Link>
                        <Button onClick={() => openPayModal()}>
                          <Receipt className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Pagar cuota / voucher
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 space-y-2">
                    <div className="flex justify-between text-[12.5px] text-zinc-500">
                      <span>Pagado: {money(activeLoan.renewal.totalPaid)}</span>
                      <span>Total préstamo: {money(activeLoan.totalAmount)}</span>
                    </div>
                    <Progress
                      value={
                        activeLoan.totalAmount > 0
                          ? (activeLoan.renewal.totalPaid / activeLoan.totalAmount) * 100
                          : 0
                      }
                    />
                  </div>
                  {(() => {
                    const nextInst = activeLoan.schedule.find((s) => s.status !== "pagada");
                    if (!nextInst) return null;
                    const lateDays = daysBetween(startOfDay(new Date(nextInst.dueDate)), startOfDay(new Date()));
                    const nextAmount = Math.max(0, nextInst.amount + nextInst.lateFee - nextInst.paidAmount);
                    return (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-4 py-2.5 text-[13px]">
                        <div>
                          <span className="text-zinc-500">
                            Próximo vencimiento (Cuota #{nextInst.number}):
                          </span>{" "}
                          <strong className="text-zinc-900">{date(nextInst.dueDate)}</strong>
                          <span className="text-zinc-400"> · </span>
                          <span className="num font-semibold text-zinc-900">{money(nextAmount)}</span>
                        </div>
                        {lateDays > 0 ? (
                          <Badge tone="danger">{lateDays} día(s) de atraso</Badge>
                        ) : (
                          <Badge tone="success">Al día</Badge>
                        )}
                      </div>
                    );
                  })()}
                  {(() => {
                    const unpaidCount = activeLoan.schedule.filter((s) => s.status !== "pagada").length;
                    if (unpaidCount <= 1) return null;
                    const settle = calculateLoanSettlement(
                      {
                        startDate: activeLoan.startDate,
                        disbursedAt: activeLoan.startDate,
                        igvRate: data.chargeIgv ? data.limits.igvRate : 0,
                        schedule: activeLoan.schedule,
                      },
                      new Date(),
                    );
                    if (settle.interestSavings <= 0.5) return null;
                    return (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-4 py-2.5 text-[12.5px] text-emerald-900">
                        <div>
                          <strong>¿Quieres cancelar hoy?</strong> Liquidación anticipada estimada:{" "}
                          <span className="num font-semibold">{money(settle.totalSettlement)}</span>{" "}
                          <span className="text-emerald-700">
                            (ahorras <span className="num font-semibold">{money(settle.interestSavings)}</span> en intereses no devengados).
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </Card>

                {/* Bloque de extensión bajo mismas condiciones */}
                <Card className="bg-white">
                  <CardHeader
                    title="Extender préstamo (mismas condiciones)"
                    description="Mantén el mismo capital, tasa, modalidad y cuotas pagando únicamente los intereses y costos generados."
                    action={
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setExtPlatform("yape");
                          setExtRef("");
                          setExtVoucher(null);
                          setExtendModal(true);
                        }}
                      >
                        <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
                        Extender préstamo
                      </Button>
                    }
                  />
                  <div className="grid gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-4">
                    <div>
                      <span className="block text-zinc-400">Capital a extender</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.principal)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Costos e intereses</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.renewal.totalCharges)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Ya abonado</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.renewal.totalPaid)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Pendiente para extender</span>
                      <span className="num mt-0.5 block font-semibold text-zinc-900">
                        {activeLoan.renewal.canExtendNow
                          ? "Listo (S/ 0.00)"
                          : money(activeLoan.renewal.missingForExtension)}
                      </span>
                    </div>
                  </div>
                </Card>

                {/* Bloque de renovación anticipada */}
                <Card className="bg-white">
                  <CardHeader
                    title="Renovar préstamo"
                    description="Puedes renovar al cancelar todo el préstamo o abonando el 100 % de intereses/cargos + 10 % del capital."
                    action={
                      <Button onClick={openLoanModal}>
                        <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
                        Renovar ahora
                      </Button>
                    }
                  />
                  <div className="grid gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-4">
                    <div>
                      <span className="block text-zinc-400">Intereses + gastos + IGV</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.renewal.totalCharges)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">10 % del capital</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.renewal.tenPercentCapital)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Mínimo para renovar</span>
                      <span className="num mt-0.5 block font-medium text-zinc-900">
                        {money(activeLoan.renewal.requiredAmount)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Falta abonar hoy</span>
                      <span className="num mt-0.5 block font-semibold text-accent-600">
                        {activeLoan.renewal.missingForRenewal > 0
                          ? money(activeLoan.renewal.missingForRenewal)
                          : "Habilitado (S/ 0.00)"}
                      </span>
                    </div>
                  </div>
                </Card>

                {/* Cronograma */}
                <Card padded={false}>
                  <div className="px-5 pt-5">
                    <CardHeader title="Cronograma de pagos" />
                  </div>
                  <Table>
                    <THead>
                      <Th>#</Th>
                      <Th>Vencimiento</Th>
                      <Th>Capital</Th>
                      <Th>Int. + Gastos + IGV</Th>
                      <Th>Cuota</Th>
                      <Th>Pagado</Th>
                      <Th>Estado</Th>
                    </THead>
                    <TBody>
                      {activeLoan.schedule.map((s) => {
                        const st = INSTALLMENT_STATUS[s.status] ?? { label: s.status, tone: "neutral" as Tone };
                        return (
                          <Tr key={s.id}>
                            <Td className="num text-zinc-500">{s.number}</Td>
                            <Td>{date(s.dueDate)}</Td>
                            <Td className="num">{money(s.principal)}</Td>
                            <Td className="num text-zinc-500">{money(s.amount - s.principal)}</Td>
                            <Td className="num font-medium">{money(s.amount + s.lateFee)}</Td>
                            <Td className="num">{money(s.paidAmount)}</Td>
                            <Td>
                              <Badge tone={st.tone} dot>
                                {st.label}
                              </Badge>
                            </Td>
                          </Tr>
                        );
                      })}
                    </TBody>
                  </Table>
                </Card>
              </>
            )}

            {!activeLoan && !pendingLoan && data.isClient && (
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-700">
                      <Sparkles className="h-4 w-4" strokeWidth={1.75} />
                      {lastPaidLoan ? "Préstamo anterior cancelado" : "Listo para tu préstamo"}
                    </div>
                    <h2 className="text-[18px] font-semibold text-zinc-900">
                      {lastPaidLoan
                        ? `¡Excelente! Cumpliste con ${lastPaidLoan.code} y sigues construyendo tu historial.`
                        : "¡Hola! En Fintech, ¿Qué imprevisto resolvemos hoy?"}
                    </h2>
                    <p className="text-[13.5px] text-zinc-500">
                      Elige entre S/ 250 y S/ 1,000 en un solo pago o en cuotas.
                    </p>
                  </div>
                  <Button onClick={openLoanModal}>
                    {lastPaidLoan ? "Renovar préstamo" : "Solicitar préstamo"}
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                </div>
              </Card>
            )}

            {!data.isClient && data.lead && (
              <Card>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <Badge tone={stageTone(data.lead.stage)} dot>
                        {stageLabel(data.lead.stage)}
                      </Badge>
                      <h2 className="text-[18px] font-semibold text-zinc-900">
                        Solicitud {data.lead.code} · {money(data.lead.amount)}
                      </h2>
                      <p className="text-[13.5px] text-zinc-500">
                        {data.lead.stage === "rechazado"
                          ? "Tu solicitud no pudo ser aprobada en esta ocasión. Escríbenos por WhatsApp si deseas mayor detalle."
                          : "Tu registro ya está completo. Estamos evaluando tu solicitud y nos comunicaremos por WhatsApp. Puedes actualizar tus datos o ajustar el monto mientras tanto."}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => router.refresh()}>
                        <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Actualizar
                      </Button>
                      {!["rechazado", "convertido"].includes(data.lead.stage) && (
                        <Button variant="secondary" size="sm" onClick={openLoanModal}>
                          Ajustar monto / plazo
                        </Button>
                      )}
                    </div>
                  </div>
                  {data.lead.stage !== "rechazado" && (
                    <div className="grid grid-cols-4 gap-2 pt-1 text-[11.5px]">
                      {(() => {
                        const stageRank: Record<string, number> = {
                          nuevo: 1,
                          contactado: 1,
                          evaluacion: 2,
                          aprobado: 3,
                          convertido: 4,
                        };
                        const rank = stageRank[data.lead.stage] ?? 1;
                        return [
                          { label: "Recibida", step: 1 },
                          { label: "Evaluación", step: 2 },
                          { label: "Aprobada", step: 3 },
                          { label: "Desembolso", step: 4 },
                        ].map((s) => (
                          <div key={s.label} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                rank > s.step
                                  ? "bg-emerald-500"
                                  : rank === s.step
                                    ? "bg-accent-500"
                                    : "bg-zinc-200"
                              }`}
                            />
                            <div className="flex items-center gap-1 font-medium text-zinc-700">
                              <span className="num text-zinc-400">{s.step}.</span>
                              <span className="truncate">{s.label}</span>
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>
        )}

        {tab === "pagos" && (
          <div className="space-y-5">
            <Card>
              <CardHeader
                title="Módulo de pagos"
                description="Realiza tu pago por Yape, Plin, transferencia bancaria, Ligo, PagoEfectivo o agente y sube tu comprobante para verificación."
              />
              {!activeLoan ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-zinc-50 p-4 text-[13.5px] text-zinc-600">
                    {pendingLoan
                      ? `Tu préstamo ${pendingLoan.code} está en revisión para desembolso. Apenas esté vigente podrás reportar tus pagos desde aquí.`
                      : "Aún no tienes un préstamo vigente para pagar. Cuando tu solicitud sea desembolsada podrás registrar tus abonos aquí."}
                  </div>
                  <div>
                    <h4 className="mb-2.5 text-[13px] font-medium text-zinc-900">
                      Cuentas y plataformas habilitadas
                    </h4>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {data.paymentPlatforms
                        .filter((p) => p.enabled)
                        .map((p) => (
                          <div key={p.id} className="rounded-xl bg-zinc-50 p-3.5 text-[13px]">
                            <div className="font-medium text-zinc-900">{p.name}</div>
                            <div className="text-[12px] text-zinc-500">{p.subtitle}</div>
                            <div className="mt-1 font-medium text-zinc-800">{p.accountValue}</div>
                            {p.secondaryValue && (
                              <div className="text-[11.5px] text-zinc-500">CCI: {p.secondaryValue}</div>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-3">
                    <div>
                      <span className="block text-zinc-400">Préstamo activo</span>
                      <span className="num font-semibold text-zinc-900">{activeLoan.code}</span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Saldo pendiente</span>
                      <span className="num font-semibold text-zinc-900">
                        {money(activeLoan.renewal.remainingBalance)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Ya pagado</span>
                      <span className="num font-medium text-zinc-900">
                        {money(activeLoan.renewal.totalPaid)}
                      </span>
                    </div>
                  </div>

                  <ClientYapePlinPay
                    loanId={activeLoan.id}
                    loanCode={activeLoan.code}
                    remainingBalance={activeLoan.renewal.remainingBalance}
                    missingForExtension={activeLoan.renewal.missingForExtension}
                    clientPhone={data.phone}
                    companyName={data.paymentAccounts.companyName}
                    culqiMode={data.culqiMode ?? "sandbox"}
                    yapeQrUrl={data.yapeQrUrl}
                    plinQrUrl={data.plinQrUrl}
                    platforms={data.paymentPlatforms}
                    selectedPlatform={voucherPlatform}
                    onSelectPlatform={(id) => handlePlatformChange(id, false)}
                    voucherAmount={voucherAmount}
                    setVoucherAmount={setVoucherAmount}
                    voucherBank={voucherBank}
                    setVoucherBank={setVoucherBank}
                    voucherRef={voucherRef}
                    setVoucherRef={setVoucherRef}
                    voucherFile={voucherFile}
                    setVoucherFile={setVoucherFile}
                    submittingManual={submittingPay}
                    onSubmitManual={submitClientPayment}
                    onInstantSuccess={() => router.refresh()}
                  />
                </div>
              )}
            </Card>

            {data.loans.some((l) => l.payments.length > 0) && (
              <Card padded={false}>
                <div className="p-5 pb-2">
                  <CardHeader
                    title="Pagos reportados"
                    description="Estado de tus comprobantes enviados y abonos verificados"
                  />
                </div>
                <Table>
                  <THead>
                    <Th>Préstamo</Th>
                    <Th>Fecha</Th>
                    <Th>Plataforma</Th>
                    <Th>Operación</Th>
                    <Th className="text-right">Monto</Th>
                    <Th>Estado</Th>
                  </THead>
                  <TBody>
                    {data.loans.flatMap((l) =>
                      l.payments.map((p) => {
                        const st = PAYMENT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as Tone };
                        return (
                          <Tr key={p.id}>
                            <Td className="num font-medium text-zinc-900">{l.code}</Td>
                            <Td className="text-zinc-600">{date(p.paidAt)}</Td>
                            <Td className="text-zinc-700">{PAYMENT_METHODS[p.method] ?? p.method}</Td>
                            <Td className="num text-zinc-500">{p.reference || "—"}</Td>
                            <Td className="num text-right font-medium text-zinc-900">{money(p.amount)}</Td>
                            <Td>
                              <Badge tone={st.tone} dot>
                                {st.label}
                              </Badge>
                            </Td>
                          </Tr>
                        );
                      }),
                    )}
                  </TBody>
                </Table>
              </Card>
            )}
          </div>
        )}

        {tab === "extender" && (
          <Card>
            <CardHeader
              title="Extensión de préstamo bajo las mismas condiciones"
              description="Extiende el plazo de tu préstamo manteniendo exactamente el mismo capital, tasa, modalidad y cuotas, previo pago de los intereses y costos generados."
            />
            {!activeLoan ? (
              <div className="rounded-xl bg-zinc-50 p-4 text-[13.5px] text-zinc-600">
                {pendingLoan
                  ? pendingLoan.renewalNumber > 0
                    ? `Tu extensión/renovación (${pendingLoan.code}) fue registrada y su comprobante está en verificación por nuestro equipo.`
                    : `Tu préstamo ${pendingLoan.code} está en revisión. Cuando esté vigente podrás solicitar una extensión desde aquí.`
                  : "Necesitas un préstamo vigente para solicitar una extensión bajo las mismas condiciones."}
              </div>
            ) : (
              <ClientExtendPanel
                loanId={activeLoan.id}
                loanCode={activeLoan.code}
                principal={activeLoan.principal}
                totalCharges={activeLoan.renewal.totalCharges}
                missingForExtension={activeLoan.renewal.missingForExtension}
                clientPhone={data.phone}
                companyName={data.paymentAccounts.companyName}
                culqiMode={data.culqiMode ?? "sandbox"}
                yapeQrUrl={data.yapeQrUrl}
                plinQrUrl={data.plinQrUrl}
                platforms={data.paymentPlatforms}
                onExtended={(waUrl) => {
                  if (waUrl) setRecentWhatsappConfirmUrl(waUrl);
                  setTab("prestamo");
                  router.refresh();
                }}
              />
            )}
          </Card>
        )}

        {tab === "datos" && (
          <div className="space-y-5">
            <PasskeyManager />
            <Card>
              <CardHeader
                title="Actualizar información"
                description="Completa tu domicilio, datos laborales y cuenta para agilizar tus solicitudes o renovaciones."
              />
              <form onSubmit={saveProfile} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombres y apellidos">
                    <Input value={`${data.firstName} ${data.lastName}`} disabled />
                  </Field>
                  <Field label="DNI">
                    <Input value={data.dni} disabled />
                  </Field>
                  <Field label="Celular">
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
                  </Field>
                  <Field label="Correo electrónico">
                    <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </Field>
                </div>

                <div>
                  <h4 className="mb-3 text-[13.5px] font-medium text-zinc-900">Domicilio</h4>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Dirección de domicilio">
                      <Input
                        placeholder="Av. / Jr. / Calle, número, referencia"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                      />
                    </Field>
                    <Field label="Distrito / Ciudad">
                      <Input
                        placeholder="Ej. Miraflores, Lima"
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                      />
                    </Field>
                  </div>
                </div>

                <div>
                  <h4 className="mb-3 text-[13.5px] font-medium text-zinc-900">Datos laborales o negocio</h4>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Situación laboral">
                      <Select value={employment} onChange={(e) => setEmployment(e.target.value)}>
                        {Object.entries(EMPLOYMENT).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Ingreso mensual aproximado (S/)">
                      <Input
                        type="number"
                        min={1}
                        value={monthlyIncome}
                        onChange={(e) => setMonthlyIncome(e.target.value)}
                      />
                    </Field>
                    <Field label="Empresa o nombre del negocio">
                      <Input
                        placeholder="Ej. Bodega San Martín / Empresa SAC"
                        value={workplace}
                        onChange={(e) => setWorkplace(e.target.value)}
                      />
                    </Field>
                    <Field label="Teléfono laboral / referencia">
                      <Input
                        placeholder="Ej. 01 445 8899 o 987654321"
                        value={workPhone}
                        onChange={(e) => setWorkPhone(e.target.value)}
                      />
                    </Field>
                    <Field label="Dirección laboral o del negocio" className="sm:col-span-2">
                      <Input
                        placeholder="Dirección donde laboras o funciona tu negocio"
                        value={workAddress}
                        onChange={(e) => setWorkAddress(e.target.value)}
                      />
                    </Field>
                  </div>
                </div>

                <div>
                  <h4 className="mb-3 text-[13.5px] font-medium text-zinc-900">Cuenta de desembolso</h4>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Banco o billetera de desembolso">
                      <Select value={disbursementBank} onChange={(e) => setDisbursementBank(e.target.value)}>
                        {DISBURSEMENT_BANKS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Cuenta bancaria / CCI / Celular">
                      <Input
                        placeholder="Ej. 191-12345678-0-12 o 987654321"
                        value={disbursementAccount}
                        onChange={(e) => setDisbursementAccount(e.target.value)}
                      />
                    </Field>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" loading={savingProfile}>
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                    Guardar cambios
                  </Button>
                </div>
              </form>
            </Card>

            <Card>
              <CardHeader
                title="Documentos de sustento"
                description="Adjunta tu recibo de servicios (luz/agua), boletas de pago o documentos de tu negocio (JPG, PNG, WEBP o PDF)."
              />
              <form onSubmit={uploadSupportingDoc} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tipo de documento">
                    <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                      <option value="recibo_servicio">Recibo de servicios (luz, agua, etc.)</option>
                      <option value="boleta_pago">Boleta de pago / recibo por honorarios</option>
                      <option value="doc_negocio">Documento de negocio (RUC, licencia, etc.)</option>
                      <option value="otro">Otro documento de sustento</option>
                    </Select>
                  </Field>
                  <Field label="Archivo (máx. 6 MB)">
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      required
                      onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                      className="block w-full rounded-lg bg-zinc-50 px-3 py-2 text-[13px] text-zinc-700 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-3 file:py-1 file:text-[12.5px] file:font-medium file:text-white"
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" loading={uploadingDoc}>
                    <FileText className="h-4 w-4" strokeWidth={1.75} />
                    Subir documento
                  </Button>
                </div>
              </form>

              {data.documents.length > 0 && (
                <div className="mt-5 space-y-2">
                  <h4 className="text-[13px] font-medium text-zinc-700">Documentos cargados</h4>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {data.documents.map((doc) => {
                      const labels: Record<string, string> = {
                        dni_anverso: "DNI anverso",
                        dni_reverso: "DNI reverso",
                        selfie: "Selfie",
                        contrato: "Contrato",
                        documents: "Documento",
                        recibo_servicio: "Recibo de servicios",
                        boleta_pago: "Boleta de pago",
                        doc_negocio: "Documento de negocio",
                        negocio_fachada: "Foto fachada del negocio",
                        negocio_tienda: "Foto tienda / interior",
                        negocio_solicitante: "Foto solicitante en negocio",
                        voucher: "Voucher de pago",
                        otro: "Otro sustento",
                      };
                      return (
                        <a
                          key={doc.id}
                          href={`/api/files/${doc.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between rounded-xl bg-zinc-50 px-3.5 py-2.5 text-[13px] transition-colors hover:bg-zinc-100"
                        >
                          <div>
                            <div className="font-medium text-zinc-900">
                              {labels[doc.type] ?? doc.type}
                            </div>
                            <div className="text-[11.5px] text-zinc-500">
                              {date(doc.createdAt)} · {(doc.size / 1024).toFixed(0)} KB · Ver archivo
                            </div>
                          </div>
                          <Badge tone="success">Cargado</Badge>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "historial" && (
          <Card padded={false}>
            {data.loans.length === 0 ? (
              <EmptyState title="Aún no tienes préstamos emitidos" description="Cuando se apruebe y desembolse tu solicitud aparecerá aquí." />
            ) : (
              <Table>
                <THead>
                  <Th>Código</Th>
                  <Th>Fecha</Th>
                  <Th>Capital</Th>
                  <Th>Modalidad</Th>
                  <Th>Total</Th>
                  <Th>Estado</Th>
                </THead>
                <TBody>
                  {data.loans.map((l) => {
                    const st = LOAN_STATUS[l.status] ?? { label: l.status, tone: "neutral" as Tone };
                    return (
                      <Tr key={l.id}>
                        <Td className="num font-medium">{l.code}</Td>
                        <Td className="text-zinc-500">{date(l.startDate)}</Td>
                        <Td className="num">{money(l.principal)}</Td>
                        <Td className="text-zinc-600">{FREQUENCIES[l.frequency]?.label ?? l.frequency}</Td>
                        <Td className="num">{money(l.totalAmount)}</Td>
                        <Td>
                          <Badge tone={st.tone} dot>
                            {st.label}
                          </Badge>
                        </Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </Card>
        )}
      </main>

      <Modal
        open={loanModal}
        onClose={() => setLoanModal(false)}
        title={activeLoan ? `Renovar préstamo ${activeLoan.code}` : "Solicitar préstamo"}
        description={
          activeLoan
            ? "Confirma tu abono (si aplica) y elige las condiciones del nuevo préstamo."
            : "Elige el monto y la modalidad. No necesitas volver a registrarte."
        }
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLoanModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="client-loan-form" loading={submittingLoan}>
              {activeLoan ? "Confirmar renovación" : "Enviar solicitud"}
            </Button>
          </>
        }
      >
        <form id="client-loan-form" onSubmit={submitLoanOrRenewal} className="space-y-5">
          {activeLoan && activeLoan.renewal.missingForRenewal > 0 && (
            <div className="space-y-3 rounded-xl bg-amber-50 p-4">
              <p className="text-[13px] font-medium text-amber-900">
                Abono requerido para renovar: {money(activeLoan.renewal.missingForRenewal)} (intereses + gastos + IGV + 10 % capital)
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Monto abonado (S/)">
                  <Input
                    type="number"
                    step="0.01"
                    min={activeLoan.renewal.missingForRenewal}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Medio de pago">
                  <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="N.º de operación">
                  <Input
                    placeholder="Ej. 482910"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    required
                  />
                </Field>
              </div>
            </div>
          )}

          <div className="space-y-4 rounded-xl bg-zinc-50 p-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] text-zinc-600">Plazo de pago (máx. 30 días)</span>
                <span className="text-[11.5px] text-zinc-400">Cuotas mensuales: Próximamente</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "unico_semanal", label: "7 días" },
                  { id: "unico_quincenal", label: "15 días" },
                  { id: "unico_mensual", label: "30 días" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setReqFreq(m.id);
                      setReqInstallments(1);
                    }}
                    className={`rounded-lg px-2.5 py-2 text-[12.5px] transition-colors ${
                      reqFreq === m.id ? "bg-white font-medium text-zinc-900" : "text-zinc-600 hover:bg-white/60"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label className="text-[13px] text-zinc-600">
                  Monto (tu tope actual: {money(data.maxEligibleAmount)})
                </label>
                <div className="text-right">
                  <span className="num text-[18px] font-semibold text-zinc-900">{money(reqAmount)}</span>
                  <span className="ml-1.5 rounded bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-700">
                    {percent(tieredMonthlyRate(reqAmount), 1)}/mes
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={data.limits.minAmount}
                max={data.maxEligibleAmount}
                step={50}
                value={Math.max(data.limits.minAmount, Math.min(data.maxEligibleAmount, reqAmount))}
                onChange={(e) => setReqAmount(Number(e.target.value))}
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-zinc-200 accent-accent-600"
              />
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                {CLIENT_AMOUNT_TIERS.map((t) => {
                  const unlocked = data.maxEligibleAmount >= t.maxAmount;
                  return (
                    <div
                      key={t.level}
                      className={`rounded-lg px-2 py-1 ${unlocked ? "bg-emerald-50 text-emerald-800" : "bg-white text-zinc-400"}`}
                    >
                      <div>{t.level === 1 ? "1er préstamo" : t.level === 2 ? "2do" : t.level === 3 ? "3er" : "4to+ puntual"}</div>
                      <div className="num font-semibold">Hasta S/ {t.maxAmount}</div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11.5px] text-zinc-500">
                Los clientes puntuales acceden hasta S/ 1,000, con posibilidad de ampliar previa coordinación con su asesor.
              </p>
            </div>

            <div className="rounded-lg bg-white px-4 py-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">
                  {isSinglePayment(reqFreq) ? "Total al vencimiento" : "Cuota estimada"}
                </span>
                <span className="num font-semibold text-accent-600">{money(sim.payment)}</span>
              </div>
              <div className="mt-1 flex justify-between text-[12px] text-zinc-400">
                <span>
                  Interés {money(sim.interest)} · Gastos adm. {money(sim.adminFee)} · IGV {money(sim.igv)}
                </span>
                <span className="num font-medium text-zinc-700">Total {money(sim.total)}</span>
              </div>
            </div>
          </div>

          {!data.isClient && (
            <Field label="Propósito">
              <Select value={reqPurpose} onChange={(e) => setReqPurpose(e.target.value)}>
                {Object.entries(PURPOSES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </form>
      </Modal>

      {/* Modal pago multiplataforma */}
      <Modal
        open={payModal}
        onClose={() => setPayModal(false)}
        title="Pagar cuota o préstamo"
        description={
          activeLoan
            ? `Préstamo ${activeLoan.code} · Saldo pendiente ${money(activeLoan.renewal.remainingBalance)}`
            : ""
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="client-pay-form" loading={submittingPay}>
              Enviar comprobante
            </Button>
          </>
        }
      >
        <form id="client-pay-form" onSubmit={submitClientPayment} className="space-y-4">
          {(() => {
            const nextInst = activeLoan?.schedule.find((s) => s.status !== "pagada");
            if (!nextInst) return null;
            const lateDays = daysBetween(startOfDay(new Date(nextInst.dueDate)), startOfDay(new Date()));
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-[12.5px]">
                <div>
                  <span className="text-zinc-500">Cuota #{nextInst.number} · Fecha de vencimiento:</span>{" "}
                  <strong className="text-zinc-900">{date(nextInst.dueDate)}</strong>
                </div>
                {lateDays > 0 ? (
                  <Badge tone="danger">{lateDays} día(s) de atraso</Badge>
                ) : (
                  <Badge tone="success">Al día</Badge>
                )}
              </div>
            );
          })()}
          <div>
            <span className="mb-2 block text-[13px] font-medium text-zinc-700">
              Elige la plataforma de pago
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {data.paymentPlatforms
                .filter((p) => p.enabled)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePlatformChange(p.id, false)}
                    className={`rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                      voucherPlatform === p.id
                        ? "bg-accent-600 text-white"
                        : "bg-zinc-100 text-zinc-700 hover:bg-accent-50 hover:text-accent-700"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
            </div>
          </div>

          {(() => {
            const activePlatform = data.paymentPlatforms.find((p) => p.id === voucherPlatform);
            if (!activePlatform) return null;
            return (
              <div className="rounded-xl bg-zinc-50 p-3.5 text-[13px] text-zinc-600">
                <p>
                  <strong className="text-zinc-900">{activePlatform.accountLabel}:</strong>{" "}
                  {activePlatform.accountValue}
                </p>
                {activePlatform.secondaryValue && (
                  <p className="mt-0.5">
                    <strong className="text-zinc-900">CCI interbancario:</strong>{" "}
                    {activePlatform.secondaryValue}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Monto abonado (S/)">
              <Input
                type="number"
                step="0.01"
                min={1}
                required
                value={voucherAmount}
                onChange={(e) => setVoucherAmount(e.target.value)}
              />
            </Field>
            <Field label="Banco / Billetera origen">
              <Input
                required
                value={voucherBank}
                onChange={(e) => setVoucherBank(e.target.value)}
                placeholder="Yape, Plin, BCP, Ligo..."
              />
            </Field>
            <Field label="N° operación / CIP">
              <Input
                required
                value={voucherRef}
                onChange={(e) => setVoucherRef(e.target.value)}
                placeholder="Ej. 00482910"
              />
            </Field>
          </div>

          <Field label="Captura o foto del comprobante">
            <input
              type="file"
              accept="image/*"
              required
              onChange={(e) => setVoucherFile(e.target.files?.[0] ?? null)}
              className="block w-full rounded-lg bg-zinc-50 px-3 py-2 text-[13px] text-zinc-700 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-3 file:py-1 file:text-[12.5px] file:font-medium file:text-white"
            />
          </Field>
        </form>
      </Modal>

      {/* Modal extensión bajo mismas condiciones */}
      <Modal
        open={extendModal}
        onClose={() => setExtendModal(false)}
        title="Extender préstamo bajo mismas condiciones"
        description={
          activeLoan
            ? `Préstamo ${activeLoan.code} · Capital ${money(activeLoan.principal)} · ${FREQUENCIES[activeLoan.frequency]?.label ?? activeLoan.frequency}`
            : ""
        }
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExtendModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="client-extend-form" loading={submittingExtend}>
              Confirmar extensión
            </Button>
          </>
        }
      >
        <form id="client-extend-form" onSubmit={submitExtension} className="space-y-4">
          {activeLoan && (
            <>
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-4">
                <div>
                  <span className="block text-zinc-400">Capital</span>
                  <span className="num font-medium text-zinc-900">{money(activeLoan.principal)}</span>
                </div>
                <div>
                  <span className="block text-zinc-400">Cuotas</span>
                  <span className="num font-medium text-zinc-900">{activeLoan.installments}</span>
                </div>
                <div>
                  <span className="block text-zinc-400">Tasa mensual</span>
                  <span className="num font-medium text-zinc-900">{percent(activeLoan.monthlyRate)}</span>
                </div>
                <div>
                  <span className="block text-zinc-400">A pagar para extender</span>
                  <span className="num font-semibold text-zinc-900">
                    {money(activeLoan.renewal.missingForExtension)}
                  </span>
                </div>
              </div>

              {activeLoan.renewal.missingForExtension > 0.01 ? (
                <div className="space-y-3 rounded-xl bg-amber-50/70 p-4">
                  <p className="text-[13px] font-medium text-zinc-800">
                    Para extender tu préstamo debes cancelar los costos e intereses pendientes (
                    {money(activeLoan.renewal.missingForExtension)}).
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Plataforma de pago">
                      <Select
                        value={extPlatform}
                        onChange={(e) => handlePlatformChange(e.target.value, true)}
                      >
                        {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Código de operación / CIP">
                      <Input
                        required
                        value={extRef}
                        onChange={(e) => setExtRef(e.target.value)}
                        placeholder="Ej. 00482910"
                      />
                    </Field>
                  </div>
                  <Field label="Voucher de pago (opcional, recomendado)">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setExtVoucher(e.target.files?.[0] ?? null)}
                      className="block w-full rounded-lg bg-white px-3 py-2 text-[13px] text-zinc-700 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-3 file:py-1 file:text-[12.5px] file:font-medium file:text-white"
                    />
                  </Field>
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-50 p-4 text-[13px] text-emerald-800">
                  Ya cubriste los costos e intereses de este préstamo. Puedes extenderlo de inmediato bajo las mismas condiciones.
                </div>
              )}
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
