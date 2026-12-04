import React, { useContext, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { AuthContext } from "../contexts/AuthContext.jsx";
import {
  fetchRegularizacionesHistorial,
  financeRegularizeImage,
  getRegularizacionImagenAnteriorUrl,
  getRegularizacionImagenNuevaUrl,
  getDepositVoucherUrl,
} from "../features/deposits/api/depositsApi.js";
import RegularizeImageModal from "../features/deposits/components/RegularizeImageModal.jsx";
import { useToast } from "./ToastProvider.jsx";
import VoucherModal from "./VoucherModal.jsx";
import { toLocalISOString } from "../utils/dateFormatters";
import { Download, Search, RefreshCw, Image as ImageIcon, UploadCloud, ChevronLeft, ChevronRight } from "lucide-react";

// Antes la vista traía TODO el historial en la primera carga y la tabla
// crecía sin tope día a día. Ahora arranca con los últimos DEFAULT_DIAS días
// y pagina de a PAGE_SIZE filas en el cliente. Los "Pendiente" (marcado) se
// muestran SIEMPRE, sin importar el rango de fechas, porque son los que
// todavía requieren acción -- un pendiente de hace 3 semanas no debe
// esconderse solo por ser viejo.
const DEFAULT_DIAS = 7;
const PAGE_SIZE = 25;

// "YYYY-MM-DD" en huso Lima de hace `dias` días (incluye hoy como día 1).
function limaDateDaysAgo(dias) {
  const hoy = toLocalISOString(new Date());
  const [y, m, d] = hoy.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - (dias - 1));
  return dt.toISOString().slice(0, 10);
}

const RANGOS_RAPIDOS = [
  { key: "7", label: "7 días", dias: 7 },
  { key: "30", label: "30 días", dias: 30 },
  { key: "todo", label: "Todo", dias: null },
];

const ACCION_LABELS = {
  marcado: "Pendiente",
  resuelto: "Resuelto",
  desmarcado: "Desmarcado",
};

const ACCION_STYLES = {
  marcado: "bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-300",
  resuelto: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300",
  desmarcado: "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300",
};

