"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  Loader2,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import { DISBURSEMENT_BANKS, EMPLOYMENT, FREQUENCIES, PURPOSES } from "@/lib/constants";
import { CLIENT_AMOUNT_TIERS, isSinglePayment, LENDING_DEFAULTS, RATE_TIERS, simulate, tieredMonthlyRate, type CommercialLimits } from "@/lib/loan";
import { money, percent, phone as formatPhone } from "@/lib/format";
import { ageFrom, isValidDni, normalizePhone } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge, Progress } from "@/components/ui/primitives";
import { PortalHeader } from "./portal-chrome";
import { CameraCapture } from "./camera-capture";
import { OtpStep } from "./otp-step";
import { TermsStep } from "./terms-step";
import {
  compareOcrWithDeclared,
  extractDniOcrData,
  type OcrExtractedData,
} from "./image-utils";

const STORAGE_KEY = "fintech_solicitar_v1";
const TOTAL_STEPS = 7;
const STEP_LABELS = [
  "Préstamo",
  "Datos",
  "Celular",
  "DNI",
  "Selfie",
  "Términos",
  "Confirmar",
];

type WizardState = {
  step: number;
  amount: number;
  installments: number;
  frequency: string;
  purpose: string;
  firstName: string;
  lastName: string;
  dni: string;
  birthDate: string;
  email: string;
  address: string;
  addressReference: string;
  district: string;
  employment: string;
  monthlyIncome: string;
  workplace: string;
  workAddress: string;
  workPhone: string;
  referenceName: string;
  referenceRelation: string;
  referencePhone: string;
  disbursementBank: string;
  disbursementAccount: string;
  phone: string;
  verifiedPhone: string;
  verificationToken: string;
  termsAccepted: boolean;
  dataPrivacyAccepted: boolean;
  whatsappAccepted: boolean;
  marketingAccepted: boolean;
  utmSource: string;
  utmCampaign: string;
};

type SolicitarWizardProps = {
  initialAmount?: number;
  initialInstallments?: number;
  initialFrequency?: string;
  limits?: CommercialLimits;
  utmSource?: string;
  utmCampaign?: string;
};

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

