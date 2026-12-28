import Link from "next/link";
import Image from "next/image";
import { ArrowRight, CheckCircle2, Clock, Lock, ShieldCheck, Smartphone, Sparkles, TrendingUp } from "lucide-react";
import { PortalFooter, PortalHeader } from "@/components/portal/portal-chrome";
import { PortalIntro } from "@/components/portal/portal-intro";
import { LoanSimulator } from "@/components/portal/loan-simulator";
import { PlatformActionsSection } from "@/components/portal/platform-actions-section";
import { FaqAccordion, type FaqItem } from "@/components/portal/faq-accordion";
import { InteractiveRequirements } from "@/components/portal/interactive-requirements";
import { getSettings } from "@/lib/records";
import { moneyShort } from "@/lib/format";
import { CLIENT_AMOUNT_TIERS, getCommercialLimits, RATE_TIERS } from "@/lib/loan";
import { getPaymentPlatformsConfig } from "@/lib/payment-config";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    number: "01",
    duration: "~2 min",
    voice: "“¡Vamos paso a paso!”",
    title: "Registra tus datos y verifica tu celular",
    description:
      "Ingresa tus datos personales, tu cuenta de desembolso y confirma tu WhatsApp con un código OTP.",
  },
  {
    number: "02",
    duration: "~1 min",
    voice: "“¡Buenas noticias! Tu préstamo fue aprobado.”",
    title: "Escanea tu DNI y tómate una selfie",
    description:
      "Captura tu DNI con lectura automática y toma una selfie rápida. Sin papeleo, sin colas ni juicios.",
  },
  {
    number: "03",
    duration: "En minutos",
    voice: "“¡Listo! Tu dinero está en camino.”",
    title: "Confirma y recibe tu desembolso",
    description:
      "Depositamos directo a tu cuenta o billetera. Al pagar puntual, desbloqueas montos mayores y tasas más bajas.",
  },
];

const REQUIREMENTS = [
  "Ser mayor de 18 años y residente en Perú.",
  "Contar con DNI vigente en buen estado.",
  "Tener un celular activo con WhatsApp.",
  "Contar con ingresos demostrables (dependiente, independiente o negocio propio).",
  "Tener una cuenta bancaria a tu nombre para el desembolso.",
];

const TESTIMONIALS = [
  {
    name: "Carmen Quispe",
    business: "Bodega en SJL · S/ 400 → S/ 800",
    quote: "Empecé con S/ 400 para cubrir un imprevisto con mi proveedor. Pagué puntual y en mi tercer préstamo ya accedí a S/ 800 con menor tasa.",
  },
  {
    name: "Luis Mendoza",
    business: "Movilidad escolar · S/ 600",
    quote: "Fintech te habla claro desde el primer clic. Sabes exactamente cuánto pagas, sin letras chicas ni cobros sorpresa.",
  },
  {
    name: "Rosa Paredes",
    business: "Venta de ropa · S/ 1,000",
    quote: "¡Excelente experiencia! Resolví una urgencia en minutos y ahora uso Mi cuenta para renovar en un toque.",
  },
];

const FAQS: FaqItem[] = [
  {
    question: "¿Qué es Fintech y cómo funciona?",
    answer:
      "Fintech es tu amigo de confianza para resolver imprevistos económicos rápidos sin complicarte la vida. Empiezas con montos accesibles y, cumpliendo puntualmente, construyes tu historial para acceder a montos mayores y mejores tasas.",
  },
  {
    question: "¿Qué montos, plazos y tasas manejan?",
    answer:
      "Otorgamos préstamos desde S/ 100 hasta S/ 1,000 a un plazo máximo de 30 días (7, 15 o 30 días). La tasa varía entre 10 % mínimo y 20 % máximo según monto y plazo: a menor monto o mayor plazo, la tasa es más alta. Se suman S/ 20.00 de gastos administrativos fijos más IGV (18 %) sobre intereses y gastos. Próximamente habilitaremos pagos en cuotas.",
  },
  {
    question: "¿Cuánto puedo solicitar si soy cliente nuevo?",
    answer:
      "Como cliente nuevo tu 1er préstamo es de hasta S/ 400. Al pagar puntual subes a S/ 600 en tu 2do préstamo, S/ 800 en tu 3er préstamo y hasta S/ 1,000 a partir del 4to préstamo (con opción de ampliar previa coordinación con tu asesor).",
  },
  {
    question: "¿Cobran algo por adelantado para evaluar o desembolsar?",
    answer:
      "No. Fintech nunca solicita depósitos previos, comisiones de verificación ni adelantos de ningún tipo.",
  },
];