// "Fecha" (createdAt) es un timestamp completo con offset -- toLocaleString
// ya convierte al huso del navegador correctamente, solo se le quitan las
// opciones de hora/minuto para mostrar nada más el día.
function formatDateTime(isoString) {
  if (!isoString) return "-";
  return new Date(isoString).toLocaleString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

// Fecha del depósito (DateOnly del backend, "yyyy-MM-dd") -- sin componente
// de hora, se formatea a mano en vez de con new Date() para no arrastrar
// problemas de huso horario (new Date("2026-09-18") se interpreta en UTC y
// puede mostrar el día anterior según la zona del navegador).
function formatDateOnly(isoString) {
  if (!isoString) return "-";
  try {
    const [year, month, day] = isoString.split("T")[0].split("-");
    return `${day}/${month}/${year}`;
  } catch {
    return "-";
  }
}

function formatMonto(monto) {
  const value = Number(monto);
  if (!Number.isFinite(value)) return "-";
  return value.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const RegularizacionesHistorialView = ({ empresas = [] }) => {
  const { currentUser } = useContext(AuthContext);
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterAccion, setFilterAccion] = useState("all");
  const [filterEmpresa, setFilterEmpresa] = useState("all");
  const [desde, setDesde] = useState(() => limaDateDaysAgo(DEFAULT_DIAS));
  const [hasta, setHasta] = useState(() => toLocalISOString(new Date()));
  const [page, setPage] = useState(1);
  const [zoomImage, setZoomImage] = useState(null);
  const [uploadRow, setUploadRow] = useState(null);

  const userRol = currentUser?.user_rol || "";
  const canView = userRol === "finanzas" || userRol === "admin";

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const empresaParam = filterEmpresa !== "all" ? { empresaId: filterEmpresa } : {};
      const hayRango = Boolean(desde || hasta);

      // FIX: antes se armaba acá `${desde}T00:00:00.000Z` / `${hasta}T23:59:59.999Z`,
      // tratando las 00:00/23:59 de Lima como si ya fueran UTC -- "hasta"
      // terminaba cortando a las 18:59:59 hora Lima, no 23:59:59, y se
      // perdían regularizaciones de la noche. fetchRegularizacionesHistorial
      // ahora hace la conversión correcta (huso America/Lima) internamente,
      // así que acá solo se manda la fecha plana "YYYY-MM-DD".
      const requests = [];

      // 1) Lo del rango de fechas (salvo que se haya pedido solo "Pendiente",
      //    que se resuelve abajo sin fechas).
      if (filterAccion !== "marcado") {
        const params = { ...empresaParam };
        if (desde) params.desde = desde;
        if (hasta) params.hasta = hasta;
        if (filterAccion !== "all") params.accion = filterAccion;
        requests.push(fetchRegularizacionesHistorial(params));
      }

      // 2) Pendientes siempre, sin importar fechas (ver comentario arriba).
      //    Si no hay rango, el pedido (1) ya los trae y no hace falta repetir.
      if (filterAccion === "marcado" || (filterAccion === "all" && hayRango)) {
        requests.push(fetchRegularizacionesHistorial({ ...empresaParam, accion: "marcado" }));
      }

      const results = await Promise.all(requests);
      const byId = new Map();
      results.flat().forEach((row) => byId.set(row.id, row));
      // Pendientes primero (son los que requieren acción), luego por fecha.
      const merged = [...byId.values()].sort((a, b) => {
        const pa = a.accion === "marcado" ? 0 : 1;
        const pb = b.accion === "marcado" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      setRows(merged);
    } catch (err) {
      setError(err.message || "No se pudo cargar el historial.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!canView) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, desde, hasta, filterAccion, filterEmpresa]);

  // Sube la imagen nueva directo desde esta vista (antes solo se podía desde
  // Tabla). Solo se ofrece el botón para filas en estado "marcado" -- el
  // backend exige que el depósito esté pendienteRegularizar, y esta vista ya
  // solo lo habilita en ese caso, así que siempre va a funcionar.
  const handleSubmitRegularizeImage = async (imagenBase64) => {
    if (!uploadRow) return;
    try {
      await financeRegularizeImage(uploadRow.depositoId, imagenBase64);
      toast.success("Voucher actualizado correctamente.");
      setUploadRow(null);
      await load();
    } catch (err) {
      toast.error(`No se pudo cargar la imagen: ${err.message}`);
    }
  };

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return rows;
    // Búsqueda del monto sin la coma de millar: el usuario escribe "1639" y
    // debe encontrar "S/ 1,639.00" -- se comparan solo dígitos (y el punto
    // decimal) de ambos lados, así "1639" matchea aunque el monto real tenga
    // decimales (1639.00) o el usuario también escriba el punto.
    const termDigits = term.replace(/[^0-9.]/g, "");
    return rows.filter((row) => {
      const numero = String(row.numeroOperacion || "").toLowerCase();
      const cliente = String(row.cliente || "").toLowerCase();
      const usuario = String(row.usuarioNombre || "").toLowerCase();
      const sucursal = String(row.sucursalNombre || "").toLowerCase();
      const montoDigits = String(row.monto ?? "").replace(/[^0-9.]/g, "");
      return (
        numero.includes(term) ||
        cliente.includes(term) ||
        usuario.includes(term) ||
        sucursal.includes(term) ||
        (termDigits && montoDigits.includes(termDigits))
      );
    });
  }, [rows, searchTerm]);

  // Paginación en el cliente. Cualquier cambio de filtros o búsqueda vuelve a
  // la página 1 para no quedar en una página que ya no existe.
  useEffect(() => {
    setPage(1);
  }, [searchTerm, filterAccion, filterEmpresa, desde, hasta]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredRows, currentPage]
  );
  const rangeStart = filteredRows.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, filteredRows.length);

  const rangoActivo = (() => {
    if (!desde && !hasta) return "todo";
    const hoy = toLocalISOString(new Date());
    const match = RANGOS_RAPIDOS.find((r) => r.dias && desde === limaDateDaysAgo(r.dias) && hasta === hoy);
    return match ? match.key : null;
  })();

  const aplicarRango = (rango) => {
    if (!rango.dias) {
      setDesde("");
      setHasta("");
      return;
    }
    setDesde(limaDateDaysAgo(rango.dias));
    setHasta(toLocalISOString(new Date()));
  };

  const handleExportExcel = () => {
    const dataToExport = filteredRows.map((row) => ({
      Fecha: formatDateTime(row.createdAt),
      "Fecha Depósito": formatDateOnly(row.fechaDeposito),
      "Nro. Operación": row.numeroOperacion || "",
      Cliente: row.cliente || "",
      Empresa: row.empresaNombre || "",
      Sucursal: row.sucursalNombre || "",
      Monto: formatMonto(row.monto),
      Moneda: row.moneda || "",
      Anexo: row.anexo || "",
      Estado: ACCION_LABELS[row.accion] || row.accion || "",
      Usuario: row.usuarioNombre || "",
      Motivo: row.motivo || "",
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Regularizaciones");
    XLSX.writeFile(workbook, "historial_regularizaciones.xlsx");
  };

  if (!canView) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-gray-500 dark:text-gray-400">
        No tienes permisos para ver esta sección.
      </div>
    );
  }

  // Indicadores (maqueta): sobre lo cargado en pantalla.
  const kpis = useMemo(() => {
    let pendientes = 0;
    let resueltos = 0;
    let montoPen = 0;
    let montoUsd = 0;
    for (const r of filteredRows) {
      if (r.accion === "marcado") pendientes += 1;
      if (r.accion === "resuelto") {
        resueltos += 1;
        if (r.moneda === "USD") montoUsd += Number(r.monto) || 0;
        else montoPen += Number(r.monto) || 0;
      }
    }
    return { pendientes, resueltos, montoPen, montoUsd };
  }, [filteredRows]);

  const ACCION_TABS = [
    { value: "all", label: "Todos" },
    { value: "marcado", label: "Pendiente" },
    { value: "resuelto", label: "Resuelto" },
    { value: "desmarcado", label: "Desmarcado" },
  ];
  const inputCls =
    "rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:focus:ring-blue-400";
  const th = "px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400";
  const td = "px-4 py-3 align-middle text-[13px] text-gray-700 dark:text-gray-300";
  const voucherBtn =
    "flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors";

  return (
    <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">
            Historial de regularizaciones
          </h2>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            Vouchers reemplazados después de confirmar. Un registro por depósito.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={inputCls} title="Desde" />
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={inputCls} title="Hasta" />
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Actualizar</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-emerald-700"
          >
            <Download size={14} />
            <span>Exportar Excel</span>
          </button>
        </div>
      </div>

      {/* Indicadores */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">Resueltos</p>
          <p className="mt-0.5 text-xl font-semibold text-emerald-700 dark:text-emerald-400">{kpis.resueltos}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">Pendientes de voucher</p>
          <p className="mt-0.5 text-xl font-semibold text-purple-700 dark:text-purple-300">{kpis.pendientes}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-xs text-gray-500 dark:text-gray-400">Monto regularizado</p>
          <p className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
            S/ {formatMonto(kpis.montoPen)}
            {kpis.montoUsd > 0 && (
              <span className="ml-2 text-base text-emerald-700 dark:text-emerald-400">$ {formatMonto(kpis.montoUsd)}</span>
            )}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
          {ACCION_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilterAccion(tab.value)}
              className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                filterAccion === tab.value
                  ? "bg-white font-semibold text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white"
                  : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select value={filterEmpresa} onChange={(e) => setFilterEmpresa(e.target.value)} className={inputCls}>
          <option value="all">Todas las empresas</option>
          {empresas.map((empresa) => (
            <option key={empresa.id} value={empresa.id}>
              {empresa.nombre}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 text-xs">
          {RANGOS_RAPIDOS.map((rango) => (
            <button
              key={rango.key}
              type="button"
              onClick={() => aplicarRango(rango)}
              className={`rounded-full border px-2.5 py-1 font-medium transition-colors ${
                rangoActivo === rango.key
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-gray-300 bg-white text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300"
              }`}
            >
              {rango.label}
            </button>
          ))}
        </div>

        <div className="relative ml-auto w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar operación, cliente, sucursal, usuario o monto…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className={`${inputCls} w-full pl-9`}
          />
        </div>
      </div>
      {(filterAccion === "all" || filterAccion === "marcado") && (desde || hasta) && (
        <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
          Los <span className="font-semibold text-purple-700 dark:text-purple-300">pendientes</span> se muestran siempre, sin importar la fecha.
        </p>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
              <tr>
                <th className={th}>Fecha</th>
                <th className={th}>Depósito</th>
                <th className={th}>Cliente / Empresa</th>
                <th className={th}>Sucursal</th>
                <th className={`${th} pr-8 text-right`}>Monto</th>
                <th className={th}>Estado</th>
                <th className={th}>Usuario</th>
                <th className={th}>Vouchers</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/70">
              {pageRows.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-900/40">
                  <td className={`${td} whitespace-nowrap`}>{formatDateTime(row.createdAt)}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <div className="font-medium text-gray-900 dark:text-gray-100">Op. {row.numeroOperacion || "-"}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {formatDateOnly(row.fechaDeposito)}
                      {row.anexo ? ` · ${row.anexo}` : ""}
                    </div>
                  </td>
                  <td className={td}>
                    <div className="text-gray-900 dark:text-gray-100">{row.cliente || "-"}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{row.empresaNombre || "-"}</div>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{row.sucursalNombre || "-"}</td>
                  <td className={`${td} whitespace-nowrap pr-8 text-right`}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                        {formatMonto(row.monto)}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-px text-[10px] font-bold ${
                          row.moneda === "USD"
                            ? "border-emerald-300 bg-emerald-100 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                            : "border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                        }`}
                      >
                        {row.moneda === "USD" ? "USD" : "S/"}
                      </span>
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${ACCION_STYLES[row.accion] || ACCION_STYLES.desmarcado}`}>
                      {ACCION_LABELS[row.accion] || row.accion}
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{row.usuarioNombre || "-"}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    {row.imagenAnterior && row.imagenNueva ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            setZoomImage({
                              url: getRegularizacionImagenAnteriorUrl(row.id),
                              isPdf: (row.imagenAnterior || "").toLowerCase().endsWith(".pdf"),
                            })
                          }
                          className={`${voucherBtn} border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800`}
                          title="Ver voucher anterior"
                        >
                          <ImageIcon size={11} />
                          Anterior
                        </button>
                        <button
                          onClick={() =>
                            setZoomImage({
                              url: getRegularizacionImagenNuevaUrl(row.id),
                              isPdf: (row.imagenNueva || "").toLowerCase().endsWith(".pdf"),
                            })
                          }
                          className={`${voucherBtn} border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-900/30`}
                          title="Ver voucher nuevo"
                        >
                          <ImageIcon size={11} />
                          Nuevo
                        </button>
                      </div>
                    ) : row.depositoId ? (
                      // Pendientes (y desmarcados): todavía no hay "nuevo", se
                      // muestra el voucher que el depósito tiene hoy.
                      <button
                        onClick={() =>
                          setZoomImage({
                            url: getDepositVoucherUrl(row.depositoId),
                            isPdf: false, // tipo desconocido: VoucherModal cae a PDF si la imagen no carga
                          })
                        }
                        className={`${voucherBtn} border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800`}
                        title="Ver voucher actual"
                      >
                        <ImageIcon size={11} />
                        Actual
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">-</span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {row.accion === "marcado" && (
                      <button
                        onClick={() => setUploadRow(row)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-purple-200 bg-purple-50 px-2.5 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-900/30 dark:text-purple-300"
                        title="Cargar voucher nuevo"
                      >
                        <UploadCloud size={12} />
                        Subir voucher
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                    No hay registros para los filtros seleccionados.
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                    Cargando...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {filteredRows.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-gray-200 px-4 py-3 text-[13px] text-gray-500 sm:flex-row sm:items-center sm:justify-between dark:border-gray-700 dark:text-gray-400">
            <span>
              Mostrando <span className="font-medium text-gray-900 dark:text-gray-200">{rangeStart}–{rangeEnd}</span> de{" "}
              <span className="font-medium text-gray-900 dark:text-gray-200">{filteredRows.length}</span> registros
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800"
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <span className="px-1">
                Página {currentPage} de {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-800"
              >
                Siguiente <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {zoomImage && (
        <VoucherModal
          imageUrl={zoomImage.url}
          isPdf={zoomImage.isPdf}
          onClose={() => setZoomImage(null)}
        />
      )}

      {uploadRow && (
        <RegularizeImageModal
          deposit={{ numero_operacion_banco: uploadRow.numeroOperacion }}
          onClose={() => setUploadRow(null)}
          onSubmit={handleSubmitRegularizeImage}
        />
      )}
    </div>
  );
};

export default RegularizacionesHistorialView;