export function SolicitarWizard({
  initialAmount,
  initialInstallments,
  initialFrequency,
  limits = {
    minAmount: LENDING_DEFAULTS.minAmount,
    maxAmount: LENDING_DEFAULTS.maxAmount,
    minInstallments: LENDING_DEFAULTS.minInstallments,
    maxInstallments: LENDING_DEFAULTS.maxInstallments,
    monthlyRate: LENDING_DEFAULTS.monthlyRate,
    adminFee: LENDING_DEFAULTS.adminFee,
    igvRate: LENDING_DEFAULTS.igvRate,
  },
  utmSource = "",
  utmCampaign = "",
}: SolicitarWizardProps) {
  const [hydrated, setHydrated] = useState(false);

  const validInitialFreq =
    initialFrequency && initialFrequency in FREQUENCIES && isSinglePayment(initialFrequency)
      ? initialFrequency
      : "unico_mensual";
  const newClientMax = Math.min(limits.maxAmount, LENDING_DEFAULTS.newClientMaxAmount);

  const [state, setState] = useState<WizardState>(() => ({
    step: 1,
    amount: initialAmount
      ? clamp(initialAmount, limits.minAmount, newClientMax)
      : clamp(300, limits.minAmount, newClientMax),
    installments: 1,
    frequency: validInitialFreq,
    purpose: "negocio",
    firstName: "",
    lastName: "",
    dni: "",
    birthDate: "",
    email: "",
    address: "",
    addressReference: "",
    district: "",
    employment: "dependiente",
    monthlyIncome: "",
    workplace: "",
    workAddress: "",
    workPhone: "",
    referenceName: "",
    referenceRelation: "Familiar",
    referencePhone: "",
    disbursementBank: "BCP",
    disbursementAccount: "",
    phone: "",
    verifiedPhone: "",
    verificationToken: "",
    termsAccepted: false,
    dataPrivacyAccepted: false,
    whatsappAccepted: false,
    marketingAccepted: false,
    utmSource,
    utmCampaign,
  }));

  // Archivos en memoria (no se serializan en sessionStorage)
  const [dniFrontFile, setDniFrontFile] = useState<File | null>(null);
  const [dniFrontPreview, setDniFrontPreview] = useState<string | null>(null);
  const [dniBackFile, setDniBackFile] = useState<File | null>(null);
  const [dniBackPreview, setDniBackPreview] = useState<string | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [businessFacadeFile, setBusinessFacadeFile] = useState<File | null>(null);
  const [businessFacadePreview, setBusinessFacadePreview] = useState<string | null>(null);
  const [businessInteriorFile, setBusinessInteriorFile] = useState<File | null>(null);
  const [businessInteriorPreview, setBusinessInteriorPreview] = useState<string | null>(null);
  const [businessApplicantFile, setBusinessApplicantFile] = useState<File | null>(null);
  const [businessApplicantPreview, setBusinessApplicantPreview] = useState<string | null>(null);

  const [selfieChecking, setSelfieChecking] = useState(false);
  const [selfieCheck, setSelfieCheck] = useState<{
    passed: boolean;
    message: string;
  } | null>(null);

  // Estado OCR del anverso
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrText, setOcrText] = useState("");
  const [ocrData, setOcrData] = useState<OcrExtractedData | null>(null);
  const [ocrMatch, setOcrMatch] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  const [stepError, setStepError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dniCheck, setDniCheck] = useState<{
    dni: string;
    registered: boolean;
    hasPassword: boolean;
    hasPasskey: boolean;
    firstName: string | null;
  } | null>(null);
  const [checkingDni, setCheckingDni] = useState(false);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [whatsappConfirmUrl, setWhatsappConfirmUrl] = useState<string | null>(null);

  // Restaurar de sessionStorage al montar
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<WizardState>;
        setState((prev) => ({
          ...prev,
          ...saved,
          // Si viene monto/cuotas explícitos en URL, priorizarlos
          amount: initialAmount
            ? clamp(initialAmount, limits.minAmount, newClientMax)
            : clamp(saved.amount ?? prev.amount, limits.minAmount, newClientMax),
          installments: 1,
          frequency: initialFrequency && initialFrequency in FREQUENCIES && isSinglePayment(initialFrequency)
            ? initialFrequency
            : (saved.frequency && saved.frequency in FREQUENCIES && isSinglePayment(saved.frequency) ? saved.frequency : prev.frequency),
          utmSource: utmSource || saved.utmSource || "",
          utmCampaign: utmCampaign || saved.utmCampaign || "",
        }));
      }
    } catch {
      // Ignorar errores de storage
    } finally {
      setHydrated(true);
    }
  }, [initialAmount, initialInstallments, initialFrequency, utmSource, utmCampaign]);

  // Guardar en sessionStorage cuando cambia
  useEffect(() => {
    if (!hydrated || submittedCode) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignorar si storage está lleno
    }
  }, [state, hydrated, submittedCode]);

  // Liberar ObjectURLs al desmontar
  useEffect(() => {
    return () => {
      if (dniFrontPreview) URL.revokeObjectURL(dniFrontPreview);
      if (dniBackPreview) URL.revokeObjectURL(dniBackPreview);
      if (selfiePreview) URL.revokeObjectURL(selfiePreview);
    };
  }, [dniFrontPreview, dniBackPreview, selfiePreview]);

  const update = (patch: Partial<WizardState>) => {
    setStepError(null);
    setState((prev) => ({ ...prev, ...patch }));
  };

  // Re-evaluar coincidencia OCR si el usuario corrigió sus datos personales
  useEffect(() => {
    if (!ocrText || !ocrData) return;
    const match = compareOcrWithDeclared(ocrText, ocrData, {
      dni: state.dni,
      firstName: state.firstName,
      lastName: state.lastName,
      birthDate: state.birthDate,
    });
    setOcrMatch(match);
  }, [ocrText, ocrData, state.dni, state.firstName, state.lastName, state.birthDate]);

  const runDniOcr = async (file: File) => {
    setOcrRunning(true);
    setOcrProgress(0);
    setOcrText("");
    setOcrData(null);
    setOcrMatch(null);

    let worker: Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>> | null = null;
    try {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("spa", undefined, {
        logger: (m) => {
          if (m.status === "recognizing text" && typeof m.progress === "number") {
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });
      const {
        data: { text },
      } = await worker.recognize(file);
      const extracted = extractDniOcrData(text);
      const match = compareOcrWithDeclared(text, extracted, {
        dni: state.dni,
        firstName: state.firstName,
        lastName: state.lastName,
        birthDate: state.birthDate,
      });
      setOcrText(text);
      setOcrData(extracted);
      setOcrMatch(match);
    } catch {
      // Si el OCR falla, no bloquear: continuar sin datos OCR
      setOcrMatch(null);
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch {
          // Ignorar
        }
      }
      setOcrRunning(false);
    }
  };

  const handleDniFrontCapture = (file: File, previewUrl: string) => {
    if (dniFrontPreview) URL.revokeObjectURL(dniFrontPreview);
    setDniFrontFile(file);
    setDniFrontPreview(previewUrl);
    setStepError(null);
    void runDniOcr(file);
  };

  const handleDniBackCapture = (file: File, previewUrl: string) => {
    if (dniBackPreview) URL.revokeObjectURL(dniBackPreview);
    setDniBackFile(file);
    setDniBackPreview(previewUrl);
    setStepError(null);
  };

  const handleSelfieCapture = (file: File, previewUrl: string) => {
    if (selfiePreview) URL.revokeObjectURL(selfiePreview);
    setSelfieFile(file);
    setSelfiePreview(previewUrl);
    setSelfieCheck(null);
    setStepError(null);
    void (async () => {
      setSelfieChecking(true);
      try {
        const fd = new FormData();
        fd.set("selfie", file);
        const res = await fetch("/api/public/selfie-check", { method: "POST", body: fd });
        if (res.ok) {
          const json = (await res.json()) as { passed: boolean; message: string };
          setSelfieCheck({ passed: json.passed, message: json.message });
        }
      } catch {
        // Ignorar si falla red
      } finally {
        setSelfieChecking(false);
      }
    })();
  };

  // Verificar automáticamente si el DNI ya está registrado para evitar pedir documentos otra vez
  useEffect(() => {
    const clean = state.dni.replace(/\D/g, "");
    if (clean.length !== 8) {
      setDniCheck(null);
      setAlreadyRegistered(false);
      return;
    }
    let cancelled = false;
    setCheckingDni(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/public/check-dni?dni=${encodeURIComponent(clean)}`);
        if (!res.ok) return;
        const json = (await res.json()) as {
          registered?: boolean;
          hasPassword?: boolean;
          hasPasskey?: boolean;
          firstName?: string | null;
        };
        if (!cancelled) {
          const isReg = Boolean(json.registered);
          setDniCheck({
            dni: clean,
            registered: isReg,
            hasPassword: Boolean(json.hasPassword),
            hasPasskey: Boolean(json.hasPasskey),
            firstName: json.firstName ?? null,
          });
          setAlreadyRegistered(isReg);
        }
      } catch {
        // silencioso
      } finally {
        if (!cancelled) setCheckingDni(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [state.dni]);

  const returningLoginHref = (() => {
    const qs = new URLSearchParams({
      solicitar: "1",
      monto: String(state.amount),
      plazo: state.frequency,
    });
    if (state.dni.length === 8) qs.set("dni", state.dni);
    return `/cuenta/login?${qs.toString()}`;
  })();

  const validateAndNext = () => {
    setStepError(null);

    if (state.step === 1) {
      if (!state.purpose || !(state.purpose in PURPOSES)) {
        setStepError("Selecciona el propósito de tu préstamo.");
        return;
      }
    }

    if (state.step === 2) {
      if (state.firstName.trim().length < 2) {
        setStepError("Ingresa tus nombres.");
        return;
      }
      if (state.lastName.trim().length < 2) {
        setStepError("Ingresa tus apellidos.");
        return;
      }
      if (!isValidDni(state.dni.trim())) {
        setStepError("El DNI debe tener exactamente 8 dígitos.");
        return;
      }
      if (dniCheck?.registered && dniCheck.dni === state.dni.trim()) {
        setAlreadyRegistered(true);
        setStepError(
          "Ya estás registrado(a) en Fintech. No necesitas volver a subir tus documentos ni DNI; ingresa con tu contraseña o huella digital.",
        );
        return;
      }
      if (!state.birthDate) {
        setStepError("Ingresa tu fecha de nacimiento.");
        return;
      }
      const birth = new Date(state.birthDate);
      if (Number.isNaN(birth.getTime()) || ageFrom(birth) < 18) {
        setStepError("Debes ser mayor de 18 años para solicitar un préstamo.");
        return;
      }
      if (!state.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email.trim())) {
        setStepError("Ingresa un correo electrónico válido para confirmar tu registro.");
        return;
      }
      const inc = Number(state.monthlyIncome);
      if (!inc || inc <= 0) {
        setStepError("Ingresa tu ingreso mensual aproximado.");
        return;
      }
      if (password.length < 6) {
        setStepError("Crea una contraseña de al menos 6 caracteres para acceder a tu cuenta.");
        return;
      }
      if (password !== confirmPassword) {
        setStepError("Las contraseñas no coinciden.");
        return;
      }
    }

    if (state.step === 3) {
      const norm = normalizePhone(state.phone);
      if (!norm || !state.verificationToken || state.verifiedPhone !== norm) {
        setStepError("Verifica tu número de celular con el código de 6 dígitos para continuar.");
        return;
      }
    }

    if (state.step === 4) {
      if (!dniFrontFile || !dniBackFile) {
        setStepError("Adjunta las fotos de ambos lados de tu DNI (anverso y reverso).");
        return;
      }
    }

    if (state.step === 5) {
      if (!selfieFile) {
        setStepError("Toma o sube una selfie para validar tu identidad.");
        return;
      }
      if (selfieCheck && !selfieCheck.passed) {
        setStepError(selfieCheck.message || "Retírate gorra, lentes o mascarilla y vuelve a tomar tu selfie.");
        return;
      }
    }

    if (state.step === 6) {
      if (!state.termsAccepted || !state.dataPrivacyAccepted || !state.whatsappAccepted) {
        setStepError("Debes aceptar los términos, la política de privacidad y el canal por WhatsApp.");
        return;
      }
    }

    update({ step: Math.min(TOTAL_STEPS, state.step + 1) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBack = () => {
    setStepError(null);
    update({ step: Math.max(1, state.step - 1) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async () => {
    if (!dniFrontFile || !dniBackFile || !selfieFile) {
      setStepError("Faltan imágenes por adjuntar. Vuelve a los pasos anteriores.");
      return;
    }

    setSubmitting(true);
    setStepError(null);
    const waWin = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;

    try {
      const fd = new FormData();
      fd.set("amount", String(state.amount));
      fd.set("installments", String(isSinglePayment(state.frequency) ? 1 : state.installments));
      fd.set("frequency", state.frequency);
      fd.set("purpose", state.purpose);
      fd.set("firstName", state.firstName.trim());
      fd.set("lastName", state.lastName.trim());
      fd.set("dni", state.dni.trim());
      fd.set("birthDate", state.birthDate);
      if (state.email.trim()) fd.set("email", state.email.trim());
      if (state.address.trim()) fd.set("address", state.address.trim());
      if (state.addressReference.trim()) fd.set("addressReference", state.addressReference.trim());
      if (state.district.trim()) fd.set("district", state.district.trim());
      fd.set("employment", state.employment);
      fd.set("monthlyIncome", state.monthlyIncome);
      if (state.workplace.trim()) fd.set("workplace", state.workplace.trim());
      if (state.workAddress.trim()) fd.set("workAddress", state.workAddress.trim());
      if (state.workPhone.trim()) fd.set("workPhone", state.workPhone.trim());
      if (state.referenceName.trim()) fd.set("referenceName", state.referenceName.trim());
      if (state.referenceRelation.trim()) fd.set("referenceRelation", state.referenceRelation.trim());
      if (state.referencePhone.trim()) fd.set("referencePhone", state.referencePhone.trim());
      if (state.disbursementBank) fd.set("disbursementBank", state.disbursementBank);
      if (state.disbursementAccount.trim()) fd.set("disbursementAccount", state.disbursementAccount.trim());
      fd.set("phone", state.verifiedPhone || state.phone);
      fd.set("verificationToken", state.verificationToken);
      fd.set("termsAccepted", String(state.termsAccepted));
      fd.set("dataPrivacyAccepted", String(state.dataPrivacyAccepted));
      fd.set("whatsappAccepted", String(state.whatsappAccepted));
      fd.set("marketingAccepted", String(state.marketingAccepted));
      if (state.utmSource) fd.set("utmSource", state.utmSource);
      if (state.utmCampaign) fd.set("utmCampaign", state.utmCampaign);
      if (ocrText) fd.set("ocrText", ocrText);
      if (ocrData) fd.set("ocrData", JSON.stringify(ocrData));
      if (ocrMatch !== null) fd.set("ocrMatch", String(ocrMatch));
      if (password) fd.set("password", password);

      fd.set("dniFront", dniFrontFile);
      fd.set("dniBack", dniBackFile);
      fd.set("selfie", selfieFile);
      if (businessFacadeFile) fd.set("businessFacade", businessFacadeFile);
      if (businessInteriorFile) fd.set("businessInterior", businessInteriorFile);
      if (businessApplicantFile) fd.set("businessApplicant", businessApplicantFile);

      const res = await fetch("/api/public/leads", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { code?: string; error?: string; whatsappConfirmUrl?: string | null };
      if (!res.ok || !json.code) {
        waWin?.close();
        if (res.status === 409) setAlreadyRegistered(true);
        setStepError(json.error ?? "No se pudo enviar tu solicitud. Inténtalo de nuevo.");
        return;
      }

      sessionStorage.removeItem(STORAGE_KEY);
      setWhatsappConfirmUrl(json.whatsappConfirmUrl ?? null);
      setSubmittedCode(json.code);

      if (json.whatsappConfirmUrl) {
        if (waWin && !waWin.closed) {
          waWin.location.href = json.whatsappConfirmUrl;
        } else {
          window.open(json.whatsappConfirmUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        waWin?.close();
      }
    } catch {
      waWin?.close();
      setStepError("Error de red al enviar tu solicitud. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setSubmitting(false);
    }
  };

  const effInstallments = isSinglePayment(state.frequency)
    ? 1
    : clamp(state.installments, limits.minInstallments, limits.maxInstallments);
  const sim = simulate(state.amount, effInstallments, undefined, state.frequency, limits.adminFee, limits.igvRate);

  if (submittedCode) {
    return (
      <div className="min-h-screen bg-white text-zinc-900">
        <PortalHeader showLogin={false} />
        <main className="mx-auto max-w-md px-5 py-12 sm:py-16">
          <div className="rounded-xl bg-zinc-50 p-7 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <h1 className="mt-4 text-[22px] font-semibold tracking-tight text-zinc-900">
              ¡Solicitud recibida! Fintech está contigo
            </h1>
            <p className="mt-2 text-[14px] text-zinc-600">
              Tu código de seguimiento es{" "}
              <span className="num font-semibold text-zinc-900">{submittedCode}</span>.
            </p>
            <div className="mt-5 rounded-xl bg-white p-4 text-left text-[13.5px] text-zinc-600">
              <p className="font-medium text-zinc-900">¿Qué sigue ahora?</p>
              <ul className="mt-2 space-y-1.5">
                <li>1. <strong>Tu sesión ya quedó iniciada</strong> en este dispositivo: puedes entrar directo a <strong>Mi cuenta</strong> sin volver a iniciar sesión.</li>
                <li>2. Envía el mensaje prellenado en WhatsApp para abrir la conversación con tu asesor y acelerar tu evaluación.</li>
                <li>3. ¡Listo! Apenas se apruebe, tu dinero irá directo a tu cuenta bancaria.</li>
              </ul>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              {whatsappConfirmUrl && (
                <a
                  href={whatsappConfirmUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-[14px] font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" strokeWidth={2} />
                  Confirmar solicitud por WhatsApp
                </a>
              )}
              <Link
                href="/cuenta"
                className="bg-brand-gradient-pill inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-[14px] font-medium text-white transition-all hover:opacity-95"
              >
                Ir a Mi cuenta
              </Link>
              <Link
                href="/"
                className="inline-flex w-full items-center justify-center rounded-lg bg-zinc-100 px-4 py-2.5 text-[14px] font-medium text-zinc-700 transition-colors hover:bg-zinc-200/70"
              >
                Volver al inicio
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const progressPct = Math.round((state.step / TOTAL_STEPS) * 100);

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <PortalHeader showLogin={false} />

      <main className="mx-auto max-w-lg px-5 pb-16 pt-4">
        {/* Barra de progreso fina */}
        <div className="mb-8 space-y-2">
          <div className="flex items-center justify-between text-[12.5px] text-zinc-500">
            {state.step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-1 font-medium text-zinc-600 transition-colors hover:text-zinc-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                Atrás
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex items-center gap-1 font-medium text-zinc-600 transition-colors hover:text-zinc-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                Inicio
              </Link>
            )}
            <span className="num">
              Paso {state.step} de {TOTAL_STEPS}
            </span>
          </div>
          <Progress value={progressPct} />
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {STEP_LABELS.map((label, idx) => {
              const n = idx + 1;
              const current = state.step === n;
              const past = n < state.step;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={n > state.step}
                  onClick={() => past && update({ step: n })}
                  className={`rounded-md px-2 py-1 text-[11.5px] transition-colors ${
                    current
                      ? "bg-accent-600 font-medium text-white"
                      : past
                        ? "bg-accent-50 text-accent-700 hover:bg-accent-100/70"
                        : "text-zinc-400"
                  }`}
                >
                  {n}. {label}
                </button>
              );
            })}
          </div>
          {state.step >= 2 && state.step <= 6 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3.5 py-2 text-[12px] text-zinc-600">
              <span>
                Solicitud:{" "}
                <strong className="num text-zinc-900">{money(state.amount)}</strong> ·{" "}
                {isSinglePayment(state.frequency)
                  ? FREQUENCIES[state.frequency]?.label ?? "Un solo pago"
                  : `${effInstallments} cuotas (${FREQUENCIES[state.frequency]?.label.toLowerCase()})`}
              </span>
              <span className="num font-medium text-accent-700">
                {isSinglePayment(state.frequency) ? `Total ${money(sim.total)}` : `Cuota aprox. ${money(sim.payment)}`}
              </span>
            </div>
          )}
        </div>

        {/* Paso 1: Monto, cuotas y propósito */}
        {state.step === 1 && (
          <div className="animate-in space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-200/80 bg-accent-50/70 px-4 py-3 text-[12.5px]">
              <div className="text-zinc-700">
                <strong className="text-zinc-900">¿Ya eres cliente de Fintech?</strong>{" "}
                No vuelvas a subir tus documentos: entra con tu contraseña o huella digital.
              </div>
              <Link
                href={returningLoginHref}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-accent-700"
              >
                <Fingerprint className="h-3.5 w-3.5" strokeWidth={2} />
                Ingresar a Mi cuenta
              </Link>
            </div>
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                ¿Cuánto y para qué lo necesitas?
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                ¡Vamos paso a paso! Ajusta el monto y el plazo a tu comodidad.
              </p>
            </div>

            <div className="space-y-5 rounded-xl bg-zinc-50 p-5">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] text-zinc-600">Plazo de pago (máx. 30 días)</span>
                  <span className="text-[11.5px] text-zinc-400">Cuotas mensuales: Próximamente</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-zinc-200/60 p-1">
                  {[
                    { id: "unico_semanal", label: "7 días" },
                    { id: "unico_quincenal", label: "15 días" },
                    { id: "unico_mensual", label: "30 días" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        update({
                          frequency: f.id,
                          installments: 1,
                        })
                      }
                      className={`rounded-md px-2 py-2 text-[12.5px] transition-colors ${
                        state.frequency === f.id ? "bg-white font-medium text-zinc-900" : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-baseline justify-between">
                  <label htmlFor="wiz-amount" className="text-[13px] text-zinc-600">
                    Monto solicitado (cliente nuevo: hasta {money(newClientMax)})
                  </label>
                  <div className="text-right">
                    <span className="num text-[20px] font-semibold text-zinc-900">
                      {money(state.amount)}
                    </span>
                    <span className="ml-1.5 rounded bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-700">
                      {percent(tieredMonthlyRate(state.amount, state.frequency), 1)}
                    </span>
                  </div>
                </div>
                <input
                  id="wiz-amount"
                  type="range"
                  min={limits.minAmount}
                  max={newClientMax}
                  step={50}
                  value={clamp(state.amount, limits.minAmount, newClientMax)}
                  onChange={(e) => update({ amount: Number(e.target.value) })}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-zinc-200 accent-accent-600"
                />
                <div className="num mt-1 flex justify-between text-[11.5px] text-zinc-400">
                  <span>{money(limits.minAmount)}</span>
                  <span>{money(newClientMax)}</span>
                </div>
              </div>

              {/* Detalle de rangos progresivos y tasas escalonadas */}
              <div className="space-y-2 rounded-lg bg-white p-3.5 text-[12px] text-zinc-600">
                <p className="font-semibold text-zinc-900">Escala de montos y crecimiento por puntualidad</p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {CLIENT_AMOUNT_TIERS.map((t) => (
                    <div
                      key={t.level}
                      className={`rounded-lg px-2.5 py-1.5 ${t.level === 1 ? "bg-accent-50 text-accent-900" : "bg-zinc-50 text-zinc-700"}`}
                    >
                      <div className="text-[11px] opacity-80">{t.level === 1 ? "1er préstamo" : t.level === 2 ? "2do préstamo" : t.level === 3 ? "3er préstamo" : "4to+ puntual"}</div>
                      <div className="num font-semibold">Hasta S/ {t.maxAmount}</div>
                    </div>
                  ))}
                </div>
                <p className="text-[11.5px] text-zinc-500">
                  Los clientes que pagan puntual sus préstamos acceden hasta S/ 1,000, con posibilidad de ampliar previa coordinación con su asesor.
                </p>
                <div className="border-t border-zinc-100 pt-2 text-[11.5px] text-zinc-500">
                  <strong className="text-zinc-700">Tasas según monto y plazo (10 % – 20 %):</strong>{" "}
                  {RATE_TIERS.map((r) => `${r.label} (${Math.round(r.r7 * 100)}%–${Math.round(r.r30 * 100)}%)`).join(" · ")}
                </div>
              </div>

              <div className="space-y-2 rounded-lg bg-white px-4 py-3 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">
                    {isSinglePayment(state.frequency) ? "Total al vencimiento" : "Cuota estimada"}
                  </span>
                  <span className="num text-[15px] font-semibold text-accent-600">
                    {money(sim.payment)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[12px] text-zinc-400">
                  <span>
                    Interés {money(sim.interest)} · Gastos adm. {money(sim.adminFee)} · IGV {money(sim.igv)}
                  </span>
                  <span className="num font-medium text-zinc-700">Total {money(sim.total)}</span>
                </div>
              </div>
              <p className="text-[12px] text-zinc-400">
                {isSinglePayment(state.frequency)
                  ? `Un solo pago · Tasa ${percent(sim.monthlyRate, 0)}`
                  : state.frequency === "mensual"
                    ? "Método francés · TEA 120 % (TEM 6.79 %)"
                    : `Interés fijo mensual ${percent(sim.monthlyRate, 1)}`}
              </p>
            </div>

            <Field label="Propósito del préstamo">
              <Select
                value={state.purpose}
                onChange={(e) => update({ purpose: e.target.value })}
              >
                {Object.entries(PURPOSES).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {/* Paso 2: Datos personales */}
        {state.step === 2 && (
          <div className="animate-in space-y-5">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Tus datos personales
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Ingrésalos tal como figuran en tu DNI.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombres">
                <Input
                  placeholder="Ej. María Elena"
                  value={state.firstName}
                  onChange={(e) => update({ firstName: e.target.value })}
                  autoComplete="given-name"
                />
              </Field>
              <Field label="Apellidos">
                <Input
                  placeholder="Ej. Quispe Flores"
                  value={state.lastName}
                  onChange={(e) => update({ lastName: e.target.value })}
                  autoComplete="family-name"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Número de DNI">
                <Input
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="8 dígitos"
                  value={state.dni}
                  onChange={(e) => update({ dni: e.target.value.replace(/\D/g, "").slice(0, 8) })}
                />
              </Field>
              <Field label="Fecha de nacimiento" hint="Debes ser mayor de 18 años">
                <Input
                  type="date"
                  value={state.birthDate}
                  onChange={(e) => update({ birthDate: e.target.value })}
                  autoComplete="bday"
                />
              </Field>
            </div>

            {checkingDni && (
              <p className="text-[12px] text-zinc-500">Verificando si ya tienes una cuenta registrada…</p>
            )}

            {dniCheck?.registered && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-[13px] text-emerald-950">
                <p className="font-semibold">
                  {dniCheck.firstName ? `¡Hola, ${dniCheck.firstName}! ` : ""}
                  Ya estás registrado(a) en Fintech
                </p>
                <p className="mt-1 text-[12.5px] text-emerald-800">
                  Como cliente recurrente <strong>no necesitas volver a subir tu DNI, recibo de servicios ni sustento de ingresos</strong>. Ingresa con tu contraseña{dniCheck.hasPasskey ? " o tu huella digital" : " o huella digital"} y continúa con tu solicitud de{" "}
                  <strong className="num">{money(state.amount)}</strong> al instante.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={returningLoginHref}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <Fingerprint className="h-4 w-4" strokeWidth={2} />
                    {dniCheck.hasPasskey
                      ? "Ingresar con huella / contraseña"
                      : "Ingresar a Mi cuenta"}
                  </Link>
                </div>
              </div>
            )}

            <Field label="Correo electrónico *" hint="Te enviaremos aquí la confirmación de registro y tu préstamo">
              <Input
                type="email"
                required
                placeholder="correo@ejemplo.com"
                value={state.email}
                onChange={(e) => update({ email: e.target.value })}
                autoComplete="email"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Situación laboral">
                <Select
                  value={state.employment}
                  onChange={(e) => update({ employment: e.target.value })}
                >
                  {Object.entries(EMPLOYMENT).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ingreso mensual aproximado (S/)">
                <Input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  placeholder="Ej. 2500"
                  value={state.monthlyIncome}
                  onChange={(e) => update({ monthlyIncome: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Dirección de domicilio">
                <Input
                  placeholder="Av. / Jr. / Calle, número, referencia"
                  value={state.address}
                  onChange={(e) => update({ address: e.target.value })}
                />
              </Field>
              <Field label="Distrito / Ciudad">
                <Input
                  placeholder="Ej. Miraflores, Lima"
                  value={state.district}
                  onChange={(e) => update({ district: e.target.value })}
                />
              </Field>
              <Field
                label="Referencia de ubicación del domicilio"
                hint="Ayuda a ubicar tu vivienda (esquina, parque, color de fachada, etc.)"
                className="sm:col-span-2"
              >
                <Input
                  placeholder="Ej. Frente al parque San Martín, casa de 2 pisos color crema"
                  value={state.addressReference}
                  onChange={(e) => update({ addressReference: e.target.value })}
                />
              </Field>
              <Field label="Empresa o nombre del negocio">
                <Input
                  placeholder="Ej. Bodega San Martín / Empresa SAC"
                  value={state.workplace}
                  onChange={(e) => update({ workplace: e.target.value })}
                />
              </Field>
              <Field label="Teléfono laboral / referencia">
                <Input
                  placeholder="Ej. 01 445 8899 o 987654321"
                  value={state.workPhone}
                  onChange={(e) => update({ workPhone: e.target.value })}
                />
              </Field>
              <Field label="Dirección laboral o del negocio" className="sm:col-span-2">
                <Input
                  placeholder="Dirección donde laboras o funciona tu negocio"
                  value={state.workAddress}
                  onChange={(e) => update({ workAddress: e.target.value })}
                />
              </Field>
            </div>

            {state.employment === "negocio_propio" && (
              <div className="space-y-4 rounded-xl bg-zinc-50 p-4">
                <div>
                  <h3 className="text-[14px] font-semibold text-zinc-900">
                    Fotos de tu negocio (negocio propio)
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-zinc-500">
                    Toma o sube 3 fotos rápidas para agilizar tu evaluación sin visita presencial.
                  </p>
                </div>
                <CameraCapture
                  mode="dni"
                  label="1. Foto de la fachada del negocio"
                  hint="Donde se aprecie el letrero o ingreso del local."
                  previewUrl={businessFacadePreview}
                  onCapture={(file, url) => {
                    if (businessFacadePreview) URL.revokeObjectURL(businessFacadePreview);
                    setBusinessFacadeFile(file);
                    setBusinessFacadePreview(url);
                  }}
                />
                <CameraCapture
                  mode="dni"
                  label="2. Foto del interior / tienda o mercadería"
                  hint="Muestra el área de atención, equipos o stock."
                  previewUrl={businessInteriorPreview}
                  onCapture={(file, url) => {
                    if (businessInteriorPreview) URL.revokeObjectURL(businessInteriorPreview);
                    setBusinessInteriorFile(file);
                    setBusinessInteriorPreview(url);
                  }}
                />
                <CameraCapture
                  mode="selfie"
                  label="3. Foto tuya dentro del negocio"
                  hint="Tómate una foto atendiendo o dentro de tu local."
                  previewUrl={businessApplicantPreview}
                  onCapture={(file, url) => {
                    if (businessApplicantPreview) URL.revokeObjectURL(businessApplicantPreview);
                    setBusinessApplicantFile(file);
                    setBusinessApplicantPreview(url);
                  }}
                />
              </div>
            )}

            <div className="space-y-3 rounded-xl bg-zinc-50 p-4">
              <div>
                <h3 className="text-[13.5px] font-semibold text-zinc-900">
                  Referencia personal o familiar
                </h3>
                <p className="text-[12px] text-zinc-500">
                  Contacto de respaldo para validar tu solicitud más rápido.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Nombre completo">
                  <Input
                    placeholder="Ej. Carlos Quispe"
                    value={state.referenceName}
                    onChange={(e) => update({ referenceName: e.target.value })}
                    className="bg-white"
                  />
                </Field>
                <Field label="Parentesco / vínculo">
                  <Select
                    value={state.referenceRelation}
                    onChange={(e) => update({ referenceRelation: e.target.value })}
                    className="bg-white"
                  >
                    <option value="Familiar">Familiar</option>
                    <option value="Cónyuge">Cónyuge / Pareja</option>
                    <option value="Amigo">Amigo(a)</option>
                    <option value="Compañero laboral">Compañero laboral</option>
                  </Select>
                </Field>
                <Field label="Celular de referencia">
                  <Input
                    inputMode="tel"
                    placeholder="987654321"
                    value={state.referencePhone}
                    onChange={(e) => update({ referencePhone: e.target.value.replace(/\D/g, "").slice(0, 11) })}
                    className="bg-white"
                  />
                </Field>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Banco o billetera para recibir tu préstamo">
                <Select
                  value={state.disbursementBank}
                  onChange={(e) => update({ disbursementBank: e.target.value })}
                >
                  {DISBURSEMENT_BANKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Cuenta bancaria / CCI / Celular (opcional)" hint="Para agilizar tu desembolso">
                <Input
                  placeholder="Ej. 191-12345678-0-12 o 987654321"
                  value={state.disbursementAccount}
                  onChange={(e) => update({ disbursementAccount: e.target.value })}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Crea tu contraseña" hint="Mínimo 6 caracteres para entrar a Mi cuenta">
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field label="Confirmar contraseña">
                <Input
                  type="password"
                  autoComplete="new-password"
                  placeholder="••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </Field>
            </div>
          </div>
        )}

        {/* Paso 3: Verificación de teléfono */}
        {state.step === 3 && (
          <div className="animate-in space-y-5">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Verifica tu celular
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Usaremos este número para enviarte el resultado de tu evaluación por WhatsApp.
              </p>
            </div>

            <OtpStep
              phone={state.phone}
              verificationToken={state.verificationToken}
              verifiedPhone={state.verifiedPhone}
              onPhoneChange={(p) =>
                update({
                  phone: p,
                  // Si cambia el número, invalidar verificación previa
                  ...(normalizePhone(p) !== state.verifiedPhone
                    ? { verificationToken: "", verifiedPhone: "" }
                    : {}),
                })
              }
              onVerified={(normPhone, token) =>
                update({ verifiedPhone: normPhone, verificationToken: token })
              }
            />
          </div>
        )}

        {/* Paso 4: Escaneo del DNI */}
        {state.step === 4 && (
          <div className="animate-in space-y-6">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Fotos de tu DNI
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Asegúrate de que haya buena luz y el texto sea legible.
              </p>
            </div>

            <CameraCapture
              mode="dni"
              label="Anverso del DNI (lado de la foto)"
              hint="Encuadra la cara frontal dentro del recuadro."
              previewUrl={dniFrontPreview}
              onCapture={handleDniFrontCapture}
            />

            {ocrRunning && (
              <div className="flex items-center gap-2.5 rounded-xl bg-zinc-50 px-4 py-3 text-[13px] text-zinc-600">
                <Loader2 className="h-4 w-4 animate-spin text-accent-600" />
                <span>Leyendo datos del DNI… {ocrProgress} %</span>
              </div>
            )}

            {!ocrRunning && ocrMatch === true && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={1.75} />
                <span>Los datos coinciden con lo declarado.</span>
              </div>
            )}

            {!ocrRunning && ocrMatch === false && (
              <div className="flex items-start justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" strokeWidth={1.75} />
                  <div>
                    <p className="font-medium">Revisa: el DNI no coincide</p>
                    <p className="text-[12.5px] text-amber-700">
                      Puedes corregir tus datos o continuar si la foto está clara.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ step: 2 })}
                  className="shrink-0 font-medium text-amber-900 underline underline-offset-2"
                >
                  Corregir
                </button>
              </div>
            )}

            <div className="h-px bg-zinc-100" />

            <CameraCapture
              mode="dni"
              label="Reverso del DNI"
              hint="Encuadra la parte posterior dentro del recuadro."
              previewUrl={dniBackPreview}
              onCapture={handleDniBackCapture}
            />
          </div>
        )}

        {/* Paso 5: Selfie */}
        {state.step === 5 && (
          <div className="animate-in space-y-5">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Tómate una selfie
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Sin lentes oscuros ni gorra, con el rostro bien iluminado.
              </p>
            </div>

            <div className="rounded-xl bg-amber-50 p-3.5 text-[13px] text-amber-900">
              <strong>Importante:</strong> Para validar tu identidad, retírate gorra, sombrero, lentes oscuros y mascarilla antes de capturar la foto.
            </div>

            <CameraCapture
              mode="selfie"
              label="Selfie de verificación"
              hint="Usa la cámara frontal o sube una foto reciente."
              previewUrl={selfiePreview}
              onCapture={handleSelfieCapture}
            />

            {selfieChecking && (
              <div className="rounded-xl bg-zinc-50 px-4 py-3 text-[13px] text-zinc-600">
                Verificando rostro (sin gorra ni lentes)…
              </div>
            )}

            {selfieCheck && (
              <div
                className={`rounded-xl px-4 py-3 text-[13px] ${
                  selfieCheck.passed
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-rose-50 font-medium text-rose-800"
                }`}
              >
                {selfieCheck.message}
              </div>
            )}
          </div>
        )}

        {/* Paso 6: Términos y condiciones */}
        {state.step === 6 && (
          <div className="animate-in space-y-5">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Términos y consentimientos
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Revisa nuestras condiciones antes de enviar tu solicitud.
              </p>
            </div>

            <TermsStep
              termsAccepted={state.termsAccepted}
              dataPrivacyAccepted={state.dataPrivacyAccepted}
              whatsappAccepted={state.whatsappAccepted}
              marketingAccepted={state.marketingAccepted}
              onChange={(patch) => update(patch)}
            />
          </div>
        )}

        {/* Paso 7: Resumen y envío */}
        {state.step === 7 && (
          <div className="animate-in space-y-5">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">
                Revisa y envía tu solicitud
              </h1>
              <p className="mt-1 text-[13.5px] text-zinc-500">
                Confirma que toda tu información esté correcta.
              </p>
            </div>

            <div className="space-y-4 rounded-xl bg-zinc-50 p-5 text-[13.5px]">
              <div className="flex items-baseline justify-between">
                <span className="text-zinc-500">Préstamo solicitado</span>
                <span className="num text-[18px] font-semibold text-zinc-900">
                  {money(state.amount)} ·{" "}
                  {isSinglePayment(state.frequency)
                    ? (FREQUENCIES[state.frequency]?.label ?? "Un solo pago")
                    : `${effInstallments} cuotas (${FREQUENCIES[state.frequency]?.label.toLowerCase()})`}
                </span>
              </div>
              <div className="h-px bg-zinc-100" />
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <div>
                  <dt className="text-[12px] text-zinc-400">
                    {isSinglePayment(state.frequency) ? "Total al vencimiento" : "Cuota estimada"}
                  </dt>
                  <dd className="num font-medium text-accent-600">{money(sim.payment)}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-zinc-400">Total a pagar (inc. S/ 10 + IGV)</dt>
                  <dd className="num font-medium text-zinc-900">{money(sim.total)}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-zinc-400">Titular</dt>
                  <dd className="font-medium text-zinc-900">
                    {state.firstName} {state.lastName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] text-zinc-400">DNI</dt>
                  <dd className="num font-medium text-zinc-900">{state.dni}</dd>
                </div>
                <div>
                  <dt className="text-[12px] text-zinc-400">Celular verificado</dt>
                  <dd className="num font-medium text-zinc-900">
                    {formatPhone(state.verifiedPhone || state.phone)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[12px] text-zinc-400">Propósito</dt>
                  <dd className="font-medium text-zinc-900">
                    {PURPOSES[state.purpose] ?? state.purpose}
                  </dd>
                </div>
              </dl>
              <div className="h-px bg-zinc-100" />
              <div className="flex flex-wrap gap-2">
                <Badge tone={dniFrontFile ? "success" : "danger"} dot>
                  DNI anverso
                </Badge>
                <Badge tone={dniBackFile ? "success" : "danger"} dot>
                  DNI reverso
                </Badge>
                <Badge tone={selfieFile ? "success" : "danger"} dot>
                  Selfie
                </Badge>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[12.5px] text-zinc-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent-600" strokeWidth={1.75} />
              <span>Tus documentos se envían de forma privada y cifrada.</span>
            </div>
          </div>
        )}

        {stepError && (
          <div role="alert" className="mt-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
            <p>{stepError}</p>
            {alreadyRegistered && (
              <Link
                href={`/cuenta/login?dni=${encodeURIComponent(state.dni)}`}
                className="mt-1.5 inline-block font-medium text-red-900 underline underline-offset-2"
              >
                Iniciar sesión en Mi cuenta →
              </Link>
            )}
          </div>
        )}

        <div className="mt-7">
          {state.step < TOTAL_STEPS ? (
            <Button onClick={validateAndNext} size="lg" className="w-full justify-center">
              Continuar
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          ) : (
            <Button
              onClick={handleSubmit}
              loading={submitting}
              size="lg"
              className="w-full justify-center"
            >
              Confirmar solicitud
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}
