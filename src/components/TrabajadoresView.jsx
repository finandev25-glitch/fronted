import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as XLSX from 'xlsx';
import { Plus, Search, Edit, Trash2, Phone, Loader2, Users as UsersIcon, Download } from 'lucide-react';
import ToggleSwitch from './ToggleSwitch';
import AddPersonModal from './AddPersonModal.jsx';
import EditTrabajadorModal from './EditTrabajadorModal.jsx';
import DeleteConfirmationModal from './DeleteConfirmationModal';
import { fetchPersonal, createPersonal, updatePersonal, deletePersonal, fetchProfiles, swapTrabajadorProfiles } from '../features/deposits/api/depositsApi.js';

// Vista "Trabajadores": a diferencia de SucursalDetailModal (que gestiona
// personal DENTRO del contexto de una sucursal fija), esta vista lista TODOS
// los trabajadores de todas las empresas/sucursales (fetchPersonal(), sin
// filtro) y deja elegir la empresa/sucursal recien al dar de alta, ya que no
// hay una sucursal de contexto fija. Reusa AddPersonModal tal cual (el mismo
// modal que usa SucursalDetailModal): cuando se le pasa la prop "sucursales"
// y NO se le pasa "sucursal", muestra sus propios selectores de Empresa
// (obligatoria) y Sucursal (opcional) antes de elegir/crear el usuario.
//
// Maneja su propio estado local (no pasa por useDepositCatalogs) porque no
// depende de estar anidada en una sucursal y así evita acoplarse al hook
// pensado para el flujo de Sucursales.
const TrabajadoresView = ({ empresas = [], sucursales = [] }) => {
  const [personal, setPersonal] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [filterEmpresa, setFilterEmpresa] = useState('all');
  // Pestañas de estado (maqueta). Por defecto "todos" para no esconder nada.
  const [filterEstado, setFilterEstado] = useState('todos');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTrabajador, setEditingTrabajador] = useState(null);
  const [deletingTrabajador, setDeletingTrabajador] = useState(null);

  // Cuentas (Profiles) para mostrar a qué usuario de la app apunta cada
  // trabajador y para el cambio de usuario en EditTrabajadorModal.
  const [profiles, setProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(true);

  const loadProfiles = useCallback(async () => {
    setProfilesLoading(true);
    try {
      setProfiles((await fetchProfiles()) || []);
    } catch {
      setProfiles([]);
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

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

  // TrabajadorResponse (backend) solo trae empresa_id/sucursal_id planos, sin
  // objetos anidados: se resuelven nombre de empresa/sucursal contra las
  // listas ya cargadas por props (mismo patron que BancosView con
  // empresa_id/banco_id de CuentaBancariaResponse).
  const empresaById = useMemo(() => new Map(empresas.map((e) => [e.id, e])), [empresas]);
  const sucursalById = useMemo(() => new Map(sucursales.map((s) => [s.id, s])), [sucursales]);

  const filteredPersonal = personal.filter((p) => {
    const term = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !term ||
      (p.nombre && p.nombre.toLowerCase().includes(term)) ||
      (p.telefono_origen && p.telefono_origen.toLowerCase().includes(term)) ||
      (profileById.get(p.profile_id)?.nombre || '').toLowerCase().includes(term) ||
      (profileById.get(p.profile_id)?.phoneNumber || '').toLowerCase().includes(term);
    const matchesEmpresa = filterEmpresa === 'all' || p.empresa_id === filterEmpresa;
    const matchesEstado =
      filterEstado === 'todos' ||
      (filterEstado === 'activos' ? p.estado === 'activo' : p.estado !== 'activo');
    return matchesSearch && matchesEmpresa && matchesEstado;
  });

  // onSave de AddPersonModal en este contexto: el modal ya resolvió el
  // profileId (usuario existente o recien creado) Y, al no tener una
  // "sucursal" fija, tambien devuelve empresaId/sucursalId elegidos por el
  // admin en sus propios selectores. Con eso alcanza para llamar directo a
  // createPersonal (POST /v1/masters/trabajadores).
  const handleAdd = async (data) => {
    if (!data.empresaId) {
      throw new Error('Falta la empresa del trabajador.');
    }

    const nuevo = await createPersonal({
      nombre: data.nombre,
      telefono: data.telefono,
      profileId: data.profileId,
      empresa_id: data.empresaId,
      sucursal_id: data.sucursalId || null,
    });

    setPersonal((prev) => [nuevo, ...prev]);
    setIsAddModalOpen(false);
  };

  const handleUpdate = async (trabajadorId, updates) => {
    // UpdateTrabajadorRequest reemplaza el registro completo
    // (Nombre/TelefonoPersonal/SucursalId/Activo), se mezcla con el actual
    // antes de mandar el PUT (mismo patron que useDepositCatalogs.js).
    const existing = personal.find((item) => item.id === trabajadorId);
    const merged = { ...existing, ...updates };
    const actualizado = await updatePersonal(trabajadorId, merged);
    setPersonal((prev) => prev.map((item) => (item.id === trabajadorId ? { ...item, ...actualizado } : item)));
  };

  // Intercambio de cuentas entre dos trabajadores (un solo request).
  const handleSwap = async (trabajadorId, otroTrabajadorId, { intercambiarTelefono = false } = {}) => {
    const actualizados = await swapTrabajadorProfiles(trabajadorId, otroTrabajadorId, { intercambiarTelefono });
    const byId = new Map(actualizados.map((t) => [t.id, t]));
    setPersonal((prev) => prev.map((item) => (byId.has(item.id) ? { ...item, ...byId.get(item.id) } : item)));
  };

  const handleToggleStatus = async (trabajador) => {
    const nuevoEstado = trabajador.estado === 'activo' ? 'inactivo' : 'activo';
    try {
      await handleUpdate(trabajador.id, { estado: nuevoEstado });
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTrabajador) return;
    try {
      await deletePersonal(deletingTrabajador.id);
      setPersonal((prev) =>
        prev.map((item) => (item.id === deletingTrabajador.id ? { ...item, estado: 'inactivo' } : item))
      );
    } catch (err) {
      alert(`Error: ${err.message}`);
    } finally {
      setDeletingTrabajador(null);
    }
  };

  const getInitials = (nombre) => {
    if (!nombre) return '??';
    return nombre.split(' ').filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase();
  };

  const handleExportExcel = () => {
    const dataToExport = filteredPersonal.map((trabajador) => ({
      Trabajador: trabajador.nombre || '',
      Empresa: empresaById.get(trabajador.empresa_id)?.nombre || '',
      Sucursal: sucursalById.get(trabajador.sucursal_id)?.nombre || 'Sin asignar',
      Teléfono: trabajador.telefono_origen || '',
      'Usuario app': profileById.get(trabajador.profile_id)?.nombre || '',
      'Login app': profileById.get(trabajador.profile_id)?.phoneNumber || profileById.get(trabajador.profile_id)?.email || '',
      Estado: trabajador.estado === 'activo' ? 'Activo' : 'Inactivo',
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Trabajadores');
    XLSX.writeFile(workbook, 'listado_trabajadores.xlsx');
  };

  return (
    <>
      <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-xs text-gray-400">
              Configuración <span className="mx-1 text-gray-300">/</span>
              <span className="font-medium text-gray-500 dark:text-gray-400">Trabajadores</span>
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Trabajadores</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              <Download size={14} className="text-emerald-600" />
              <span>Exportar Excel</span>
            </button>
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
            >
              <Plus size={14} />
              <span>Nuevo trabajador</span>
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nombre, teléfono o usuario…"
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
          <div className="flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
            {[
              ['todos', 'Todos'],
              ['activos', 'Activos'],
              ['inactivos', 'Inactivos'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilterEstado(value)}
                className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                  filterEstado === value
                    ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                    : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
            {filteredPersonal.length} trabajador{filteredPersonal.length === 1 ? '' : 'es'}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
                <tr>
                  {['Trabajador', 'Empresa', 'Sucursal', 'Teléfono', 'Usuario app', 'Estado', ''].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
                {loading ? (
                  <tr>
                    <td colSpan="7" className="text-center p-8">
                      <Loader2 className="animate-spin inline-block text-gray-400" />
                    </td>
                  </tr>
                ) : (
                  <AnimatePresence>
                    {filteredPersonal.map((trabajador) => (
                      <motion.tr
                        key={trabajador.id}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                          editingTrabajador?.id === trabajador.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                              {getInitials(trabajador.nombre)}
                            </div>
                            <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100">{trabajador.nombre}</span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                          {empresaById.get(trabajador.empresa_id)?.nombre || '-'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                          {sucursalById.get(trabajador.sucursal_id)?.nombre || 'Sin asignar'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                          <div className="flex items-center">
                            <Phone size={12} className="mr-1.5 text-gray-400" />
                            {trabajador.telefono_origen || 'No especificado'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                          {(() => {
                            const prof = profileById.get(trabajador.profile_id);
                            if (!prof)
                              return (
                                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                                  {profilesLoading ? '...' : 'Sin usuario'}
                                </span>
                              );
                            return (
                              <div className="leading-tight">
                                <div className={prof.estado === 'activo' ? '' : 'line-through text-gray-400'}>{prof.nombre || 'Sin nombre'}</div>
                                <div className="text-xs text-gray-500 dark:text-gray-400">{prof.phoneNumber || prof.email || ''}</div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <ToggleSwitch
                              checked={trabajador.estado === 'activo'}
                              onChange={() => handleToggleStatus(trabajador)}
                            />
                            <span className={`text-xs font-medium ${trabajador.estado === 'activo' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                              {trabajador.estado === 'activo' ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setEditingTrabajador(trabajador)}
                              className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                              title="Editar trabajador"
                            >
                              <Edit size={14} className="text-gray-500 dark:text-gray-300" />
                            </button>
                            <button
                              onClick={() => setDeletingTrabajador(trabajador)}
                              className="rounded-md p-1.5 transition-colors hover:bg-rose-50 dark:hover:bg-gray-700"
                              title="Dar de baja"
                            >
                              <Trash2 size={14} className="text-rose-600 dark:text-rose-400" />
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                )}
              </tbody>
            </table>
            {!loading && filteredPersonal.length === 0 && (
              <div className="text-center p-8 text-gray-500 dark:text-gray-400 flex flex-col items-center gap-2">
                <UsersIcon size={20} className="text-gray-300" />
                No se encontraron trabajadores.
              </div>
            )}
            {loadError && <div className="text-center p-4 text-sm text-red-600">{loadError}</div>}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isAddModalOpen && (
          <AddPersonModal
            onClose={() => setIsAddModalOpen(false)}
            onSave={handleAdd}
            empresas={empresas}
            sucursales={sucursales}
          />
        )}
        {editingTrabajador && (
          <EditTrabajadorModal
            trabajador={editingTrabajador}
            sucursales={sucursales}
            profiles={profiles}
            profilesLoading={profilesLoading}
            personal={personal}
            onClose={() => setEditingTrabajador(null)}
            onSave={handleUpdate}
            onSwap={handleSwap}
          />
        )}
        {deletingTrabajador && (
          <DeleteConfirmationModal
            onClose={() => setDeletingTrabajador(null)}
            onConfirm={handleConfirmDelete}
            title="Dar de baja al trabajador"
            message={`¿Seguro que querés dar de baja a "${deletingTrabajador.nombre}"? Podrás reactivarlo después con el interruptor de estado.`}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default TrabajadoresView;
