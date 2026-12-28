import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PortalFooter, PortalHeader } from "@/components/portal/portal-chrome";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Política de privacidad y tratamiento de datos personales de Prestia conforme a la Ley N.º 29733.",
};

export default function PrivacidadPage() {
  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <PortalHeader />

      <main className="mx-auto max-w-[680px] px-5 py-10 sm:py-14">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 transition-colors hover:text-zinc-900"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Volver al inicio
        </Link>

        <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900">
          Política de privacidad
        </h1>
        <p className="mt-2 text-[14px] text-zinc-500">
          Tratamiento de datos personales conforme a la Ley N.º 29733 y su Reglamento en el Perú.
        </p>

        <div className="my-8 h-px bg-zinc-100" />

        <div className="space-y-6 text-[14px] leading-relaxed text-zinc-600">
          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">1. Responsable del tratamiento</h2>
            <p>
              Prestia es responsable del tratamiento de los datos personales que recopila a través de su portal web y
              su canal oficial de WhatsApp, comprometiéndose a proteger su confidencialidad, integridad y disponibilidad.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">2. Datos recopilados</h2>
            <p>
              Para evaluar solicitudes de préstamo y cumplir con obligaciones regulatorias, recopilamos: nombres y
              apellidos, número de DNI, fecha de nacimiento, número de celular, correo electrónico opcional, situación
              laboral e ingresos mensuales declarados, imágenes del DNI (anverso y reverso), fotografía selfie para
              validación de identidad, así como dirección IP y agente de usuario al momento de aceptar los términos.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">3. Finalidad del tratamiento</h2>
            <p>
              Los datos se utilizan exclusivamente para: (a) verificar tu identidad y prevenir suplantaciones o fraude,
              (b) realizar la evaluación crediticia y de capacidad de pago, (c) gestionar la comunicación operativa por
              WhatsApp sobre tu solicitud, desembolso y cronograma de pagos, y (d) cumplir con requerimientos legales de
              autoridades competentes.
            </p>
            <p>
              Solo si otorgas tu consentimiento expreso adicional, podremos enviarte comunicaciones comerciales o
              promociones sobre nuevos productos.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">4. Almacenamiento y seguridad</h2>
            <p>
              Las imágenes de tu documento de identidad y selfie se almacenan en repositorios privados con acceso
              restringido exclusivamente al personal autorizado para evaluación y cumplimiento, sin exposición pública.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">5. Derechos ARCO (Ley N.º 29733)</h2>
            <p>
              Como titular de los datos personales, puedes ejercer en cualquier momento tus derechos de Acceso,
              Rectificación, Cancelación y Oposición (ARCO), así como revocar tu consentimiento para fines opcionales,
              escribiendo a nuestros canales de atención indicados en el portal.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[15px] font-semibold text-zinc-900">6. Libro de reclamaciones</h2>
            <p>
              Si consideras que tus derechos no han sido atendidos adecuadamente, puedes presentar un reclamo en nuestro
              Libro de Reclamaciones virtual o acudir ante la Autoridad Nacional de Protección de Datos Personales y el
              INDECOPI conforme a la Ley N.º 29571.
            </p>
          </section>
        </div>
      </main>

      <PortalFooter />
    </div>
  );
}
