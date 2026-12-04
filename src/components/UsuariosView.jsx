import React, { useState, useContext } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as XLSX from 'xlsx';
import { AuthContext } from '../contexts/AuthContext.jsx';
import ToggleSwitch from './ToggleSwitch';
import UserFormModal from './UserFormModal.jsx';
import {
  User,
  Search,
  Shield,
  UserCheck,
  UserX,
  Calendar,
  Mail,
  Plus,
  Edit,
  Download
} from 'lucide-react';

const UsuariosView = ({ empresas = [], sucursales = [] }) => {
  const { users, updateUserProfile, createUserProfile, currentUser: loggedInUser } = useContext(AuthContext);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  // Pestañas de estado (maqueta). Por defecto "todos" para no esconder nada.
  const [filterEstado, setFilterEstado] = useState('todos');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  const handleToggleStatus = async (userId, currentStatus) => {
    if (userId === loggedInUser.id) {
      alert("No puedes desactivar tu propia cuenta.");
      return;
    }
    const newStatus = currentStatus === 'activo' ? 'inactivo' : 'activo';
    await updateUserProfile(userId, { estado: newStatus });
  };

  const handleOpenCreateModal = () => {
    setEditingUser(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (usuario) => {
    setEditingUser(usuario);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingUser(null);
  };

  const handleSaveUser = async (userIdOrData, maybeUpdates) => {
    if (editingUser) {
      await updateUserProfile(userIdOrData, maybeUpdates);
    } else {
      await createUserProfile(userIdOrData);
    }
  };

  const filteredUsuarios = (users || []).filter(usuario => {
    const lowerCaseSearchTerm = searchTerm.toLowerCase();
    const matchesSearch = (usuario.nombre && usuario.nombre.toLowerCase().includes(lowerCaseSearchTerm)) ||
                         (usuario.usuario && usuario.usuario.toLowerCase().includes(lowerCaseSearchTerm)) ||
                         (usuario.email && usuario.email.toLowerCase().includes(lowerCaseSearchTerm));
    
    const matchesRole = filterRole === 'all' || usuario.user_rol === filterRole;

    const matchesEstado =
      filterEstado === 'todos' ||
      (filterEstado === 'activos' ? usuario.estado === 'activo' : usuario.estado !== 'activo');

    return matchesSearch && matchesRole && matchesEstado;
  });

  const getRoleColor = (rol) => {
    switch(rol) {
      case 'admin': return 'bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-300';
      case 'finanzas': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    }
  };

  const getRoleIcon = (rol) => {
    switch(rol) {
      case 'admin': return <Shield size={10} />;
      case 'finanzas': return <UserCheck size={10} />;
      default: return <User size={10} />;
    }
  };

  const formatDateTime = (isoString) => {
    if (!isoString) return null;
    return new Date(isoString).toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const roleLabels = { admin: 'Administrador', finanzas: 'Finanzas' };

  const handleExportExcel = () => {
    const dataToExport = filteredUsuarios.map((usuario) => ({
      Nombre: usuario.nombre || '',
      Usuario: usuario.usuario || '',
      Correo: usuario.email || '',
      Rol: roleLabels[usuario.user_rol] || usuario.user_rol || '',
      Estado: usuario.estado === 'activo' ? 'Activo' : 'Inactivo',
      'Último Acceso': usuario.last_sign_in_at ? formatDateTime(usuario.last_sign_in_at) : 'Nunca',
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Usuarios');
    XLSX.writeFile(workbook, 'listado_usuarios.xlsx');
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-0.5 text-xs text-gray-400">
            Configuración <span className="mx-1 text-gray-300">/</span>
            <span className="font-medium text-gray-500 dark:text-gray-400">Usuarios</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Gestión de Usuarios</h2>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">Administra usuarios y permisos del sistema.</p>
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
            onClick={handleOpenCreateModal}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
          >
            <Plus size={14} />
            <span>Nuevo usuario</span>
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por nombre, usuario o correo…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
          />
        </div>
        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
        >
          <option value="all">Todos los roles</option>
          <option value="admin">Administrador</option>
          <option value="finanzas">Finanzas</option>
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
          {filteredUsuarios.length} usuario{filteredUsuarios.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
              <tr>
                {['Usuario', 'Rol', 'Último acceso', 'Estado', ''].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
              <AnimatePresence>
                {filteredUsuarios.map((usuario) => (
                  <motion.tr
                    key={usuario.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                      isModalOpen && editingUser?.id === usuario.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-blue-500 to-purple-600 text-[11px] font-semibold text-white">
                          {(usuario.nombre || 'UU').split(' ').map(n => n[0]).join('').toUpperCase()}
                        </div>
                        <div className="min-w-0 leading-tight">
                          <div className="truncate text-[13px] font-medium text-gray-900 dark:text-gray-100">{usuario.nombre || 'Usuario sin nombre'}</div>
                          <div className="flex items-center truncate text-xs text-gray-500 dark:text-gray-400" title={usuario.email}>
                            <Mail size={10} className="mr-1.5 flex-shrink-0" />
                            {usuario.email || 'Sin correo electrónico'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[13px]">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${getRoleColor(usuario.user_rol)}`}>
                        {getRoleIcon(usuario.user_rol)}
                        <span className="capitalize">{usuario.user_rol}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">
                      <div className="flex items-center">
                        <Calendar size={12} className="mr-1.5 text-gray-400" />
                        {usuario.last_sign_in_at
                          ? formatDateTime(usuario.last_sign_in_at)
                          : <span className="italic text-gray-400">Nunca</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <ToggleSwitch
                          checked={usuario.estado === 'activo'}
                          onChange={() => handleToggleStatus(usuario.id, usuario.estado)}
                        />
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${usuario.estado === 'activo' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                          {usuario.estado === 'activo' ? <UserCheck size={10} /> : <UserX size={10} />}
                          <span className="capitalize">{usuario.estado === 'activo' ? 'Activo' : usuario.estado || 'Inactivo'}</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleOpenEditModal(usuario)}
                          className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                          title="Editar usuario"
                        >
                          <Edit size={14} className="text-gray-500 dark:text-gray-300" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
          {filteredUsuarios.length === 0 && (
            <div className="text-center p-8 text-gray-500 dark:text-gray-400 flex flex-col items-center gap-2">
              <User size={20} className="text-gray-300" />
              No se encontraron usuarios.
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <UserFormModal
            onClose={handleCloseModal}
            onSave={handleSaveUser}
            userToEdit={editingUser}
            empresas={empresas}
            sucursales={sucursales}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default UsuariosView;
