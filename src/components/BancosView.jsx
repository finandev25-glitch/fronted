import React, { useState, useRef, useContext } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import * as XLSX from 'xlsx';
import { AuthContext } from '../contexts/AuthContext.jsx';
import { 
  Plus, Search, Edit, Trash2, TrendingUp, AlertTriangle, Upload
} from 'lucide-react';
import ToggleSwitch from './ToggleSwitch';
import CreateCuentaModal from './CreateCuentaModal';
import EmpresaModal from './EmpresaModal';
import DeleteConfirmationModal from './DeleteConfirmationModal';

const BancosView = ({ bancos, empresas, onAddEmpresa, cuentas, onAddCuenta, onUpdateCuenta, onDeleteCuenta, onBatchAddCuentas }) => {
  const { currentUser } = useContext(AuthContext);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterEmpresa, setFilterEmpresa] = useState('all');
  // Pestañas de estado (maqueta). Por defecto "todos" para no esconder nada.
  const [filterEstado, setFilterEstado] = useState('todos');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreateEmpresaModalOpen, setIsCreateEmpresaModalOpen] = useState(false);
  const [editingCuenta, setEditingCuenta] = useState(null);
  const [deletingCuenta, setDeletingCuenta] = useState(null);
  const fileInputRef = useRef(null);

  const handleToggleStatus = (cuenta) => {
    const newStatus = cuenta.estado === 'activo' ? 'inactivo' : 'activo';
    onUpdateCuenta(cuenta.id, { estado: newStatus });
  };

  const handleSaveCuenta = (cuentaData) => {
    if (editingCuenta) {
      onUpdateCuenta(editingCuenta.id, cuentaData);
    } else {
      onAddCuenta(cuentaData);
    }
    handleCloseModal();
  };

  const handleOpenModal = (cuenta = null) => {
    setEditingCuenta(cuenta);
    setIsCreateModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsCreateModalOpen(false);
    setEditingCuenta(null);
  };

  const handleDeleteClick = (cuenta) => {
    setDeletingCuenta(cuenta);
  };

  const handleConfirmDelete = () => {
    if (deletingCuenta) {
      onDeleteCuenta(deletingCuenta.id);
      setDeletingCuenta(null);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        
        const json = XLSX.utils.sheet_to_json(worksheet, {
          header: ["empresa", "banco", "anexo", "nro_cuenta", "subdiario"],
          range: 1
        });

        let skippedCount = 0;
        const newCuentasToInsert = [];

        for (const row of json) {
          const empresaNombre = String(row.empresa || '').trim();
          const bancoAbreviatura = String(row.banco || '').trim().toUpperCase();
          const nroCuenta = String(row.nro_cuenta || '').trim();

          if (!empresaNombre || !bancoAbreviatura || !nroCuenta) {
            skippedCount++;
            continue;
          }

          const empresa = empresas.find(e => e.nombre === empresaNombre);
          const banco = bancos.find(b => b.abreviatura === bancoAbreviatura);

          if (empresa && banco) {
            newCuentasToInsert.push({
              empresa_id: empresa.id,
              banco_id: banco.id,
              anexo: String(row.anexo || '').trim(),
              nro_cuenta: nroCuenta,
              subdiario: String(row.subdiario || '').trim(),
              estado: 'activo',
            });
          } else {
            skippedCount++;
          }
        }

        if (newCuentasToInsert.length > 0) {
          const response = await fetch('/api/cuentas-bancarias/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rows: newCuentasToInsert }),
          });

          if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));
            throw new Error(errorBody.error || 'No se pudo importar las cuentas');
          }

          const { data: insertedData } = await response.json();
          onBatchAddCuentas(insertedData || []);
          
          let alertMessage = `${newCuentasToInsert.length} cuentas han sido importadas correctamente.`;
          if (skippedCount > 0) {
            alertMessage += `\nSe omitieron ${skippedCount} filas por datos incompletos o porque la empresa/banco no existe.`;
          }
          alert(alertMessage);
        } else {
          alert('No se encontraron cuentas válidas para importar. Verifique el formato, que los datos estén completos y que las empresas y abreviaturas de bancos existan.');
        }
      } catch (error) {
        console.error("Error al importar el archivo Excel:", error);
        alert(`Ocurrió un error al procesar el archivo: ${error.message}`);
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = null;
  };

  // CuentaBancariaResponse (backend) solo trae empresa_id/banco_id planos, sin
  // objetos anidados: se resuelven nombre/abreviatura contra las listas ya
  // cargadas por props en vez de esperar cuenta.empresa/cuenta.banco.
  const empresaById = React.useMemo(
    () => new Map(empresas.map((empresa) => [empresa.id, empresa])),
    [empresas]
  );
  const bancoById = React.useMemo(
    () => new Map(bancos.map((banco) => [banco.id, banco])),
    [bancos]
  );

  const filteredCuentas = cuentas.filter(cuenta => {
    const searchTermLower = searchTerm.toLowerCase();
    const bancoAbreviatura = bancoById.get(cuenta.banco_id)?.abreviatura || '';

    const matchesSearch = bancoAbreviatura.toLowerCase().includes(searchTermLower) ||
      (cuenta.nro_cuenta && cuenta.nro_cuenta.toLowerCase().includes(searchTermLower)) ||
      (cuenta.anexo && cuenta.anexo.toLowerCase().includes(searchTermLower));

    const matchesEmpresa = filterEmpresa === 'all' || cuenta.empresa_id === filterEmpresa;

    const matchesEstado =
      filterEstado === 'todos' ||
      (filterEstado === 'activos' ? cuenta.estado === 'activo' : cuenta.estado !== 'activo');

    return matchesSearch && matchesEmpresa && matchesEstado;
  });

  const activeEmpresas = empresas.filter(e => e.estado === 'activo');

  return (
    <>
      <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-0.5 text-xs text-gray-400">
              Configuración <span className="mx-1 text-gray-300">/</span>
              <span className="font-medium text-gray-500 dark:text-gray-400">Cuentas bancarias</span>
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Cuentas bancarias</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleImportClick}
              className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              <Upload size={14} className="text-emerald-600" />
              <span>Importar Excel</span>
            </button>
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700"
            >
              <Plus size={14} />
              <span>Nueva cuenta</span>
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por banco, cuenta, anexo…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            />
          </div>
          <div className="flex items-center gap-1">
            <select
              value={filterEmpresa}
              onChange={(e) => setFilterEmpresa(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            >
              <option value="all">Todas las empresas</option>
              {activeEmpresas.map(empresa => (
                <option key={empresa.id} value={empresa.id}>{empresa.nombre}</option>
              ))}
            </select>
            <button
              onClick={() => setIsCreateEmpresaModalOpen(true)}
              className="flex-shrink-0 rounded-lg border border-gray-300 bg-white p-2 text-gray-600 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              title="Crear Nueva Empresa"
            >
              <Plus size={14} />
            </button>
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
            {filteredCuentas.length} cuenta{filteredCuentas.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
                <tr>
                  {[
                    ['Empresa', 'text-left'],
                    ['Banco', 'text-left'],
                    ['Anexo', 'text-left'],
                    ['Nro de cuenta', 'text-left'],
                    ['Subdiario', 'text-left'],
                    ['Depósitos hoy', 'text-right'],
                    ['Validaciones', 'text-right'],
                    ['Errores', 'text-right'],
                    ['Estado', 'text-left'],
                    ['Acciones', 'text-right'],
                  ].map(([h, align]) => (
                    <th key={h} className={`whitespace-nowrap px-4 py-2.5 ${align} text-xs font-medium text-gray-500 dark:text-gray-400`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
                {filteredCuentas.map((cuenta) => (
                  <motion.tr
                    key={cuenta.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className={`transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50 ${
                      isCreateModalOpen && editingCuenta?.id === cuenta.id ? 'bg-blue-50/70 dark:bg-blue-900/20' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-[13px] font-medium text-gray-900 dark:text-gray-100">{empresaById.get(cuenta.empresa_id)?.nombre}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] text-gray-800 dark:text-gray-200">{bancoById.get(cuenta.banco_id)?.abreviatura}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[13px] text-gray-500 dark:text-gray-400">{cuenta.anexo}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] text-gray-800 dark:text-gray-200">{cuenta.nro_cuenta}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[13px] text-gray-500 dark:text-gray-400">{cuenta.subdiario}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[13px] font-semibold tabular-nums text-gray-900 dark:text-gray-100">{cuenta.depositos_hoy || 0}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-[13px] tabular-nums text-emerald-600 dark:text-emerald-400">
                      <div className="flex items-center justify-end gap-1"><TrendingUp size={10} /><span>{cuenta.validaciones || 0}</span></div>
                    </td>
                    <td className={`whitespace-nowrap px-4 py-2.5 text-right text-[13px] font-semibold tabular-nums ${cuenta.errores > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-gray-500 dark:text-gray-400'}`}>
                      <div className="flex items-center justify-end gap-1">{cuenta.errores > 0 && <AlertTriangle size={10} />}<span>{cuenta.errores || 0}</span></div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <ToggleSwitch checked={cuenta.estado === 'activo'} onChange={() => handleToggleStatus(cuenta)} />
                        <span className={`text-xs font-medium ${cuenta.estado === 'activo' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                          {cuenta.estado === 'activo' ? 'Activo' : 'Inactivo'}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleOpenModal(cuenta)}
                          className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                          title="Editar cuenta"
                        >
                          <Edit size={14} className="text-gray-500 dark:text-gray-300" />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(cuenta)}
                          className="rounded-md p-1.5 transition-colors hover:bg-rose-50 dark:hover:bg-gray-700"
                          title="Eliminar cuenta"
                        >
                          <Trash2 size={14} className="text-rose-600 dark:text-rose-400" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
            {filteredCuentas.length === 0 && (
              <div className="text-center p-8 text-gray-500 dark:text-gray-400">
                No se encontraron cuentas.
              </div>
            )}
          </div>
        </div>
      </div>
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".xlsx, .xls" />
      <AnimatePresence>
        {isCreateModalOpen && <CreateCuentaModal onClose={handleCloseModal} onSave={handleSaveCuenta} empresas={empresas} bancos={bancos} cuentaToEdit={editingCuenta} />}
        {isCreateEmpresaModalOpen && <EmpresaModal onClose={() => setIsCreateEmpresaModalOpen(false)} onSave={onAddEmpresa} />}
        {deletingCuenta && <DeleteConfirmationModal onClose={() => setDeletingCuenta(null)} onConfirm={handleConfirmDelete} title="Eliminar Cuenta" message={`¿Seguro que quieres eliminar la cuenta ${deletingCuenta.nro_cuenta}?`} />}
      </AnimatePresence>
    </>
  );
};

export default BancosView;

