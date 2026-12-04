import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Building2, Search, Users, Phone, Loader2, ChevronRight, X } from 'lucide-react';
import { fetchPersonal } from '../features/deposits/api/depositsApi.js';

// Vista "Sucursales" (solo lectura): muestra el personal AGRUPADO POR SUCURSAL,
// al estilo del módulo Trabajadores pero organizado por sucursal. No incluye
// acciones (cambiar estado, editar ni eliminar) ni el panel de baja actividad.
// Conserva la firma de props anterior para no romper AppRoutes, aunque solo usa
// `sucursales` y `empresas`.
const SucursalesView = ({ sucursales = [], empresas = [] }) => {
  const [personal, setPersonal] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [filterEmpresa, setFilterEmpresa] = useState('all');
  // En vez de expandir el personal en línea dentro de la grilla (lo que
  // desarmaba el layout cuando una sucursal tenía muchos trabajadores), se
  // abre en una ventana flotante (modal) centrada sobre el contenido.
  const [openSucursalId, setOpenSucursalId] = useState(null);

  const openSucursal = useCallback((id) => setOpenSucursalId(id), []);
  const closeSucursal = useCallback(() => setOpenSucursalId(null), []);

  // Cierra la ventana flotante con Escape.
  useEffect(() => {
    if (!openSucursalId) return undefined;
    const handler = (e) => {
      if (e.key === 'Escape') closeSucursal();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [openSucursalId, closeSucursal]);

  const loadPersonal = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchPersonal();
      setPersonal(data || []);
    } catch (err) {
      setLoadError(err.message || 'No se pudo cargar el personal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPersonal();
  }, [loadPersonal]);

  // Personal agrupado por sucursal_id, respetando el filtro de empresa.
  const workersBySucursal = useMemo(() => {
    const map = new Map();
    for (const p of personal) {
      if (filterEmpresa !== 'all' && p.empresa_id !== filterEmpresa) continue;
      const key = p.sucursal_id || '__none__';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    // Orden alfabético del personal dentro de cada sucursal.
    for (const list of map.values()) {
      list.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || '')));
    }
    return map;
  }, [personal, filterEmpresa]);

  // Grupos finales a mostrar (aplicando búsqueda por sucursal / trabajador).
  const groups = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const result = [];

    const orderedSucursales = [...sucursales].sort((a, b) =>
      String(a.nombre || '').localeCompare(String(b.nombre || '')),
    );

    for (const sucursal of orderedSucursales) {
      const workers = workersBySucursal.get(sucursal.id) || [];
      const sucursalMatches = !term || String(sucursal.nombre || '').toLowerCase().includes(term);
      const matchedWorkers = sucursalMatches
        ? workers
        : workers.filter(
            (w) =>
              String(w.nombre || '').toLowerCase().includes(term) ||
              String(w.telefono_origen || '').toLowerCase().includes(term),
          );

      if (term) {
        // Con búsqueda: solo grupos que calcen (por nombre de sucursal o de trabajador).
        if (!sucursalMatches && matchedWorkers.length === 0) continue;
      } else if (filterEmpresa !== 'all' && workers.length === 0) {
        // Con filtro de empresa (sin búsqueda): ocultar sucursales sin personal de esa empresa.
        continue;
      }

      result.push({ sucursal, workers: matchedWorkers });
    }

    // Grupo "Sin asignar" para personal sin sucursal.
    const noneWorkers = workersBySucursal.get('__none__') || [];
    if (noneWorkers.length > 0) {
      const matched = !term
        ? noneWorkers
        : noneWorkers.filter(
            (w) =>
              String(w.nombre || '').toLowerCase().includes(term) ||
              String(w.telefono_origen || '').toLowerCase().includes(term),
          );
      if (matched.length > 0) {
        result.push({ sucursal: { id: '__none__', nombre: 'Sin asignar' }, workers: matched });
      }
    }

    return result;
  }, [sucursales, workersBySucursal, searchTerm, filterEmpresa]);

  const totalTrabajadores = useMemo(
    () => groups.reduce((acc, g) => acc + g.workers.length, 0),
    [groups],
  );

  // Sucursal actualmente mostrada en la ventana flotante (si hay alguna abierta).
  const openGroup = useMemo(
    () => (openSucursalId ? groups.find((g) => g.sucursal.id === openSucursalId) || null : null),
    [groups, openSucursalId],
  );

  // Si el filtro/búsqueda hace que la sucursal abierta deje de estar en la
  // lista (o se quede sin personal), cierra la ventana flotante para no
  // dejarla "colgada" con datos obsoletos.
  useEffect(() => {
    if (openSucursalId && !openGroup) setOpenSucursalId(null);
  }, [openSucursalId, openGroup]);

  const getInitials = (nombre) => {
    if (!nombre) return '??';
    return nombre.split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase();
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-0.5 text-xs text-gray-400">
            Configuración <span className="mx-1 text-gray-300">/</span>
            <span className="font-medium text-gray-500 dark:text-gray-400">Sucursales</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Sucursales</h2>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">Personal agrupado por sucursal.</p>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por sucursal, nombre o teléfono…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
          />
        </div>
        <select
          value={filterEmpresa}
          onChange={(e) => setFilterEmpresa(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
        >
          <option value="all">Todas las empresas</option>
          {empresas.map((empresa) => (
            <option key={empresa.id} value={empresa.id}>{empresa.nombre}</option>
          ))}
        </select>
        {!loading && !loadError && (
          <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
            {groups.length} sucursal(es) · {totalTrabajadores} trabajador(es)
          </span>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
              <tr>
                {['Sucursal', 'Trabajadores', ''].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
              {loading ? (
                <tr>
                  <td colSpan="3" className="text-center p-8">
                    <Loader2 className="animate-spin inline-block text-gray-400" />
                  </td>
                </tr>
              ) : loadError ? null : (
                groups.map(({ sucursal, workers }) => {
                  const hasWorkers = workers.length > 0;
                  const isOpen = openSucursalId === sucursal.id;
                  return (
                    // Fila de la sucursal: al hacer clic abre el personal en
                    // un panel lateral (ver más abajo).
                    <tr
                      key={sucursal.id}
                      onClick={() => hasWorkers && openSucursal(sucursal.id)}
                      className={`transition-colors ${
                        hasWorkers ? 'cursor-pointer hover:bg-gray-50/70 dark:hover:bg-gray-700/50' : 'cursor-default'
                      } ${isOpen ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''}`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300">
                            <Building2 size={15} />
                          </div>
                          <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100">{sucursal.nombre}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-[13px]">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                            hasWorkers
                              ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
                              : 'bg-gray-100 dark:bg-gray-700/60 text-gray-400 dark:text-gray-500'
                          }`}
                        >
                          <Users size={11} />
                          {workers.length}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                        <div className="flex items-center justify-end gap-1">
                          <span
                            className={`rounded-md p-1.5 ${hasWorkers ? 'text-gray-500 dark:text-gray-300' : 'opacity-0'}`}
                            title={hasWorkers ? 'Ver personal' : undefined}
                          >
                            <ChevronRight size={14} />
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {!loading && loadError && <div className="text-center p-4 text-sm text-red-600">{loadError}</div>}
          {!loading && !loadError && groups.length === 0 && (
            <div className="text-center p-8 text-gray-500 dark:text-gray-400 flex flex-col items-center gap-2">
              <Building2 size={20} className="text-gray-300" />
              No se encontraron sucursales con personal.
            </div>
          )}
        </div>
      </div>

      {/* Panel lateral con el personal de la sucursal seleccionada (maqueta
          de Configuración): se abre a la derecha y deja la lista visible
          detrás. Clic en el fondo o Escape = cerrar. */}
      <AnimatePresence>
        {openGroup && (
          <div
            key="sucursal-overlay"
            className="fixed inset-0 z-[70] flex justify-end bg-black/20"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeSucursal();
            }}
          >
            <motion.div
              key="sucursal-panel"
              initial={{ x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex h-full w-full max-w-md flex-col border-l border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
            >
              <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-700">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300">
                    <Building2 size={17} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-semibold text-gray-900 dark:text-gray-100">
                      {openGroup.sucursal.nombre}
                    </h2>
                    <p className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <Users size={11} />
                      {openGroup.workers.length} trabajador(es)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeSucursal}
                  aria-label="Cerrar"
                  className="flex-shrink-0 rounded-full p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <X className="h-5 w-5 text-gray-500 dark:text-gray-400" />
                </button>
              </div>

              <ul className="flex-1 divide-y divide-gray-100 overflow-y-auto px-5 py-2 dark:divide-gray-700/60">
                {openGroup.workers.map((trabajador) => (
                  <li key={trabajador.id} className="flex items-center gap-3 py-2.5">
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                      {getInitials(trabajador.nombre)}
                    </div>
                    <span className="flex-grow truncate text-[13px] font-medium text-gray-900 dark:text-gray-100">
                      {trabajador.nombre}
                    </span>
                    <span className="flex flex-shrink-0 items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                      <Phone size={11} className="text-gray-400" />
                      {trabajador.telefono_origen || '—'}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-5 py-3 dark:border-gray-700 dark:bg-gray-900/50">
                <button
                  type="button"
                  onClick={closeSucursal}
                  className="px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 font-medium text-sm dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SucursalesView;
