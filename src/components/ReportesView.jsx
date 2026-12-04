import React, { useState, useEffect, useContext, useCallback } from 'react';
import { AuthContext } from '../contexts/AuthContext.jsx';
import {
  Download,
  BarChart3,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { fetchReportesSummary, fetchReportesTendencia } from '../features/reportes/api/reportesApi.js';
import ReportePorAnalista from './ReportePorAnalista.jsx';

const ReportesView = () => {
  const { currentUser } = useContext(AuthContext);
  const [summary, setSummary] = useState([]);
  const [tendencia, setTendencia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('mes');
  const [selectedTrendPeriod, setSelectedTrendPeriod] = useState('semana');

  const isAuthenticated = !!currentUser;

  // Función para exportar a PDF capturando toda la página
  const handleExportPDF = async () => {
    try {
      const reportContainer = document.querySelector('.p-6.bg-gray-50');

      if (!reportContainer) {
        alert('No se pudo encontrar el contenido para exportar');
        return;
      }

      const canvas = await html2canvas(reportContainer, {
        scale: 2,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true,
        allowTaint: true
      });

      const imgData = canvas.toDataURL('image/png');

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * pageWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`Reporte_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      console.error('Error al exportar PDF:', err);
      alert('Hubo un error al generar el PDF. Por favor, intenta nuevamente.');
    }
  };

  const fetchReports = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [summaryData, tendenciaData] = await Promise.all([
        fetchReportesSummary(selectedPeriod),
        fetchReportesTendencia(selectedTrendPeriod)
      ]);

      setSummary(Array.isArray(summaryData?.summary) ? summaryData.summary : []);
      setTendencia(Array.isArray(tendenciaData?.tendencia) ? tendenciaData.tendencia : []);
    } catch (err) {
      console.error('Error al cargar reportes:', err);
      setError(err.message || 'No se pudieron cargar los reportes.');
      setSummary([]);
      setTendencia([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, selectedPeriod, selectedTrendPeriod]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <BarChart3 size={48} className="mx-auto mb-4 text-gray-400" />
          <p className="text-gray-500 dark:text-gray-400">
            Inicia sesión para ver los reportes.
          </p>
        </div>
      </div>
    );
  }

  const usdData = summary.find((s) => s.moneda === 'USD');
  const penData = summary.find((s) => s.moneda === 'PEN');
  const cantidadTotal = summary.reduce((sum, s) => sum + (s.cantidadDepositos || 0), 0);
  const validadosTotal = summary.reduce((sum, s) => sum + (s.depositosValidados || 0), 0);
  const percentageValidated = cantidadTotal > 0 ? ((validadosTotal / cantidadTotal) * 100).toFixed(1) : '0.0';

  const totalConfirmados = tendencia.reduce((sum, item) => sum + (item.confirmados || 0), 0);
  const totalRechazados = tendencia.reduce((sum, item) => sum + (item.rechazados || 0), 0);
  const totalTendencia = totalConfirmados + totalRechazados;
  const tasaAprobacion = totalTendencia > 0 ? ((totalConfirmados / totalTendencia) * 100).toFixed(0) : '0';

  const fmt = (n) =>
    Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const PERIOD_TABS = [
    { value: 'hoy', label: 'Hoy' },
    { value: 'semana', label: 'Semana' },
    { value: 'mes', label: 'Mes' },
  ];
  const TREND_TABS = [
    { value: 'semana', label: '7 días' },
    { value: 'mes', label: '30 días' },
    { value: 'año', label: 'Año' },
  ];
  const Segmented = ({ options, value, onChange }) => (
    <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${
            value === opt.value
              ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
              : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="p-6 bg-gray-50 dark:bg-gray-900 min-h-screen">
      {/* Header: título + periodo + exportar (maqueta) */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">Reportes</h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            Dashboard financiero y estadísticas de depósitos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented options={PERIOD_TABS} value={selectedPeriod} onChange={setSelectedPeriod} />
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-green-700"
          >
            <Download size={15} />
            <span>Exportar PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-96">
          <Loader2 className="animate-spin text-blue-500" size={48} />
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[13px] text-gray-500 dark:text-gray-400">Total en soles</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">S/ {fmt(penData?.totalDepositos)}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">PEN · periodo seleccionado</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[13px] text-gray-500 dark:text-gray-400">Total en dólares</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">$ {fmt(usdData?.totalDepositos)}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">USD · periodo seleccionado</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[13px] text-gray-500 dark:text-gray-400">Depósitos</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{cantidadTotal.toLocaleString()}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Recibidos en el periodo</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-800">
              <p className="text-[13px] text-gray-500 dark:text-gray-400">Validados</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{percentageValidated}%</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{validadosTotal.toLocaleString()} de {cantidadTotal.toLocaleString()} depósitos</p>
            </div>
          </div>

          {/* Tendencia diaria */}
          <div className="mb-5 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white">Tendencia diaria</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">Validados y rechazados por día</p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-4 text-[13px]">
                  <span className="text-gray-500 dark:text-gray-400">
                    Validados <span className="font-semibold text-green-700 dark:text-green-400">{totalConfirmados}</span>
                  </span>
                  <span className="text-gray-500 dark:text-gray-400">
                    Rechazados <span className="font-semibold text-red-600 dark:text-red-400">{totalRechazados}</span>
                  </span>
                  <span className="text-gray-500 dark:text-gray-400">
                    Aprobación <span className="font-semibold text-gray-900 dark:text-white">{tasaAprobacion}%</span>
                  </span>
                </div>
                <Segmented options={TREND_TABS} value={selectedTrendPeriod} onChange={setSelectedTrendPeriod} />
              </div>
            </div>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={tendencia} margin={{ top: 5, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e7eb" strokeDasharray="3 3" opacity={0.6} />
                <XAxis dataKey="dia" stroke="#9ca3af" style={{ fontSize: '12px' }} tickLine={false} axisLine={false} />
                <YAxis stroke="#9ca3af" style={{ fontSize: '12px' }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ stroke: '#cbd5e1', strokeDasharray: '3 3' }}
                  contentStyle={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 10px' }}
                  itemStyle={{ color: '#1f2937', fontSize: '13px' }}
                  labelStyle={{ color: '#6b7280', marginBottom: '2px' }}
                />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                {/* Líneas continuas (sin puntos salvo al pasar el mouse). */}
                <Line type="monotone" dataKey="confirmados" name="Validados" stroke="#10b981" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey="rechazados" name="Rechazados" stroke="#ef4444" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Reporte por analista de Finanzas (rango propio, exporta a Excel) */}
          <ReportePorAnalista />
        </>
      )}
    </div>
  );
};

export default ReportesView;
