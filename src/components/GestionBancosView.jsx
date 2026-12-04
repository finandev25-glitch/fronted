import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, Edit, Trash2, Landmark } from 'lucide-react';
import ToggleSwitch from './ToggleSwitch';
import BancoModal from './BancoModal';
import DeleteConfirmationModal from './DeleteConfirmationModal';

const GestionBancosView = ({ bancos, onAdd, onUpdate, onDelete }) => {
  const [searchTerm, setSearchTerm] = useState('');
  // Pestañas de estado (maqueta). Por defecto "todos" para no esconder nada.
  const [filterEstado, setFilterEstado] = useState('todos');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBanco, setEditingBanco] = useState(null);
  const [deletingBanco, setDeletingBanco] = useState(null);

  const handleOpenModal = (banco = null) => {
    setEditingBanco(banco);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingBanco(null);
  };

  const handleSave = (bancoData) => {
    if (editingBanco) {
      onUpdate({ ...editingBanco, ...bancoData });
    } else {
      onAdd(bancoData);
    }
    handleCloseModal();
  };

  const handleToggleStatus = (banco) => {
    onUpdate({ ...banco, estado: banco.estado === 'activo' ? 'inactivo' : 'activo' });
  };

  const openDeleteConfirm = (banco) => {
    setDeletingBanco(banco);
  };

  const closeDeleteConfirm = () => {
    setDeletingBanco(null);
  };

  const handleDelete = () => {
    if (deletingBanco) {
      onDelete(deletingBanco.id);
      closeDeleteConfirm();
    }
  };

  const filteredBancos = bancos.filter(banco =>
    (banco.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      banco.abreviatura.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (filterEstado === 'todos' ||
      (filterEstado === 'activos' ? banco.estado === 'activo' : banco.estado !== 'activo'))
  );

  return (
    <>
      <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-xs text-gray-400">
              Configuración <span className="mx-1 text-gray-300">/</span>
              <span className="font-medium text-gray-500 dark:text-gray-400">Bancos</span>
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Bancos</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
            >
              <Plus size={14} />
              <span>Nuevo banco</span>
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nombre o abreviatura…"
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
            {filteredBancos.length} banco{filteredBancos.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
                <tr>
                  {['Nombre del banco', 'Abreviatura', 'Estado', 'Acciones'].map((h) => (
                    <th
                      key={h}
                      className={`px-4 py-2.5 text-xs font-medium text-gray-500 dark:text-gray-400 ${h === 'Acciones' ? 'text-right' : 'text-left'}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
                <AnimatePresence>
                  {filteredBancos.map((banco) => (
                    <motion.tr
                      key={banco.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                        isModalOpen && editingBanco?.id === banco.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-700">
                            <Landmark size={14} className="text-gray-600 dark:text-gray-300" />
                          </div>
                          <span className="text-[13px] font-medium text-gray-900 dark:text-gray-100">{banco.nombre}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] text-gray-600 dark:text-gray-400">{banco.abreviatura}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <ToggleSwitch checked={banco.estado === 'activo'} onChange={() => handleToggleStatus(banco)} />
                          <span className={`text-xs font-medium ${banco.estado === 'activo' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                            {banco.estado === 'activo' ? 'Activo' : 'Inactivo'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenModal(banco)}
                            className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                            title="Editar banco"
                          >
                            <Edit size={14} className="text-gray-500 dark:text-gray-300" />
                          </button>
                          <button
                            onClick={() => openDeleteConfirm(banco)}
                            className="rounded-md p-1.5 transition-colors hover:bg-rose-50 dark:hover:bg-gray-700"
                            title="Eliminar banco"
                          >
                            <Trash2 size={14} className="text-rose-600 dark:text-rose-400" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
            {filteredBancos.length === 0 && (
              <div className="text-center p-8 text-gray-500 dark:text-gray-400 flex flex-col items-center gap-2">
                <Landmark size={20} className="text-gray-300" />
                No se encontraron bancos.
              </div>
            )}
          </div>
        </div>
      </div>
      <AnimatePresence>
        {isModalOpen && (
          <BancoModal
            onClose={handleCloseModal}
            onSave={handleSave}
            bancoToEdit={editingBanco}
            existingBancos={bancos}
          />
        )}
      </AnimatePresence>
       <AnimatePresence>
        {deletingBanco && (
          <DeleteConfirmationModal
            onClose={closeDeleteConfirm}
            onConfirm={handleDelete}
            title="Confirmar Eliminación"
            message={`¿Estás seguro de que quieres eliminar el banco "${deletingBanco.nombre}"? Esta acción no se puede deshacer.`}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default GestionBancosView;
