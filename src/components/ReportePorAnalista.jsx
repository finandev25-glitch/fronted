import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { Download, Loader2, RefreshCw, Users, AlertTriangle } from "lucide-react";
import { fetchReporteAnalistas } from "../features/reportes/api/reportesApi.js";
import { toLocalISOString } from "../utils/dateFormatters";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "recharts";

const nombreCorto = (nombre) => {
  const partes = String(nombre || "").trim().split(/\s+/);
  return partes.length > 1 ? `${partes[0]} ${partes[1][0]}.` : partes[0] || "—";
};

const tooltipStyle = {
  backgroundColor: "#fff",
  border: "none",
  borderRadius: "10px",
  boxShadow: "0 10px 30px rgba(0,0,0,0.12)",
  padding: "10px",
  fontSize: "12px",
};

// Reporte por analista de Finanzas: quién confirmó / rechazó, montos, tasa de
// rechazo, motivos más frecuentes y tiempo hasta confirmar.
//
// Fuente: GET /v1/reportes/analistas, que agrega en el servidor por fecha de
// llegada del depósito (días de Lima). Antes se armaba con el listado de
// depósitos, pero ese listado corta en 1.000 filas y no trae fecha de
// confirmación ni motivos, así que el rango y dos gráficos fallaban.
// Tiempo hasta confirmar = fecha de confirmación - fecha de llegada original;
// solo para confirmados (al rechazar, el backend no guarda la hora exacta).

