import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { X, Loader2, Check, AlertCircle } from "lucide-react";
import { useEscapeClose } from "../hooks/useEscapeClose.js";
import { fetchMotivosRechazo } from "../features/deposits/api/depositsApi.js";

// Motivos frecuentes: un clic los agrega (uno por línea) y otro los quita.
// El texto sigue siendo editable para agregar detalle propio. Usar siempre
// los mismos textos también deja los rechazos uniformes para los reportes.
//
// La lista la administra el admin (Administrador → Motivos de rechazo) y se
// lee de GET /v1/masters/motivos-rechazo. Esta lista fija solo se usa si el
// backend todavía no tiene el endpoint o no responde.
export const MOTIVOS_RECHAZO_FRECUENTES = [
  "Enviar voucher completo",
  "Enviar voucher legible",
  "Enviar nombres completos",
  "El abono no existe en el empresa indicada",
  "El abono no existe con el nombre del cliente enviado",
  "El abono no existe en el banco seleccionado",
  "El abono no existe, enviar el voucher mañana",
];

// Caché por pestaña: el modal de rechazo se abre muchas veces al día y la
// lista casi nunca cambia. La vista de administración la invalida al editar.
const CACHE_TTL_MS = 5 * 60 * 1000;
let motivosCache = { at: 0, list: null };

export function invalidateMotivosRechazoCache() {
  motivosCache = { at: 0, list: null };
}

async function loadMotivos() {
  if (motivosCache.list && Date.now() - motivosCache.at < CACHE_TTL_MS) return motivosCache.list;
  const data = await fetchMotivosRechazo();
  const list = data.filter((m) => m.activo && m.texto).sort((a, b) => a.orden - b.orden).map((m) => m.texto);
  motivosCache = { at: Date.now(), list };
  return list;
}

const reasonLines = (text) =>
  String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

const RejectionModal = ({
  onClose,
  onConfirm,
  initialReason = "",
  deposit = null,
}) => {
  const [reason, setReason] = useState(initialReason);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEscapeClose(onClose, !isSubmitting);

  const [motivos, setMotivos] = useState(() => motivosCache.list || MOTIVOS_RECHAZO_FRECUENTES);
  useEffect(() => {
    let active = true;
    loadMotivos()
      .then((list) => {
        // Lista vacía en el backend = el admin desactivó todos: no se muestran chips.
        if (active) setMotivos(list);
      })
      .catch(() => {
        if (active) setMotivos(MOTIVOS_RECHAZO_FRECUENTES);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedLines = reasonLines(reason);
  const toggleMotivo = (motivo) => {
    const lines = reasonLines(reason);
    const next = lines.includes(motivo) ? lines.filter((l) => l !== motivo) : [...lines, motivo];
    setReason(next.join("\n"));
    setError("");
  };

  const handleSubmit = async () => {
    if (isSubmitting) return; // Evitar múltiples clics

    if (!reason.trim()) {
      setError("El motivo del rechazo es obligatorio.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirm(reason);
    } catch (error) {
      console.error("Error al rechazar:", error);
      setError("Error al procesar el rechazo. Inténtelo de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
    // El setIsSubmitting(false) se maneja en el componente padre
  };

  // Resumen del depósito que se está rechazando (maqueta): evita rechazar
  // el equivocado. Solo se muestra si quien abre el modal pasa `deposit`.
  const isUsd = String(deposit?.moneda || "").toUpperCase() === "USD";
  const resumen = deposit
    ? [
        deposit.empresa?.nombre,
        deposit.banco?.abreviatura,
        deposit.numero_operacion ? `Op. ${deposit.numero_operacion}` : null,
        deposit.trabajador?.nombre,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const content = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 20 }}
        className="flex max-h-[96vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-2.5 sm:px-6 sm:pb-4 sm:pt-5">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-red-100 sm:h-9 sm:w-9">
              <AlertCircle className="h-4 w-4 text-red-600 sm:h-5 sm:w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-gray-900 sm:text-base">Rechazar depósito</h2>
              <p className="hidden text-xs text-gray-500 sm:block">El vendedor recibirá el motivo por WhatsApp.</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-gray-100" aria-label="Cerrar">
            <X className="h-4 w-4 text-gray-400" />
          </button>
        </div>

        {deposit && (
          <div className="flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-4 py-1.5 sm:gap-2.5 sm:px-6 sm:py-3">
            <span className="text-sm font-bold tabular-nums text-gray-900 sm:text-[15px]">
              {Number(deposit.monto || 0).toLocaleString("es-ES", { minimumFractionDigits: 2 })}
            </span>
            <span
              className={`rounded border px-1.5 py-px text-[10px] font-bold ${
                isUsd
                  ? "border-emerald-300 bg-emerald-100 text-emerald-700"
                  : "border-blue-300 bg-blue-100 text-blue-700"
              }`}
            >
              {isUsd ? "USD" : "S/"}
            </span>
            <span className="min-w-0 truncate text-xs text-gray-500">{resumen}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-3 sm:px-6 sm:pb-5 sm:pt-4">
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="rejection-reason" className="text-[13px] font-semibold text-gray-900">
              Motivo del rechazo
            </label>
            <span className="hidden text-xs text-gray-400 sm:inline">Puedes elegir varios</span>
          </div>
          <div className="mb-2.5 flex flex-wrap gap-1.5 sm:mb-3 sm:gap-2">
            {motivos.map((motivo) => {
              const active = selectedLines.includes(motivo);
              return (
                <button
                  key={motivo}
                  type="button"
                  onClick={() => toggleMotivo(motivo)}
                  disabled={isSubmitting}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-left text-xs font-medium leading-tight transition-colors disabled:opacity-50 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[13px] ${
                    active
                      ? "border-red-500 bg-red-50 text-red-700"
                      : "border-gray-300 bg-white text-gray-700 hover:border-red-300 hover:bg-red-50/50"
                  }`}
                >
                  {active && <Check className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" />}
                  {motivo}
                </button>
              );
            })}
          </div>
          <textarea
            id="rejection-reason"
            rows="3"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError("");
            }}
            disabled={isSubmitting}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-xs focus:border-red-500 sm:text-[13px] focus:ring-2 focus:ring-red-500 disabled:cursor-not-allowed disabled:bg-gray-100"
            placeholder="Elige uno o más motivos, o escribe uno propio..."
            autoFocus
          />
          {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-2.5 sm:px-6 sm:py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50 sm:px-3.5 sm:py-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-[13px] sm:px-3.5 sm:py-2 font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Procesando...</span>
              </>
            ) : (
              <span>Confirmar rechazo</span>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
};

export default RejectionModal;
