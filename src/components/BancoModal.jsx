import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { X, Landmark, Type } from 'lucide-react';
import { useEscapeClose } from '../hooks/useEscapeClose.js';

const BancoModal = ({ onClose, onSave, bancoToEdit, existingBancos }) => {
  const [formData, setFormData] = useState({
    nombre: '',
    abreviatura: ''
  });
  const [error, setError] = useState('');

  useEscapeClose(onClose);

  useEffect(() => {
    if (bancoToEdit) {
      setFormData({
        nombre: bancoToEdit.nombre,
        abreviatura: bancoToEdit.abreviatura
      });
    }
  }, [bancoToEdit]);

  const handleChange = (e) => {
    let { name, value } = e.target;
    if (name === 'abreviatura') {
      value = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    }
    setFormData(prev => ({ ...prev, [name]: value }));
    setError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.nombre.trim() || !formData.abreviatura.trim()) {
      setError('Ambos campos son obligatorios.');
      return;
    }

    const isDuplicate = existingBancos.some(b => 
        b.abreviatura === formData.abreviatura && b.id !== bancoToEdit?.id
    );

    if (isDuplicate) {
        setError('La abreviatura ya existe. Debe ser única.');
        return;
    }

    onSave(formData);
  };

  return (
    // Panel lateral (maqueta de Configuración): se abre a la derecha y deja
    // la lista visible detrás. Clic en el fondo = cerrar.
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/20" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 40, opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="flex h-full w-full max-w-md flex-col border-l border-gray-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900">
              {bancoToEdit ? 'Editar Banco' : 'Crear Nuevo Banco'}
            </h2>
            <p className="text-xs text-gray-500">
              {bancoToEdit ? bancoToEdit.nombre : 'Configuración / Bancos'}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100">
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            <div>
              <label htmlFor="nombre" className="block text-sm font-medium text-gray-700 mb-1.5">Nombre del Banco</label>
              <div className="relative">
                <Landmark className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                <input
                  type="text"
                  id="nombre"
                  name="nombre"
                  value={formData.nombre}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Ej: Banco de Crédito del Perú"
                  autoFocus
                />
              </div>
            </div>
            <div>
              <label htmlFor="abreviatura" className="block text-sm font-medium text-gray-700 mb-1.5">Abreviatura (Única)</label>
              <div className="relative">
                <Type className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                <input
                  type="text"
                  id="abreviatura"
                  name="abreviatura"
                  value={formData.abreviatura}
                  onChange={handleChange}
                  className="w-full pl-10 pr-4 py-1.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono"
                  placeholder="Ej: BCP"
                />
              </div>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200 font-medium text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium text-sm"
            >
              Guardar Banco
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default BancoModal;