const fmtMonto = (n) =>
  Number(n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtDuracion(min) {
  if (min == null || !Number.isFinite(min)) return "—";
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function primerDiaDelMes(hoyIso) {
  return `${hoyIso.slice(0, 7)}-01`;
}

const ReportePorAnalista = () => {
  const hoy = toLocalISOString(new Date());
  const [desde, setDesde] = useState(() => primerDiaDelMes(hoy));
  const [hasta, setHasta] = useState(hoy);
  const [reporte, setReporte] = useState({ analistas: [], motivosEquipo: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    if (!desde || !hasta) return;
    if (desde > hasta) {
      setError("La fecha 'desde' no puede ser posterior a 'hasta'.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await fetchReporteAnalistas(desde, hasta);
      setReporte({
        analistas: Array.isArray(data?.analistas) ? data.analistas : [],
        motivosEquipo: Array.isArray(data?.motivosEquipo) ? data.motivosEquipo : [],
      });
    } catch (err) {
      setReporte({ analistas: [], motivosEquipo: [] });
      setError(
        err?.status === 404
          ? "El reporte por analista necesita la actualización del backend (endpoint /reportes/analistas)."
          : err.message || "No se pudo cargar el reporte por analista.",
      );
    } finally {
      setLoading(false);
    }
  }, [desde, hasta]);

  // Se recarga solo al cambiar el rango (con una pausa corta para no pedir
  // en cada clic del selector de fecha). "Actualizar" fuerza otra carga.
  useEffect(() => {
    const t = setTimeout(cargar, 400);
    return () => clearTimeout(t);
  }, [cargar]);

  const filas = useMemo(
    () =>
      reporte.analistas.map((a) => {
        const total = (a.confirmados || 0) + (a.rechazados || 0);
        return {
          id: a.usuarioId,
          nombre: a.nombre || "Sin nombre",
          confirmados: a.confirmados || 0,
          rechazados: a.rechazados || 0,
          montoPen: Number(a.montoPen || 0),
          montoUsd: Number(a.montoUsd || 0),
          total,
          tasaRechazo: total ? ((a.rechazados || 0) / total) * 100 : 0,
          tiempoPromedio: a.tiempoPromedioMin ?? null,
          tiempoMediana: a.tiempoMedianaMin ?? null,
          topMotivos: (a.motivos || []).map((m) => [m.motivo, m.veces]),
        };
      }),
    [reporte],
  );

  const totales = useMemo(() => {
    const t = filas.reduce(
      (acc, r) => ({
        confirmados: acc.confirmados + r.confirmados,
        rechazados: acc.rechazados + r.rechazados,
        montoPen: acc.montoPen + r.montoPen,
        montoUsd: acc.montoUsd + r.montoUsd,
        // Promedio del equipo ponderado por confirmados de cada analista.
        sumaTiempos: acc.sumaTiempos + (r.tiempoPromedio != null ? r.tiempoPromedio * r.confirmados : 0),
        pesoTiempos: acc.pesoTiempos + (r.tiempoPromedio != null ? r.confirmados : 0),
      }),
      { confirmados: 0, rechazados: 0, montoPen: 0, montoUsd: 0, sumaTiempos: 0, pesoTiempos: 0 },
    );
    const total = t.confirmados + t.rechazados;
    return {
      ...t,
      total,
      tasaRechazo: total ? (t.rechazados / total) * 100 : 0,
      tiempoPromedio: t.pesoTiempos ? t.sumaTiempos / t.pesoTiempos : null,
      tiempoMediana: null, // no se puede combinar medianas de distintos analistas
    };
  }, [filas]);

  // ── Datos para los gráficos ──────────────────────────────────────────────
  const datosVolumen = useMemo(
    () =>
      filas.map((r) => ({
        analista: nombreCorto(r.nombre),
        nombre: r.nombre,
        Confirmados: r.confirmados,
        Rechazados: r.rechazados,
      })),
    [filas],
  );

  const datosTiempo = useMemo(
    () =>
      filas
        .filter((r) => r.tiempoPromedio != null)
        .map((r) => ({
          analista: nombreCorto(r.nombre),
          nombre: r.nombre,
          Promedio: Math.round(r.tiempoPromedio),
          Mediana: Math.round(r.tiempoMediana ?? 0),
        })),
    [filas],
  );

  const datosTasa = useMemo(
    () =>
      filas
        .filter((r) => r.total > 0)
        .map((r) => ({
          analista: nombreCorto(r.nombre),
          nombre: r.nombre,
          tasa: Number(r.tasaRechazo.toFixed(1)),
        })),
    [filas],
  );

  // Motivos de rechazo de todo el equipo (top 8, ya calculado en el servidor).
  const datosMotivos = useMemo(
    () =>
      reporte.motivosEquipo.map(({ motivo, veces }) => ({
        motivo: motivo.length > 45 ? `${motivo.slice(0, 44)}…` : motivo,
        completo: motivo,
        veces,
      })),
    [reporte],
  );

  const colorTasa = (tasa) => (tasa >= 20 ? "#ef4444" : tasa >= 10 ? "#f59e0b" : "#10b981");

  const exportarExcel = () => {
    const data = filas.map((r) => ({
      Analista: r.nombre,
      Confirmados: r.confirmados,
      Rechazados: r.rechazados,
      Total: r.total,
      "Tasa de rechazo (%)": Number(r.tasaRechazo.toFixed(1)),
      "Monto confirmado S/": Number(r.montoPen.toFixed(2)),
      "Monto confirmado US$": Number(r.montoUsd.toFixed(2)),
      "Tiempo promedio hasta confirmar (min)": r.tiempoPromedio == null ? "" : Math.round(r.tiempoPromedio),
      "Tiempo mediano hasta confirmar (min)": r.tiempoMediana == null ? "" : Math.round(r.tiempoMediana),
      "Motivos de rechazo más frecuentes": r.topMotivos.map(([m, n]) => `${m} (${n})`).join("; "),
    }));
    data.push({
      Analista: "TOTAL",
      Confirmados: totales.confirmados,
      Rechazados: totales.rechazados,
      Total: totales.total,
      "Tasa de rechazo (%)": Number(totales.tasaRechazo.toFixed(1)),
      "Monto confirmado S/": Number(totales.montoPen.toFixed(2)),
      "Monto confirmado US$": Number(totales.montoUsd.toFixed(2)),
      "Tiempo promedio hasta confirmar (min)": totales.tiempoPromedio == null ? "" : Math.round(totales.tiempoPromedio),
      "Tiempo mediano hasta confirmar (min)": totales.tiempoMediana == null ? "" : Math.round(totales.tiempoMediana),
      "Motivos de rechazo más frecuentes": "",
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Por analista");
    XLSX.writeFile(wb, `reporte_por_analista_${desde}_a_${hasta}.xlsx`);
  };

  const th = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400";
  const td = "px-3 py-2 text-sm text-gray-700 dark:text-gray-300 whitespace-nowrap";

  return (
    <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white">
            <Users size={20} className="text-blue-500" />
            Reporte por analista
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Depósitos resueltos por cada analista de Finanzas, registrados en el rango elegido.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-gray-500 dark:text-gray-400">
            Desde
            <input
              type="date"
              value={desde}
              max={hasta}
              onChange={(e) => setDesde(e.target.value)}
              className="mt-0.5 block rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
            />
          </label>
          <label className="text-xs text-gray-500 dark:text-gray-400">
            Hasta
            <input
              type="date"
              value={hasta}
              min={desde}
              max={hoy}
              onChange={(e) => setHasta(e.target.value)}
              className="mt-0.5 block rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
            />
          </label>
          <button
            type="button"
            onClick={cargar}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            Actualizar
          </button>
          <button
            type="button"
            onClick={exportarExcel}
            disabled={loading || filas.length === 0}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Download size={14} />
            Excel
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          <AlertTriangle size={14} />
          {error}
        </div>
      )}

      {!loading && filas.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 1. Volumen por analista */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-gray-700 dark:bg-gray-900/40">
            <h4 className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Depósitos resueltos por analista</h4>
            <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">Confirmados y rechazados en el rango.</p>
            <ResponsiveContainer width="100%" height={Math.max(220, datosVolumen.length * 36)}>
              <BarChart data={datosVolumen} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} horizontal={false} />
                <XAxis type="number" allowDecimals={false} stroke="#9ca3af" style={{ fontSize: "11px" }} />
                <YAxis type="category" dataKey="analista" width={110} stroke="#9ca3af" style={{ fontSize: "11px" }} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(_, p) => p?.[0]?.payload?.nombre || ""}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} iconType="circle" />
                <Bar dataKey="Confirmados" stackId="a" fill="#10b981" />
                <Bar dataKey="Rechazados" stackId="a" fill="#ef4444" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 2. Tasa de rechazo */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-gray-700 dark:bg-gray-900/40">
            <h4 className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Tasa de rechazo</h4>
            <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
              Porcentaje de depósitos rechazados por cada analista (verde &lt; 10 %, ámbar &lt; 20 %, rojo ≥ 20 %).
            </p>
            <ResponsiveContainer width="100%" height={Math.max(220, datosTasa.length * 36)}>
              <BarChart data={datosTasa} layout="vertical" margin={{ top: 0, right: 24, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} horizontal={false} />
                <XAxis type="number" unit="%" stroke="#9ca3af" style={{ fontSize: "11px" }} />
                <YAxis type="category" dataKey="analista" width={110} stroke="#9ca3af" style={{ fontSize: "11px" }} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => [`${v}%`, "Tasa de rechazo"]}
                  labelFormatter={(_, p) => p?.[0]?.payload?.nombre || ""}
                />
                <Bar dataKey="tasa" radius={[0, 4, 4, 0]}>
                  {datosTasa.map((d) => (
                    <Cell key={d.nombre} fill={colorTasa(d.tasa)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* 3. Tiempo hasta confirmar */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-gray-700 dark:bg-gray-900/40">
            <h4 className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Tiempo hasta confirmar (minutos)</h4>
            <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
              Promedio y mediana desde que llegó el depósito hasta que se confirmó.
            </p>
            {datosTiempo.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-400">Sin confirmados con tiempo registrado.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, datosTiempo.length * 36)}>
                <BarChart data={datosTiempo} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} horizontal={false} />
                  <XAxis type="number" stroke="#9ca3af" style={{ fontSize: "11px" }} />
                  <YAxis type="category" dataKey="analista" width={110} stroke="#9ca3af" style={{ fontSize: "11px" }} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v, name) => [fmtDuracion(v), name]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.nombre || ""}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} iconType="circle" />
                  <Bar dataKey="Promedio" fill="#6366f1" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="Mediana" fill="#a5b4fc" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* 4. Motivos de rechazo del equipo */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 dark:border-gray-700 dark:bg-gray-900/40">
            <h4 className="mb-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Motivos de rechazo más frecuentes</h4>
            <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">De todo el equipo en el rango (hasta 8).</p>
            {datosMotivos.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-400">Sin rechazos en el rango.</p>
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(220, datosMotivos.length * 34)}>
                <BarChart data={datosMotivos} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.4} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#9ca3af" style={{ fontSize: "11px" }} />
                  <YAxis type="category" dataKey="motivo" width={190} stroke="#9ca3af" style={{ fontSize: "10px" }} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v) => [v, "Veces"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.completo || ""}
                  />
                  <Bar dataKey="veces" fill="#f97316" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
            <tr>
              <th className={th}>Analista</th>
              <th className={`${th} text-right`}>Confirmados</th>
              <th className={`${th} text-right`}>Rechazados</th>
              <th className={`${th} text-right`}>Tasa rechazo</th>
              <th className={`${th} text-right`}>Monto S/</th>
              <th className={`${th} text-right`}>Monto US$</th>
              <th className={`${th} text-right`}>T. promedio</th>
              <th className={`${th} text-right`}>T. mediano</th>
              <th className={th}>Motivos de rechazo frecuentes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {loading ? (
              <tr>
                <td colSpan={9} className="p-8 text-center">
                  <Loader2 className="inline-block animate-spin text-gray-400" />
                </td>
              </tr>
            ) : filas.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                  No hay depósitos resueltos en ese rango.
                </td>
              </tr>
            ) : (
              <>
                {filas.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/40">
                    <td className={`${td} font-medium text-gray-900 dark:text-gray-100`}>{r.nombre}</td>
                    <td className={`${td} text-right`}>{r.confirmados}</td>
                    <td className={`${td} text-right`}>{r.rechazados}</td>
                    <td className={`${td} text-right`}>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          r.tasaRechazo >= 20
                            ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                            : r.tasaRechazo >= 10
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                        }`}
                      >
                        {r.tasaRechazo.toFixed(1)}%
                      </span>
                    </td>
                    <td className={`${td} text-right`}>S/ {fmtMonto(r.montoPen)}</td>
                    <td className={`${td} text-right`}>$ {fmtMonto(r.montoUsd)}</td>
                    <td className={`${td} text-right`}>{fmtDuracion(r.tiempoPromedio)}</td>
                    <td className={`${td} text-right`}>{fmtDuracion(r.tiempoMediana)}</td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {r.topMotivos.length === 0
                        ? "—"
                        : r.topMotivos.map(([m, n]) => (
                            <div key={m} className="truncate" title={m}>
                              {m} <span className="text-gray-400">({n})</span>
                            </div>
                          ))}
                    </td>
                  </tr>
                ))}
                <tr className="bg-gray-50 font-semibold dark:bg-gray-900/40">
                  <td className={`${td} text-gray-900 dark:text-gray-100`}>Total</td>
                  <td className={`${td} text-right`}>{totales.confirmados}</td>
                  <td className={`${td} text-right`}>{totales.rechazados}</td>
                  <td className={`${td} text-right`}>{totales.tasaRechazo.toFixed(1)}%</td>
                  <td className={`${td} text-right`}>S/ {fmtMonto(totales.montoPen)}</td>
                  <td className={`${td} text-right`}>$ {fmtMonto(totales.montoUsd)}</td>
                  <td className={`${td} text-right`}>{fmtDuracion(totales.tiempoPromedio)}</td>
                  <td className={`${td} text-right`}>{fmtDuracion(totales.tiempoMediana)}</td>
                  <td className="px-3 py-2" />
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">
        Tiempo hasta confirmar: desde que el depósito llegó al sistema hasta que se confirmó (incluye la espera en
        cola). Solo se calcula para confirmados.
      </p>
    </div>
  );
};

export default ReportePorAnalista;
