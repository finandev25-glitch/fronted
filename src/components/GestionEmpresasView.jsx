import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, Edit, Building } from 'lucide-react';
import ToggleSwitch from './ToggleSwitch';
import EmpresaModal from './EmpresaModal';

const GestionEmpresasView = ({ empresas, onAdd, onUpdate }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmpresa, setEditingEmpresa] = useState(null);
  // Pestañas de estado (maqueta de Configuración). Por defecto "todos" para no esconder nada.
  const [filterEstado, setFilterEstado] = useState('todos');

  const handleOpenModal = (empresa = null) => {
    setEditingEmpresa(empresa);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingEmpresa(null);
  };

  const handleSave = async (empresaData) => {
    if (editingEmpresa) {
      return onUpdate(editingEmpresa.id, empresaData);
    } else {
      return onAdd(empresaData);
    }
  };

  const handleToggleStatus = (empresa) => {
    onUpdate(empresa.id, { estado: empresa.estado === 'activo' ? 'inactivo' : 'activo' });
  };

  const filteredEmpresas = empresas.filter(empresa =>
    (empresa.nombre || '').toLowerCase().includes(searchTerm.toLowerCase()) &&
    (filterEstado === 'todos' ||
      (filterEstado === 'activos' ? empresa.estado === 'activo' : empresa.estado !== 'activo'))
  );

  return (
    <>
      <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-xs text-gray-400">
              Configuración <span className="mx-1 text-gray-300">/</span>
              <span className="font-medium text-gray-500 dark:text-gray-400">Empresas</span>
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Empresas</h2>
            <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">Administra las empresas del grupo.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
            >
              <Plus size={14} />
              <span>Nueva empresa</span>
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nombre…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            />
          </div>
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
            {filteredEmpresas.length} empresa{filteredEmpresas.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
                <tr>
                  {['Nombre de la empresa', 'Estado', 'Acciones'].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
                <AnimatePresence>
                  {filteredEmpresas.map((empresa) => (
                    <motion.tr
                      key={empresa.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                        isModalOpen && editingEmpresa?.id === empresa.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-gray-100 dark:bg-gray-700">
                            <Building size={14} className="text-gray-600 dark:text-gray-300" />
                          </div>
                          <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100">{empresa.nombre}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <ToggleSwitch checked={empresa.estado === 'activo'} onChange={() => handleToggleStatus(empresa)} />
                          <span className={`text-xs font-medium ${empresa.estado === 'activo' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                            {empresa.estado === 'activo' ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-sm">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleOpenModal(empresa)}
                            className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                            title="Editar empresa"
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
            {filteredEmpresas.length === 0 && (
              <div className="flex flex-col items-center gap-2 p-8 text-center text-gray-500 dark:text-gray-400">
                <Building size={20} className="text-gray-300" />
                No se encontraron empresas.
              </div>
            )}
          </div>
        </div>
      </div>
      <AnimatePresence>
        {isModalOpen && (
          <EmpresaModal
            onClose={handleCloseModal}
            onSave={handleSave}
            empresaToEdit={editingEmpresa}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default GestionEmpresasView;
