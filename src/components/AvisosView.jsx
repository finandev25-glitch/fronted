import React, { useContext, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { AuthContext } from "../contexts/AuthContext.jsx";
import { fetchAvisos, desactivarAviso, reenviarAviso } from "../features/avisos/api/avisosApi.js";
import AvisoFormModal from "./AvisoFormModal.jsx";
import { Plus, Bell, Smartphone, MessageCircle, Mail, RefreshCw, Ban, Image as ImageIcon, Pencil, Send, Search } from "lucide-react";

const ROL_LABELS = { vendedor: "Vendedor", finanzas: "Finanzas", admin: "Admin" };
const CANAL_LABELS = { app: "App", whatsapp: "WhatsApp", email: "Email" };
const ESTADO_LABELS = { programado: "Programado", enviado: "Enviado" };

function formatDateTime(isoString) {
  if (!isoString) return "-";
  return new Date(isoString).toLocaleString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const AvisosView = () => {
  const { currentUser } = useContext(AuthContext);
  const [avisos, setAvisos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // null = cerrado, "new" = creando, objeto aviso = editando ese aviso
  const [formTarget, setFormTarget] = useState(null);
  const [reenviandoId, setReenviandoId] = useState(null);

  const [busqueda, setBusqueda] = useState("");
  const [filtroRol, setFiltroRol] = useState("");
  const [filtroCanal, setFiltroCanal] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [soloActivos, setSoloActivos] = useState(false);

  const isAdmin = currentUser?.user_rol === "admin";

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAvisos();
      setAvisos(data);
    } catch (err) {
      setError(err.message || "No se pudieron cargar los avisos.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const avisosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return avisos.filter((aviso) => {
      if (texto && !aviso.titulo.toLowerCase().includes(texto)) return false;
      if (filtroRol && !(aviso.rolesDestino || []).includes(filtroRol)) return false;
      if (filtroCanal === "app" && !aviso.enviarApp) return false;
      if (filtroCanal === "whatsapp" && !aviso.enviarWhatsapp) return false;
      if (filtroCanal === "email" && !aviso.enviarEmail) return false;
      if (filtroEstado && aviso.estado !== filtroEstado) return false;
      if (soloActivos && !aviso.activo) return false;
      return true;
    });
  }, [avisos, busqueda, filtroRol, filtroCanal, filtroEstado, soloActivos]);

  const handleDesactivar = async (id) => {
    if (!window.confirm("¿Desactivar este aviso? Dejará de enviarse.")) return;
    try {
      await desactivarAviso(id);
      load();
    } catch (err) {
      alert(err.message || "No se pudo desactivar el aviso.");
    }
  };

  const handleReenviar = async (aviso) => {
    if (!window.confirm(`¿Reenviar "${aviso.titulo}" ahora?`)) return;
    setReenviandoId(aviso.id);
    try {
      await reenviarAviso(aviso.id);
      load();
    } catch (err) {
      alert(err.message || "No se pudo reenviar el aviso.");
    } finally {
      setReenviandoId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-gray-500 dark:text-gray-400">
        No tienes permisos para ver esta sección.
      </div>
    );
  }

  const selectClass =
    "rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200";

  return (
    <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-0.5 text-xs text-gray-400">
            Configuración <span className="mx-1 text-gray-300">/</span>
            <span className="font-medium text-gray-500 dark:text-gray-400">Avisos</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Avisos</h2>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">
            Comunicados a usuarios de la app, por WhatsApp o email (vía Zavu).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Actualizar</span>
          </button>
          <button
            onClick={() => setFormTarget("new")}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
          >
            <Plus size={14} />
            <span>Nuevo aviso</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por título…"
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
          />
        </div>
        <select value={filtroRol} onChange={(e) => setFiltroRol(e.target.value)} className={selectClass}>
          <option value="">Todos los roles</option>
          {Object.entries(ROL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select value={filtroCanal} onChange={(e) => setFiltroCanal(e.target.value)} className={selectClass}>
          <option value="">Todos los canales</option>
          {Object.entries(CANAL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className={selectClass}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADO_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
          <input type="checkbox" checked={soloActivos} onChange={(e) => setSoloActivos(e.target.checked)} />
          Solo activos
        </label>
        <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
          {avisosFiltrados.length} aviso{avisosFiltrados.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
              <tr>
                {["Título", "Roles", "Canales", "Recurrencia", "Próxima ejecución", "Última ejecución", "Creado por", "Estado", ""].map((h) => (
                  <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
              {avisosFiltrados.map((aviso) => (
                <tr
                  key={aviso.id}
                  className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                    formTarget && formTarget !== "new" && formTarget.id === aviso.id ? "bg-blue-50/70 dark:bg-blue-900/20" : ""
                  }`}
                >
                  <td className="max-w-xs truncate px-4 py-2.5 text-[13px] font-medium text-gray-900 dark:text-gray-100" title={aviso.titulo}>
                    <span className="inline-flex items-center gap-1.5">
                      {aviso.mediaUrl && <ImageIcon size={12} className="text-gray-400 flex-shrink-0" titleAccess="Tiene imagen adjunta" />}
                      {aviso.titulo}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                    {(aviso.rolesDestino || []).map((r) => ROL_LABELS[r] || r).join(", ")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      {aviso.enviarApp && <Smartphone size={14} className="text-blue-500" titleAccess="App" />}
                      {aviso.enviarWhatsapp && <MessageCircle size={14} className="text-emerald-500" titleAccess="WhatsApp" />}
                      {aviso.enviarEmail && <Mail size={14} className="text-amber-500" titleAccess="Email" />}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                    {aviso.esRecurrente ? `Recurrente (${aviso.frecuencia})` : "Única vez"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                    {formatDateTime(aviso.proximaEjecucion)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                    {formatDateTime(aviso.ultimaEjecucion)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                    {aviso.creadoPorNombre || "-"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                      !aviso.activo
                        ? "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
                        : aviso.estado === "enviado"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                    }`}>
                      {!aviso.activo ? "Desactivado" : aviso.estado === "enviado" ? "Enviado" : "Programado"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setFormTarget(aviso)}
                        className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                        title="Editar aviso"
                        aria-label="Editar aviso"
                      >
                        <Pencil size={14} className="text-gray-500 dark:text-gray-300" />
                      </button>
                      {(aviso.estado === "enviado" || aviso.esRecurrente) && (
                        <button
                          onClick={() => handleReenviar(aviso)}
                          disabled={reenviandoId === aviso.id}
                          className="rounded-md p-1.5 transition-colors hover:bg-blue-50 disabled:opacity-50 dark:hover:bg-gray-700"
                          title="Reenviar aviso"
                          aria-label="Reenviar aviso"
                        >
                          <Send size={14} className="text-blue-600 dark:text-blue-400" />
                        </button>
                      )}
                      {aviso.activo && (
                        <button
                          onClick={() => handleDesactivar(aviso.id)}
                          className="rounded-md p-1.5 transition-colors hover:bg-rose-50 dark:hover:bg-gray-700"
                          title="Desactivar aviso"
                          aria-label="Desactivar aviso"
                        >
                          <Ban size={14} className="text-rose-600 dark:text-rose-400" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && avisosFiltrados.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-[13px] text-gray-500 dark:text-gray-400">
                    <div className="flex flex-col items-center gap-2">
                      <Bell size={20} className="text-gray-300" />
                      {avisos.length === 0 ? "No hay avisos creados todavía." : "Ningún aviso coincide con los filtros."}
                    </div>
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-[13px] text-gray-500 dark:text-gray-400">
                    Cargando...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {formTarget && (
          <AvisoFormModal
            onClose={() => setFormTarget(null)}
            onSaved={load}
            avisoExistente={formTarget === "new" ? null : formTarget}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default AvisosView;
