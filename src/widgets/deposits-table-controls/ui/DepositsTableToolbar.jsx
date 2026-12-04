import React from "react";
import { Calendar, Download, Search, XCircle, Archive } from "lucide-react";

export default function DepositsTableToolbar({
  searchTerm,
  setSearchTerm,
  filterStatus,
  setFilterStatus,
  filterPeriod,
  setFilterPeriod,
  selectedMonth,
  setSelectedMonth,
  specificDate,
  setSpecificDate,
  onFetchDepositsByDate,
  onFetchDepositsByPeriod,
  onSelectedDateChange,
  onSelectDate,
  onExportExcel,
  canExportVouchers = false,
  onOpenExportVouchers,
  statusCounts = {},
}) {
  // Pestañas de estado con conteo (maqueta). Valores == deposit.estado tal
  // cual lo manda el backend (Deposito.cs): "recibido" | "procesado" |
  // "confirmado" | "rechazado". "en_validacion" es una columna DERIVADA del
  // Kanban, no un estado propio, por eso va junto con "Pendiente".
  const STATUS_TABS = [
    { value: "all", label: "Todos" },
    { value: "recibido", label: "Recibido" },
    { value: "procesado", label: "Pendiente / En validación" },
    { value: "confirmado", label: "Confirmado" },
    { value: "rechazado", label: "Rechazado" },
  ].filter((tab) => tab.value !== "recibido" || filterStatus === "recibido" || (statusCounts.recibido || 0) > 0);

  const inputCls =
    "rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:focus:ring-blue-400";

  return (
    <div className="mb-4 flex shrink-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Depósitos</h2>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {(statusCounts.all || 0).toLocaleString("es-ES")} depósito{statusCounts.all === 1 ? "" : "s"} en la vista
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canExportVouchers && (
            <button
              onClick={onOpenExportVouchers}
              className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              <Archive size={14} />
              <span>Respaldo de vouchers</span>
            </button>
          )}
          <button
            onClick={onExportExcel}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-green-700"
          >
            <Download size={14} />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex items-center">
          <Calendar size={13} className="pointer-events-none absolute left-3 text-gray-400" />
          <select
            value={filterPeriod}
            onChange={(event) => setFilterPeriod(event.target.value)}
            className={`${inputCls} pl-8`}
          >
            <option value="all">Todo el tiempo</option>
            <option value="today">Hoy</option>
            <option value="week">Esta Semana</option>
            <option value="month">Seleccionar Mes</option>
          </select>
        </div>

        {filterPeriod === "month" && (
          <input
            type="month"
            value={selectedMonth}
            onChange={(event) => setSelectedMonth(event.target.value)}
            className={inputCls}
          />
        )}

        <div className="flex items-center gap-1">
          <input
            type="date"
            value={specificDate}
            onChange={(event) => {
              const newDate = event.target.value;
              setSpecificDate(newDate);

              if (onSelectDate) {
                onSelectDate(newDate || null);
              } else {
                if (newDate && onFetchDepositsByDate) {
                  onFetchDepositsByDate(newDate);
                }
                if (newDate && onSelectedDateChange) {
                  onSelectedDateChange(newDate);
                }
              }

              if (newDate) {
                setFilterPeriod("all");
              }
            }}
            className={inputCls}
            placeholder="Fecha específica"
          />
          {specificDate && (
            <button
              onClick={() => {
                setSpecificDate("");
                setFilterPeriod("all");
                if (onSelectDate) {
                  onSelectDate(null);
                } else if (onFetchDepositsByPeriod) {
                  onFetchDepositsByPeriod("all");
                }
                if (!onSelectDate && onSelectedDateChange) {
                  onSelectedDateChange(null);
                }
              }}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              title="Limpiar fecha"
            >
              <XCircle size={16} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
          {STATUS_TABS.map((tab) => {
            const active = filterStatus === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setFilterStatus(tab.value)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? "bg-white font-semibold text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {tab.label}
                <span className="text-[11px] font-semibold text-gray-400">
                  {(statusCounts[tab.value] || 0).toLocaleString("es-ES")}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative ml-auto w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar en todas las columnas..."
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className={`${inputCls} w-full pl-9`}
          />
        </div>
      </div>
    </div>
  );
}
