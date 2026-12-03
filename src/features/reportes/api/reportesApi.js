import { apiGet } from "../../../services/backendApi.js";

// ---------------------------------------------------------------------------
// Reportes — dominio en Confirmo.Api (ver Endpoints/ReportesEndpoints.cs).
// Solo finanzas/admin pueden verlos.
// ---------------------------------------------------------------------------

const REPORTES_BASE = "/v1/reportes";

export async function fetchReportesSummary(period) {
  return apiGet(`${REPORTES_BASE}/summary?period=${encodeURIComponent(period)}`);
}

// Reporte por analista, agregado en el servidor (sin el tope de 1.000 filas
// del listado de depósitos). desde/hasta en "aaaa-mm-dd" (días de Lima).
export async function fetchReporteAnalistas(desde, hasta) {
  const qs = new URLSearchParams({ desde, hasta }).toString();
  return apiGet(`${REPORTES_BASE}/analistas?${qs}`);
}

export async function fetchReportesTendencia(trendPeriod) {
  return apiGet(`${REPORTES_BASE}/tendencia?trendPeriod=${encodeURIComponent(trendPeriod)}`);
}
