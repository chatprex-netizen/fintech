import { TERMS_VERSION } from "@/lib/constants";

export function TermsContent() {
  return (
    <div className="space-y-6 text-[14px] leading-relaxed text-zinc-600">
      <p className="text-[13px] text-zinc-400">Versión vigente: {TERMS_VERSION} · República del Perú</p>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">1. Objeto y alcance</h3>
        <p>
          Los presentes Términos y Condiciones regulan la solicitud, evaluación, otorgamiento y gestión de préstamos
          personales ofrecidos por Fintech a personas naturales mayores de 18 años residentes en el Perú, con Documento
          Nacional de Identidad (DNI) vigente.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">2. Condiciones financieras referenciales</h3>
        <p>
          Los montos solicitados van desde S/ 250.00 hasta S/ 1,000.00. En modalidad de un solo pago al vencimiento las
          tasas son: semanal (7 días) 10 %, quincenal (15 días) 12 % y mensual (30 días) 15 %. En modalidad en cuotas,
          semanal y quincenal aplican interés fijo mensual de 10 % a 15 %, y mensual aplica método francés con una TEA
          de 120 % (TEM referencial de 6.79 %).
        </p>
        <p>
          En todas las operaciones se incluye un gasto administrativo fijo de S/ 10.00 más el Impuesto General a las
          Ventas (IGV) del 18 % aplicable sobre los intereses y gastos administrativos. La simulación tiene carácter
          informativo hasta la aprobación final y firma del contrato.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">3. Evaluación y verificación de identidad</h3>
        <p>
          Al enviar su solicitud, el usuario declara que la información proporcionada y las imágenes de su DNI y selfie
          son veraces y corresponden a su identidad. Fintech podrá validar estos datos con fuentes públicas, centrales
          de riesgo y procesos de verificación biométrica o documental.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">4. Pagos, mora y pagos anticipados</h3>
        <p>
          Las cuotas se pagan en las fechas establecidas en el cronograma de pagos mediante transferencia bancaria,
          Yape, Plin o depósito autorizado. En caso de retraso, se aplicará una penalidad o interés moratorio diario
          referencial de 0.1 % sobre el saldo de la cuota vencida, conforme a los límites legales vigentes.
        </p>
        <p>
          De acuerdo con el Código de Protección y Defensa del Consumidor (Ley N.º 29571), el cliente tiene derecho a
          realizar pagos anticipados totales o parciales, con la correspondiente reducción de intereses al día del pago,
          sin penalidades ni comisiones adicionales.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">5. Canal operativo por WhatsApp</h3>
        <p>
          Fintech opera la atención comercial, validación de identidad, envío de cronogramas, recordatorios de pago y
          seguimiento de solicitudes principalmente a través de WhatsApp al número celular verificado por el usuario.
          El consentimiento para recibir comunicaciones operativas por este canal es indispensable para tramitar el
          crédito.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">6. Protección de datos personales (Ley N.º 29733)</h3>
        <p>
          El tratamiento de los datos personales, documentos de identidad y fotografía selfie se realiza conforme a la
          Ley N.º 29733, Ley de Protección de Datos Personales, y su Reglamento. El titular puede ejercer sus derechos
          de acceso, rectificación, cancelación y oposición (ARCO) escribiendo a nuestros canales oficiales de atención.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-[15px] font-semibold text-zinc-900">7. Libro de reclamaciones y atención</h3>
        <p>
          Conforme a la Ley N.º 29571 y su Reglamento del Libro de Reclamaciones, Fintech pone a disposición de sus
          usuarios su Libro de Reclamaciones virtual para registrar cualquier queja o reclamo sobre el servicio prestado,
          el cual será atendido dentro del plazo legal de quince (15) días hábiles improrrogables.
        </p>
      </section>
    </div>
  );
}