export default async function HomePage() {
  const settings = await getSettings();
  const platforms = getPaymentPlatformsConfig(settings);
  const limits = getCommercialLimits(settings);

  return (
    <div className="min-h-screen overflow-x-hidden bg-white text-zinc-900">
      <PortalIntro />
      <PortalHeader />

      {/* Hero estilo Payonta adaptado a Fintech: blanco limpio a la izquierda + degradado animado Fintech a la derecha */}
      <section className="relative overflow-hidden bg-white pb-12 pt-6 sm:pb-16 sm:pt-10">
        {/* Mancha orgánica decorativa superior derecha */}
        <div
          aria-hidden="true"
          className="animate-blob-float pointer-events-none absolute -right-24 -top-28 h-[520px] w-[520px] rounded-[42%_58%_60%_40%/45%_40%_60%_55%] bg-gradient-to-br from-[#833AB4]/16 via-[#FD1D1D]/12 to-[#FCB045]/18 blur-2xl lg:h-[640px] lg:w-[680px]"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-10">
          {/* Columna izquierda: Voz de Fintech + CTA */}
          <div className="animate-fade-up space-y-5 lg:col-span-5">
            <div className="bg-brand-soft inline-flex items-center gap-2 rounded-full border border-[#833AB4]/20 px-3.5 py-1 text-[12.5px] font-medium text-[#833AB4]">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#FD1D1D]" />
              <span>Créditos 100 % digitales · Fintech</span>
            </div>

            <h1 className="animate-fade-up-1 text-[32px] font-semibold leading-[1.12] tracking-tight text-zinc-950 sm:text-[42px]">
              ¡Hola! En Fintech,{" "}
              <span className="text-fintech-gradient">¿Qué imprevisto resolvemos hoy?</span>
            </h1>

            <p className="animate-fade-up-2 text-[15px] leading-relaxed text-zinc-600">
              Con Fintech, un imprevisto no te detiene. Solicita desde{" "}
              <strong className="font-semibold text-zinc-900">{moneyShort(limits.minAmount)}</strong> a un plazo máximo de{" "}
              <strong className="font-semibold text-zinc-900">30 días</strong>, rápido y sin complicaciones.
            </p>

            <div className="animate-fade-up-3 flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/solicitar"
                className="bg-brand-gradient-pill inline-flex h-11 items-center gap-2 rounded-xl px-5 text-[14px] font-medium text-white shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
              >
                Solicitar préstamo
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </Link>
              <Link
                href="/cuenta/login"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-zinc-100 px-5 text-[14px] font-medium text-zinc-900 transition-all duration-200 hover:-translate-y-0.5 hover:bg-zinc-200/70"
              >
                Ya tengo cuenta
              </Link>
            </div>

            <div className="animate-fade-up-3 flex flex-wrap gap-x-5 gap-y-2 pt-2 text-[12.5px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#833AB4]" strokeWidth={1.75} />
                Evaluación en minutos
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-[#FD1D1D]" strokeWidth={1.75} />
                100 % online por WhatsApp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#FCB045]" strokeWidth={1.75} />
                Cero cobros previos
              </span>
            </div>
          </div>

          {/* Columna derecha: Contenedor orgánico con degradado animado Fintech + ilustración + Simulador */}
          <div className="animate-fade-up-2 relative lg:col-span-7">
            <div className="bg-fintech-hero-gradient relative rounded-[2rem] p-4 shadow-xl sm:p-6">
              {/* Ilustración fintech integrada en la parte superior/lateral en desktop */}
              <div className="grid items-center gap-5 md:grid-cols-12">
                <div className="hidden md:col-span-5 md:block">
                  <div className="animate-float-slow flex items-center justify-center transition-transform duration-300 hover:scale-[1.03]">
                    <Image
                      src="/images/fintech-hero.png"
                      alt="Fintech — Tu préstamo aprobado desde tu celular"
                      width={1024}
                      height={682}
                      priority
                      className="h-auto w-full scale-110 object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.28)]"
                    />
                  </div>
                  <div className="mt-3 rounded-xl border border-white/20 bg-white/15 px-3.5 py-2.5 text-[12px] text-white backdrop-blur-sm transition-colors hover:bg-white/20">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      <span>Supervisados por la SBS</span>
                    </div>
                    <div className="mt-0.5 text-white/90">
                      Registrados y supervisados ante la SBS en prevención LA/FT.
                    </div>
                  </div>
                </div>
                <div className="md:col-span-7">
                  <LoanSimulator limits={limits} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* Barra de confianza */}
        <section className="py-4">
          <div className="grid gap-3 rounded-2xl bg-zinc-50 p-4 text-[13px] text-zinc-700 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[#5145cd]" strokeWidth={1.75} />
              <span>Evaluación rápida en &lt; 15 min</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={1.75} />
              <span>Depósito directo a BCP, BBVA, Interbank, Yape o Plin</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#5145cd]" strokeWidth={1.75} />
              <span>1er préstamo hasta S/ 400 (sin garantes)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={1.75} />
              <span>Pagas puntual y bajas tu tasa hasta el 10 %</span>
            </div>
          </div>
        </section>

        {/* Sección de Niveles Progresivos (tarjetas escalonadas estilo referencia) */}
        <section className="py-12 sm:py-16">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              {CLIENT_AMOUNT_TIERS.map((tier, idx) => {
                const tierRate = RATE_TIERS[idx];
                const rateLabel = tierRate
                  ? `${Math.round(tierRate.r7 * 100)} % – ${Math.round(tierRate.r30 * 100)} %`
                  : "10 % – 14 %";
                const isFeatured = tier.level === 1;
                return (
                  <div
                    key={tier.level}
                    className={
                      isFeatured
                        ? "bg-fintech-hero-gradient rounded-2xl p-6 text-white shadow-lg transition-transform duration-200 hover:-translate-y-1"
                        : "rounded-2xl border border-zinc-100 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-[#833AB4]/30 hover:shadow-md"
                    }
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={
                          isFeatured
                            ? "rounded-full bg-white/20 px-2.5 py-0.5 text-[11.5px] font-medium text-white"
                            : "rounded-full bg-[#833AB4]/10 px-2.5 py-0.5 text-[11.5px] font-medium text-[#833AB4]"
                        }
                      >
                        Nivel {tier.level}
                      </span>
                      <span
                        className={
                          isFeatured
                            ? "num text-[13px] font-semibold text-mint-400"
                            : "num text-[13px] font-semibold text-emerald-700"
                        }
                      >
                        {rateLabel}
                      </span>
                    </div>
                    <div className="num mt-4 text-[26px] font-semibold tracking-tight">
                      Hasta S/ {tier.maxAmount}
                    </div>
                    <div
                      className={
                        isFeatured ? "mt-1 text-[13.5px] font-medium text-white/95" : "mt-1 text-[13.5px] font-medium text-zinc-900"
                      }
                    >
                      {tier.label}
                    </div>
                    <p
                      className={
                        isFeatured ? "mt-2 text-[12.5px] text-white/80" : "mt-2 text-[12.5px] text-zinc-500"
                      }
                    >
                      {tier.level === 1
                        ? "Ideal para tu primer imprevisto. Sin complicaciones ni aval."
                        : tier.level === 4
                          ? "Con posibilidad de ampliar previa coordinación con tu asesor."
                          : "Desbloqueado automáticamente al pagar puntual tu préstamo anterior."}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-medium text-emerald-700">
                <TrendingUp className="h-3.5 w-3.5" />
                Acceso progresivo al crédito
              </div>
              <h2 className="text-[26px] font-semibold leading-tight tracking-tight text-zinc-900">
                Empieza hoy con S/ 400 y crece hasta S/ 1,000+
              </h2>
              <p className="text-[14.5px] leading-relaxed text-zinc-600">
                En Fintech creemos en las segundas y terceras oportunidades basadas en tu cumplimiento. Cada vez que cumples a tiempo, tu límite sube y accedes a tasas más bajas (del <strong>20 %</strong> hasta el <strong>10 %</strong>).
              </p>
              <div className="rounded-xl bg-zinc-50 p-4 text-[13px] text-zinc-600">
                <strong className="text-zinc-900">Próximamente:</strong> préstamos en cuotas mensuales para que tengas aún más flexibilidad.
              </div>
              <Link
                href="/solicitar"
                className="bg-brand-gradient-pill inline-flex items-center gap-2 rounded-xl px-5 py-3 text-[13.5px] font-medium text-white shadow-sm transition-opacity hover:opacity-95"
              >
                Comenzar en Nivel 1
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Nuestra Visión (2 columnas con blob lavanda + ilustración) */}
        <section className="py-10 sm:py-14">
          <div className="grid items-center gap-10 rounded-3xl bg-[#f5f3ff]/70 p-6 sm:p-10 lg:grid-cols-12">
            <div className="relative lg:col-span-5">
              <div className="overflow-hidden rounded-2xl bg-white p-3 shadow-sm">
                <Image
                  src="/images/fintech-vision.jpg"
                  alt="Fintech: inclusión y acceso progresivo al crédito"
                  width={520}
                  height={420}
                  className="h-auto w-full rounded-xl object-cover"
                />
              </div>
            </div>
            <div className="space-y-4 lg:col-span-7">
              <span className="text-fintech-gradient inline-block text-[12.5px] font-semibold uppercase tracking-wider">
                Fintech está contigo · #Fintech
              </span>
              <h2 className="text-[26px] font-semibold leading-tight tracking-tight text-zinc-900">
                No juzga, no complica y siempre te habla claro
              </h2>
              <p className="text-[14.5px] leading-relaxed text-zinc-600">
                Fintech es ese amigo ingenioso, buena onda y resolutivo que te ayuda a enfrentar los imprevistos económicos y, con el tiempo, te acompaña para construir un historial financiero sólido.
              </p>
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <div className="rounded-xl bg-white p-4 shadow-xs">
                  <div className="text-[13.5px] font-semibold text-zinc-900">¡Excelente! Cumpliste</div>
                  <p className="mt-1 text-[12.5px] text-zinc-500">
                    Cada pago puntual mejora tu récord y desbloquea automáticamente el siguiente nivel.
                  </p>
                </div>
                <div className="rounded-xl bg-white p-4 shadow-xs">
                  <div className="text-[13.5px] font-semibold text-zinc-900">Sin sorpresas</div>
                  <p className="mt-1 text-[12.5px] text-zinc-500">
                    Conoces el total a pagar antes de aceptar. Si cancelas antes, ahorras intereses.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section className="py-10 sm:py-12">
          <div className="mb-6 max-w-lg">
            <h2 className="text-[24px] font-semibold tracking-tight text-zinc-900">Cómo funciona</h2>
            <p className="mt-1.5 text-[14px] text-zinc-500">
              Tres pasos simples sin papeleos ni colas en agencia.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.number} className="rounded-2xl border border-zinc-100 bg-white p-6 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
                <div className="flex items-center justify-between">
                  <span className="num bg-brand-gradient inline-flex h-8 w-8 items-center justify-center rounded-lg text-[13px] font-semibold text-white">
                    {step.number}
                  </span>
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11.5px] font-medium text-zinc-600">
                    {step.duration}
                  </span>
                </div>
                <div className="mt-3 text-[12px] font-medium text-[#833AB4]">{step.voice}</div>
                <h3 className="mt-1.5 text-[15.5px] font-semibold text-zinc-900">{step.title}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-500">{step.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Solicitar | Pagar | Extender */}
        <PlatformActionsSection mode="public" platforms={platforms} />

        {/* Requisitos interactivos */}
        <section className="py-10 sm:py-14">
          <InteractiveRequirements items={REQUIREMENTS} />
        </section>

        {/* Casos reales / Testimonios */}
        <section className="py-6 sm:py-10">
          <div className="mb-5 max-w-lg">
            <h2 className="text-[24px] font-semibold tracking-tight text-zinc-900">Historias reales con Fintech</h2>
            <p className="mt-1.5 text-[14px] text-zinc-500">
              Emprendedores que resolvieron un imprevisto y hoy siguen creciendo.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="flex flex-col justify-between rounded-2xl bg-zinc-50 p-5">
                <p className="text-[13.5px] leading-relaxed text-zinc-600">“{t.quote}”</p>
                <div className="mt-4 border-t border-zinc-200/70 pt-3">
                  <div className="text-[13.5px] font-semibold text-zinc-900">{t.name}</div>
                  <div className="text-[12px] text-[#833AB4]">{t.business}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Sello anti-estafa */}
        <section className="py-4">
          <div className="bg-brand-soft flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#833AB4]/15 px-6 py-4 text-[13.5px] text-zinc-900">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#833AB4]" strokeWidth={1.75} />
              <div>
                <strong className="font-semibold">Compromiso Fintech:</strong> Nunca solicitamos adelantos, comisiones previas ni depósitos de verificación.
              </div>
            </div>
            <Link
              href="/solicitar"
              className="bg-brand-gradient-pill rounded-xl px-4 py-2 text-[13px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95"
            >
              Solicitar de forma segura
            </Link>
          </div>
        </section>

        {/* Preguntas frecuentes */}
        <section className="py-12 sm:py-16">
          <div className="mb-6 max-w-lg">
            <h2 className="text-[24px] font-semibold tracking-tight text-zinc-900">Preguntas frecuentes</h2>
            <p className="mt-1.5 text-[14px] text-zinc-500">
              Resolvemos tus dudas principales antes de solicitar con Fintech.
            </p>
          </div>
          <FaqAccordion items={FAQS} />
        </section>
      </main>

      <PortalFooter />
    </div>
  );
}
