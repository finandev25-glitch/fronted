import React, { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, MessageSquareWarning, Pencil, Plus, Trash2, X } from "lucide-react";
import ToggleSwitch from "./ToggleSwitch";
import {
  createMotivoRechazo,
  deleteMotivoRechazo,
  fetchMotivosRechazo,
  updateMotivoRechazo,
} from "../features/deposits/api/depositsApi.js";
import { invalidateMotivosRechazoCache } from "./RejectionModal.jsx";

// Administración de los motivos de rechazo frecuentes (los chips del modal
// "Rechazar depósito"). Solo admin. Los desactivados dejan de mostrarse en
// el modal pero se conservan; el orden de esta lista es el de los chips.
const MAX_TEXTO = 150;

const MotivosRechazoView = () => {
  const [motivos, setMotivos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nuevo, setNuevo] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchMotivosRechazo({ incluirInactivos: true });
      setMotivos(data.sort((a, b) => a.orden - b.orden));
    } catch (err) {
      setError(err.message || "No se pudieron cargar los motivos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    setSaving(true);
    setError("");
    try {
      await fn();
      invalidateMotivosRechazoCache();
      await load();
    } catch (err) {
      setError(err.message || "No se pudo guardar el cambio.");
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = (e) => {
    e.preventDefault();
    const texto = nuevo.trim();
    if (!texto) return;
    if (motivos.some((m) => m.texto.toLowerCase() === texto.toLowerCase())) {
      setError("Ese motivo ya existe.");
      return;
    }
    const orden = motivos.length ? Math.max(...motivos.map((m) => m.orden)) + 1 : 1;
    run(async () => {
      await createMotivoRechazo({ texto, orden, activo: true });
      setNuevo("");
    });
  };

  const handleSaveEdit = (m) => {
    const texto = editText.trim();
    if (!texto || texto === m.texto) {
      setEditingId(null);
      return;
    }
    run(async () => {
      await updateMotivoRechazo(m.id, { texto, orden: m.orden, activo: m.activo });
      setEditingId(null);
    });
  };

  const handleMove = (index, delta) => {
    const a = motivos[index];
    const b = motivos[index + delta];
    if (!a || !b) return;
    run(async () => {
      await updateMotivoRechazo(a.id, { texto: a.texto, orden: b.orden, activo: a.activo });
      await updateMotivoRechazo(b.id, { texto: b.texto, orden: a.orden, activo: b.activo });
    });
  };

  const handleDelete = (m) => {
    if (!window.confirm(`¿Eliminar el motivo "${m.texto}"? Los rechazos ya hechos no cambian.`)) return;
    run(() => deleteMotivoRechazo(m.id));
  };

  return (
    <div className="h-full overflow-y-auto bg-gray-50 p-6 dark:bg-gray-900">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-0.5 text-xs text-gray-400">
            Configuración <span className="mx-1 text-gray-300">/</span>
            <span className="font-medium text-gray-500 dark:text-gray-400">Motivos de rechazo</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">Motivos de rechazo</h2>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">
            Aparecen como opciones rápidas al rechazar un depósito, en este orden. Los desactivados no se muestran.
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={nuevo}
          maxLength={MAX_TEXTO}
          onChange={(e) => {
            setNuevo(e.target.value);
            setError("");
          }}
          placeholder="Nuevo motivo, por ejemplo: Enviar voucher legible"
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 sm:w-96"
        />
        <button
          type="submit"
          disabled={saving || !nuevo.trim()}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          <span>Agregar</span>
        </button>
        <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
          {motivos.length} motivo{motivos.length === 1 ? "" : "s"}
        </span>
      </form>

      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
        {loading ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
          </div>
        ) : motivos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
            <MessageSquareWarning size={20} className="text-gray-300" />
            Aún no hay motivos. Agrega el primero arriba.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/50">
                <tr>
                  <th className="w-16 px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">Orden</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">Motivo</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400">Estado</th>
                  <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-700/70 dark:bg-gray-800">
                {motivos.map((m, i) => (
                  <tr key={m.id} className="transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-700/50">
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleMove(i, -1)}
                          disabled={saving || i === 0}
                          className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-700"
                          aria-label="Subir"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(i, 1)}
                          disabled={saving || i === motivos.length - 1}
                          className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-700"
                          aria-label="Bajar"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>

                    <td className="w-full px-4 py-2.5 text-[13px]">
                      {editingId === m.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            autoFocus
                            value={editText}
                            maxLength={MAX_TEXTO}
                            onChange={(e) => setEditText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveEdit(m);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[13px] text-gray-900 focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                          />
                          <button type="button" onClick={() => handleSaveEdit(m)} className="rounded-md p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-gray-700" aria-label="Guardar">
                            <Check size={14} />
                          </button>
                          <button type="button" onClick={() => setEditingId(null)} className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700" aria-label="Cancelar">
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`inline-block rounded-full border px-3 py-1 text-[13px] font-medium ${
                            m.activo
                              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
                              : "border-gray-200 bg-gray-50 text-gray-400 line-through dark:border-gray-700 dark:bg-gray-900"
                          }`}
                        >
                          {m.texto}
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <ToggleSwitch
                          checked={m.activo}
                          onChange={() => run(() => updateMotivoRechazo(m.id, { texto: m.texto, orden: m.orden, activo: !m.activo }))}
                        />
                        <span className={`text-xs font-medium ${m.activo ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                          {m.activo ? "Activo" : "Inactivo"}
                        </span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-sm">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(m.id);
                            setEditText(m.texto);
                          }}
                          disabled={saving}
                          className="rounded-md p-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-700"
                          aria-label="Editar"
                          title="Editar motivo"
                        >
                          <Pencil size={14} className="text-gray-500 dark:text-gray-300" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          disabled={saving}
                          className="rounded-md p-1.5 transition-colors hover:bg-rose-50 dark:hover:bg-gray-700"
                          aria-label="Eliminar"
                          title="Eliminar motivo"
                        >
                          <Trash2 size={14} className="text-rose-600 dark:text-rose-400" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default MotivosRechazoView;
