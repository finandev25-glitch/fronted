import React from "react";

import { getBankBadgeClassName } from "../../../utils/bankColors.js";

// Píldora de moneda: mismos colores que el Kanban (S/ azul, USD verde).
const monedaBadge = (moneda) => {
  const m = String(moneda || "").toUpperCase();
  if (m === "USD") {
    return {
      label: "USD",
      className:
        "border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    };
  }
  return {
    label: "S/",
    className:
      "border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  };
};

// Estado con los colores de las columnas del Kanban.
const estadoInfo = (estado) => {
  switch (estado) {
    case "confirmado":
    case "validado":
      return { label: "Confirmado", chip: "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300", dot: "bg-green-500" };
    case "rechazado":
      return { label: "Rechazado", chip: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300", dot: "bg-red-500" };
    case "en_validacion":
      return { label: "En validación", chip: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300", dot: "bg-blue-500" };
    default:
      return { label: "Pendiente", chip: "bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300", dot: "bg-orange-500" };
  }
};

const getInitials = (name) =>
  String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();

export default function DepositsTable({
  filteredDeposits,
  formatDate,
  formatDateTime,
  getStatusBadge,
  onEditDeposit,
  onViewVoucher,
  // Se conservan en la firma para no romper el llamado desde TablePage.
  canRegularize = false,
  onMarkRegularize,
  onUnmarkRegularize,
  onOpenRegularizeUpload,
}) {
  const th = "px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400";
  const td = "px-4 py-3 align-middle text-[13px]";

  return (
    <div className="flex-1 min-h-0 overflow-auto rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <table className="w-full">
          <thead className="sticky top-0 z-10 border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900">
            <tr>
              <th className={th}>Solicitante</th>
              <th className={th}>Recibido</th>
              <th className={th}>Depósito</th>
              <th className={`${th} pr-8 text-right`}>Importe</th>
              <th className={th}>Validado por</th>
              <th className={th}>Cliente</th>
              <th className={th}>Estado</th>
              <th className={`${th} text-right`}>Voucher</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700/70">
            {filteredDeposits.map((deposit) => {
              const est = estadoInfo(deposit.estado);
              const mb = monedaBadge(deposit.moneda);
              const validador = deposit.validado_por_usuario?.nombre;
              return (
                <tr key={deposit.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/40">
                  {/* Solicitante */}
                  <td className={td}>
                    <div className="flex flex-col leading-tight">
                      <span className="font-medium text-gray-900 dark:text-gray-100">
                        {deposit.trabajador?.nombre || "-"}
                      </span>
                      <span className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {[deposit.sucursal?.nombre, deposit.empresa?.nombre].filter(Boolean).join(" · ") || "-"}
                      </span>
                    </div>
                  </td>

                  {/* Recibido */}
                  <td className={`${td} whitespace-nowrap text-gray-700 dark:text-gray-300`}>
                    {formatDateTime(deposit.fecha_registro)}
                  </td>

                  {/* Depósito: banco + anexo, fecha · operación */}
                  <td className={td}>
                    <div className="flex flex-col gap-1 leading-tight">
                      <span className="flex items-center gap-1.5">
                        {deposit.banco?.abreviatura && (
                          <span className={`rounded border px-1.5 py-px text-[11px] font-semibold ${getBankBadgeClassName(deposit.banco)}`}>
                            {deposit.banco.abreviatura}
                          </span>
                        )}
                        <span className="text-xs text-gray-500 dark:text-gray-400">{deposit.anexo || "-"}</span>
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {formatDate(deposit.fecha_deposito)} · Op. {deposit.numero_operacion || deposit.numero_operacion_banco || "-"}
                      </span>
                    </div>
                  </td>

                  {/* Importe */}
                  <td className={`${td} pr-8 text-right`}>
                    <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                        {(deposit.monto || 0).toLocaleString("es-ES", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                      <span className={`rounded border px-1.5 py-px text-[10px] font-bold ${mb.className}`}>{mb.label}</span>
                    </div>
                  </td>

                  {/* Validado por */}
                  <td className={td}>
                    {validador ? (
                      <span
                        className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                        title={validador}
                      >
                        {getInitials(validador)}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>

                  {/* Cliente */}
                  <td className={`${td} max-w-[220px] truncate text-gray-700 dark:text-gray-300`} title={deposit.cliente || ""}>
                    {deposit.cliente || "-"}
                  </td>

                  {/* Estado */}
                  <td className={td}>
                    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${est.chip}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${est.dot}`} />
                      {est.label}
                    </span>
                  </td>

                  {/* Voucher */}
                  <td className={`${td} text-right`}>
                    <button
                      type="button"
                      onClick={() =>
                        onEditDeposit
                          ? onEditDeposit(deposit)
                          : onViewVoucher?.(deposit.imagen_voucher)
                      }
                      className="whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
                    >
                      Ver voucher
                    </button>
                  </td>
                </tr>
              );
            })}

            {filteredDeposits.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                  No hay depósitos para mostrar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
    </div>
  );
}
