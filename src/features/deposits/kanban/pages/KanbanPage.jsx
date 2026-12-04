import React, {
  useState,
  useMemo,
  useContext,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import DepositCard from "../../../../entities/deposit/ui/DepositCard.jsx";
import DepositDetailModal from "../../../../features/deposit-detail/ui/DepositDetailModal.jsx";
import ContactosModal from "../../../../features/deposit-contacts/ui/ContactosModal.jsx";
import { AuthContext } from "../../../auth/context/AuthContext.jsx";
import { useToast } from "../../../../components/ToastProvider.jsx";
import { toLocalISOString } from "../../../../utils/dateFormatters";
import {
  saveOpenDepositId,
  clearOpenDepositId,
  restoreOpenDeposit,
  PERSISTENCE_CONFIG,
} from "../../../../utils/persistenceHelpers";
import { KanbanToolbar } from "../../../../widgets/deposits-kanban-board/ui/KanbanToolbar.jsx";
import { KanbanColumns } from "../../../../widgets/deposits-kanban-board/ui/KanbanColumns.jsx";
import {
  fetchDepositById,
  pullRezagadosAHoy,
  checkDuplicate,
  confirmDeposit,
} from "../../api/depositsApi.js";
import { useDepositQueue } from "../../hooks/useDepositQueue.js";
import { logDepositEvent } from "../../../../services/depositEventLog.js";
import { getAutoNextPreference } from "../../../../utils/autoNextPreference.js";
import { useDepositLockTimer } from "../../hooks/useDepositLockTimer.js";
import { isNiubizBanco } from "../../components/depositDetailModalHelpers.jsx";
import {
  getKanbanBucket,
  isDepositVisiblyAntiguo,
} from "../../../../utils/depositStatusHelpers";
import {
  KANBAN_COLUMNS as KANBAN_COLUMN_DEFS,
  getSelectedDateFilter,
} from "../../../../widgets/deposits-kanban-board/lib/kanbanHelpers.js";

const ColumnContent = ({ deposits, onCardClick, selectedDepositId }) => {
  if (!deposits || deposits.length === 0) {
    return (
      <div className="text-center text-gray-500 dark:text-zinc-400 py-8 px-4">
        <p className="text-sm">No hay depósitos en este estado.</p>
      </div>
    );
  }
  return (
    <AnimatePresence>
      {deposits.map((deposit) => (
        <motion.div
          key={deposit.id}
          layout
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.2 }}
        >
          <DepositCard
            deposit={deposit}
            onClick={() => onCardClick(deposit)}
            isSelected={selectedDepositId === deposit.id}
          />
        </motion.div>
      ))}
    </AnimatePresence>
  );
};

const normalizeAmountInput = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const cleaned = raw.replace(/[^\d,.-]/g, "");
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized = cleaned;

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma >= 0) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned.replace(/,/g, "");
  }

  const parsed = Number(normalized);
  return Number.isNaN(parsed) ? null : parsed;
};

const KanbanPage = ({
  deposits,
  onUpdateDeposit,
  onTakeDeposit,
  onUnlockDeposit,
  onFetchDepositsByDate,
  onFetchAllDeposits,
  onSelectedDateChange,
  onSelectDate,
  empresas,
  bancos,
  cuentas,
  sucursales,
  personal,
  onOpenVoucherWindow,
  connectionStatus,
  showConnectionStatus = true,
  realtimeActivity,
  workloadAlarmActive = false,
  pendingWorkloadCount = 0,
  workloadThreshold = 12,
  onRequestReplacementHelp = () => {},
  replacementRequestState = {},
  detailPresentationMode = "default",
}) => {
  const { currentUser, users } = useContext(AuthContext);
  const toast = useToast();
  // Confirmación pedida desde el side panel de AppExtension (botón
  // "Confirmar" del panel). Se implementa más abajo (confirmFromPanelRef.current
  // = ...) porque necesita handleUpdateDepositFromModal, que se declara después.
  const confirmFromPanelRef = useRef(null);
  const depositQueue = useDepositQueue({
    deposits,
    cuentas,
    bancos,
    currentUser,
    onTakeDeposit,
    onUnlockDeposit,
    onConfirmFromPanel: (depositId, fields) =>
      confirmFromPanelRef.current
        ? confirmFromPanelRef.current(depositId, fields)
        : Promise.resolve({ ok: false, message: "La pantalla principal todavía está cargando." }),
  });
  // Candado con vencimiento de 4 min: libera proactivamente mis propios
  // depósitos tomados si se pasaron de tiempo sin confirmar (ver
  // useDepositLockTimer.js -- el respaldo real vive en el backend). Si el
  // depósito que justo se liberó es el que está abierto en el modal, hay que
  // cerrarlo también -- si no, se queda mostrando un depósito que ya volvió
  // a "Pendiente" y que cualquier otro usuario puede tomar (más notorio en
  // el panel compacto/extensión, que se queda "colgado" ahí). Se usa un ref
  // para no depender de handleCloseModal (declarado más abajo en este mismo
  // componente) en el array de dependencias del hook.
  const closeModalForAutoUnlockRef = useRef(() => {});
  const handleDepositAutoUnlocked = useCallback((unlockedDeposit) => {
    closeModalForAutoUnlockRef.current(unlockedDeposit);
  }, []);

  useDepositLockTimer({
    deposits,
    currentUser,
    onUnlockDeposit,
    removeFromQueue: depositQueue.removeFromQueue,
    onDepositUnlocked: handleDepositAutoUnlocked,
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [amountSearch, setAmountSearch] = useState("");
  const [branchPersonSearch, setBranchPersonSearch] = useState("");
  // Etiqueta legible del filtro "Persona sucursal" cuando lo puso el chat
  // (ej. el nombre del vendedor en vez de su teléfono).
  const [branchPersonLabel, setBranchPersonLabel] = useState("");
  // Filtro exacto por la cuenta de la app que envió el depósito (lo pone el
  // chat al tocar el nombre del vendedor). Tiene prioridad sobre el texto.
  const [vendedorIdFilter, setVendedorIdFilter] = useState("");
  const depositsRef = useRef(deposits);
  depositsRef.current = deposits;

  // El chat de vendedores (VendorChatWidget) pide filtrar el Kanban por un
  // vendedor al tocar su nombre. Se marca detail.handled para que el chat
  // sepa que el Kanban está abierto y lo aplicó.
  useEffect(() => {
    const handleFilterPerson = (event) => {
      const detail = event?.detail;
      if (!detail?.value) return;
      detail.handled = true;

      // Preferido: por la cuenta que envió el depósito (vendedor_id). Antes se
      // filtraba por teléfono contra el teléfono personal del TRABAJADOR, que
      // puede estar cruzado con el de otra persona y mostraba depósitos ajenos.
      const vendedorId = String(detail.vendedorId || "").toLowerCase();
      if (vendedorId && (depositsRef.current || []).some((d) => d.vendedor_id)) {
        setVendedorIdFilter(vendedorId);
        setBranchPersonSearch("");
        setBranchPersonLabel(String(detail.label || detail.nombre || "Vendedor"));
        return;
      }
      setVendedorIdFilter("");

      // Respaldo (listado sin vendedor_id): se filtra por teléfono; si ningún depósito cargado tiene ese teléfono
      // (el celular del usuario de la app puede no coincidir con el del
      // solicitante), se intenta por nombre.
      const value = String(detail.value).toLowerCase();
      const nombre = String(detail.nombre || "").toLowerCase();
      const coincide = (texto) =>
        (depositsRef.current || []).some(
          (d) =>
            String(d.trabajador?.telefono_origen || "").toLowerCase().includes(texto) ||
            String(d.trabajador?.nombre || "").toLowerCase().includes(texto),
        );
      const finalValue = coincide(value) || !nombre || !coincide(nombre) ? detail.value : detail.nombre;

      setBranchPersonSearch(String(finalValue));
      setBranchPersonLabel(String(detail.label || finalValue));
    };
    window.addEventListener("confirmo:filter-kanban-person", handleFilterPerson);
    return () => window.removeEventListener("confirmo:filter-kanban-person", handleFilterPerson);
  }, []);
  const [filterDateOption, setFilterDateOption] = useState("specific");
  const [specificDate, setSpecificDate] = useState(() => {
    const fecha = toLocalISOString(new Date());
    return fecha;
  });
  const [selectedDeposit, setSelectedDeposit] = useState(null);
  const selectedDepositRef = useRef(null);
  const resolvedFromDetailIdRef = useRef(null);
  const pickNextPendingRef = useRef(null);
  const handleCardClickRef = useRef(null);
  const modalOpenTimeRef = useRef(0);
  const hasRestoredRef = useRef(false);

  // Estados para colapsar/expandir secciones de "En Validación"
  const [showNormales, setShowNormales] = useState(true);
  const [showAntiguos, setShowAntiguos] = useState(true);

  // Estados para colapsar/expandir secciones de "Pendiente"
  const [showPendientesEspeciales, setShowPendientesEspeciales] =
    useState(true);
  const [showPendientesOtros, setShowPendientesOtros] = useState(true);
  const [showPagosConLink, setShowPagosConLink] = useState(true);

  // Estado para modal de contactos
  const [showContactosModal, setShowContactosModal] = useState(false);
  const [selectedValidatorFilter, setSelectedValidatorFilter] = useState(null);
  const [isPullingRezagados, setIsPullingRezagados] = useState(false);
  const isCompactKanban = detailPresentationMode === "compact";

  // Botón "Traer rezagados": solo finanzas/admin, y solo tiene sentido
  // mostrarlo cuando finanzas está mirando el día de hoy (si está viendo
  // otra fecha, no queda claro "a qué día" se estarían trayendo).
  const puedeTraerRezagados =
    currentUser?.user_rol === "finanzas" || currentUser?.user_rol === "admin";
  const hoyKanban = toLocalISOString(new Date());
  const viendoHoy =
    filterDateOption === "today" ||
    (filterDateOption === "specific" && specificDate === hoyKanban);

  const getUserInitials = useCallback((name) => {
    const cleanName = String(name || "").trim();
    if (!cleanName) return "??";

    return (
      cleanName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase() || "??"
    );
  }, []);

  // Fetch deposits cuando cambia la fecha específica (incluyendo montaje inicial)
  useEffect(() => {
    const loadDate = onSelectDate || onFetchDepositsByDate;
    if (!loadDate) {
      return;
    }

    if (filterDateOption === "specific" && specificDate) {
      loadDate(specificDate);
    } else if (filterDateOption === "today") {
      const today = toLocalISOString(new Date());
      loadDate(today);
    } else if (filterDateOption === "all") {
      if (onSelectDate) {
        onSelectDate(null);
      } else if (onFetchAllDeposits) {
        onFetchAllDeposits();
      } else {
        console.warn("⚠️ KANBAN: onFetchAllDeposits no está disponible");
      }
    }
  }, [
    specificDate,
    filterDateOption,
    onSelectDate,
    onFetchDepositsByDate,
    onFetchAllDeposits,
  ]);

  // Notificar a App cuando cambie la fecha seleccionada
  useEffect(() => {
    if (onSelectedDateChange && specificDate) {
      onSelectedDateChange(specificDate);
    }
  }, [specificDate, onSelectedDateChange]);

  // Mantener ref actualizada y registrar tiempo de apertura
  useEffect(() => {
    selectedDepositRef.current = selectedDeposit;
    if (selectedDeposit) {
      modalOpenTimeRef.current = Date.now();

      // Guardar ID del depósito abierto para restaurar después del reload
      saveOpenDepositId(selectedDeposit.id);
    } else {
      // No limpiar automáticamente localStorage aquí
      // Se limpia explícitamente en handleCloseModal cuando el usuario cierra el modal
    }
  }, [selectedDeposit]);

  // Restaurar modal después de page reload
  useEffect(() => {
    // Solo restaurar una vez al cargar
    if (hasRestoredRef.current) return;

    if (deposits && deposits.length > 0) {
      const wasRestored = restoreOpenDeposit(
        deposits,
        setSelectedDeposit,
        selectedDeposit,
      );
      hasRestoredRef.current = true;

      if (wasRestored) {
      } else {
      }
    }
  }, [deposits, selectedDeposit]);

  // Monitor deposits prop changes
  useEffect(() => {}, [deposits]);

  // 👁️ Restaurar modal cuando la pestaña vuelve a estar visible
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        restoreOpenDeposit(deposits, setSelectedDeposit, selectedDeposit);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [deposits, selectedDeposit]);

  // Monitorear cambios en selectedDeposit
  useEffect(() => {}, [selectedDeposit]);

  // CRÍTICO: Sincronizar selectedDeposit cuando deposits cambia (por Realtime)
  useEffect(() => {
    if (selectedDeposit && deposits && deposits.length > 0) {
      // Buscar la versión actualizada del depósito seleccionado
      const updatedDeposit = deposits.find((d) => d.id === selectedDeposit.id);

      if (updatedDeposit) {
        // Verificar si hay cambios reales
        const hasChanges =
          updatedDeposit.es_antiguo !== selectedDeposit.es_antiguo ||
          updatedDeposit.condicion !== selectedDeposit.condicion ||
          updatedDeposit.estado !== selectedDeposit.estado ||
          updatedDeposit.monto !== selectedDeposit.monto ||
          updatedDeposit.pendiente_regularizar !== selectedDeposit.pendiente_regularizar ||
          updatedDeposit.riesgo !== selectedDeposit.riesgo;

        if (hasChanges) {
          // NO reemplazar selectedDeposit entero por updatedDeposit: updatedDeposit
          // sale de `deposits` (GET /v1/deposits, la versión resumida del listado)
          // y mapDeposit() siempre incluye TODAS sus claves aunque sea con null
          // (observaciones, motivo_rechazo, sucursal, trabajador, etc. -- eso solo
          // llega en el detalle completo, GET /v1/deposits/{id}, que ya se pidió
          // por separado más arriba). Un reemplazo completo pisaba ese detalle con
          // los null del listado en cuanto llegaba CUALQUIER actualización realtime
          // mientras el modal seguía abierto -- por eso el motivo de un rechazo
          // desaparecía del modal segundos después de abrirlo. Actualizamos a mano
          // solo los campos que este efecto realmente vigila (los mismos de
          // hasChanges arriba), dejando el resto del detalle ya cargado intacto.
          setSelectedDeposit((prev) =>
            prev && prev.id === updatedDeposit.id
              ? {
                  ...prev,
                  es_antiguo: updatedDeposit.es_antiguo,
                  condicion: updatedDeposit.condicion,
                  estado: updatedDeposit.estado,
                  monto: updatedDeposit.monto,
                  pendiente_regularizar: updatedDeposit.pendiente_regularizar,
                  riesgo: updatedDeposit.riesgo,
                }
              : prev,
          );
        }
      }
    }
  }, [deposits, selectedDeposit]);

  // Detectar cambios de visibilidad de la página
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
      } else {
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // Debounce search term con 300ms de delay
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const filteredDeposits = useMemo(() => {
    if (!deposits || !Array.isArray(deposits)) {
      return [];
    }

    // Debug: mostrar las primeras 5 fechas disponibles
    const fechasDisponibles = deposits.slice(0, 5).map((d) => ({
      id: d.id,
      fecha_solo_date: d.fecha_solo_date,
      fecha_registro: d.fecha_registro?.substring(0, 10),
    }));
    const parsedAmountSearch = normalizeAmountInput(amountSearch);
    const normalizedBranchSearch = branchPersonSearch.toLowerCase().trim();
    const selectedDateFilter = getSelectedDateFilter(
      filterDateOption,
      specificDate,
    );

    const filtered = deposits.filter((deposit) => {
      const lowerCaseSearchTerm = debouncedSearchTerm.toLowerCase();

      const formattedDateTime = new Date(deposit.fecha_registro).toLocaleString(
        "es-ES",
        {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        },
      );

      const matchesSearch =
        !debouncedSearchTerm ||
        (deposit.cliente &&
          deposit.cliente.toLowerCase().includes(lowerCaseSearchTerm)) ||
        (deposit.ruc_cliente &&
          deposit.ruc_cliente.toLowerCase().includes(lowerCaseSearchTerm)) ||
        (deposit.numero_operacion &&
          deposit.numero_operacion
            .toLowerCase()
            .includes(lowerCaseSearchTerm)) ||
        (deposit.sucursal?.nombre &&
          deposit.sucursal.nombre
            .toLowerCase()
            .includes(lowerCaseSearchTerm)) ||
        (deposit.banco?.abreviatura &&
          deposit.banco.abreviatura
            .toLowerCase()
            .includes(lowerCaseSearchTerm)) ||
        (deposit.trabajador?.nombre &&
          deposit.trabajador.nombre
            .toLowerCase()
            .includes(lowerCaseSearchTerm)) ||
        (deposit.moneda &&
          deposit.moneda.toLowerCase().includes(lowerCaseSearchTerm)) ||
        (deposit.monto &&
          deposit.monto.toString().includes(lowerCaseSearchTerm)) ||
        formattedDateTime.includes(lowerCaseSearchTerm);

      const montoValue = Number(deposit.monto);
      const searchAmountText = amountSearch.trim();
      const montoText = deposit.monto != null ? String(deposit.monto) : "";
      const montoFormatted = Number.isFinite(montoValue)
        ? montoValue.toLocaleString("es-ES", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : "";
      const matchesAmount =
        parsedAmountSearch == null ||
        (Number.isFinite(montoValue) &&
          (montoValue === parsedAmountSearch ||
            montoText.includes(searchAmountText) ||
            montoFormatted.includes(searchAmountText) ||
            montoValue.toFixed(2).includes(parsedAmountSearch.toFixed(2))));

      const matchesBranchPerson =
        !normalizedBranchSearch ||
        (deposit.trabajador?.nombre &&
          deposit.trabajador.nombre.toLowerCase().includes(normalizedBranchSearch)) ||
        (deposit.trabajador?.telefono_origen &&
          deposit.trabajador.telefono_origen.toLowerCase().includes(normalizedBranchSearch));

      const matchesVendedor =
        !vendedorIdFilter || String(deposit.vendedor_id || "").toLowerCase() === vendedorIdFilter;

      const matchesDate =
        !selectedDateFilter || deposit.fecha_solo_date === selectedDateFilter;

      return matchesDate && matchesSearch && matchesAmount && matchesBranchPerson && matchesVendedor;
    });

    return filtered;
  }, [deposits, debouncedSearchTerm, amountSearch, branchPersonSearch, vendedorIdFilter]);

  const attendedUsersSummary = useMemo(() => {
    const userList = Array.isArray(users) ? users : [];
    const countsByKey = new Map();

    filteredDeposits.forEach((deposit) => {
      const validatorId = deposit?.validado_por ?? deposit?.validado_por_usuario?.id ?? null;
      // OJO: a propósito NO se cae acá a deposit?.validado_por como nombre --
      // eso es el id crudo (GUID), no un nombre para mostrar. Si no se
      // resuelve un nombre real por ningún lado, mejor mostrar "Usuario"
      // (ver `name` abajo) que un GUID en la pantalla. El fix real de fondo
      // es que `users` (AuthContext) ahora se refresca completo apenas hay
      // sesión (ver AppShell.jsx) y no solo al entrar a "/usuarios" -- así
      // resolvedUser encuentra al validador la gran mayoría de las veces.
      const validatorName = String(
        deposit?.validado_por_usuario?.nombre || deposit?.validado_por_nombre || "",
      ).trim();

      if (!validatorId && !validatorName) return;

      const resolvedUser = validatorId
        ? userList.find((user) => String(user.id) === String(validatorId)) || null
        : null;

      const key = String(resolvedUser?.id || validatorId || validatorName.toLowerCase());
      const name = resolvedUser?.nombre || validatorName || resolvedUser?.usuario || "Usuario";

      const current = countsByKey.get(key) || { key, name, count: 0 };
      current.count += 1;
      current.name = name;
      countsByKey.set(key, current);
    });

    return Array.from(countsByKey.values())
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "es"));
  }, [filteredDeposits, users]);

  const handleValidatorFilterToggle = useCallback((user) => {
    if (!user) return;

    setSelectedValidatorFilter((current) => {
      if (current?.key === user.key) {
        return null;
      }

      return {
        key: user.key,
        name: user.name,
      };
    });
  }, []);

  const clearValidatorFilter = useCallback(() => {
    setSelectedValidatorFilter(null);
  }, []);

  const visibleDeposits = useMemo(() => {
    if (!selectedValidatorFilter) {
      return filteredDeposits;
    }

    const selectedKey = String(selectedValidatorFilter.key || "").toLowerCase();

    return filteredDeposits.filter((deposit) => {
      const validatorId = deposit?.validado_por ?? deposit?.validado_por_usuario?.id ?? null;
      const validatorName = String(
        deposit?.validado_por_usuario?.nombre ||
          deposit?.validado_por_nombre ||
          deposit?.validado_por ||
          "",
      ).trim();

      const depositKey = String(validatorId || validatorName.toLowerCase()).toLowerCase();
      return depositKey === selectedKey;
    });
  }, [filteredDeposits, selectedValidatorFilter]);

  const groupedDeposits = useMemo(() => {
    const grouped = visibleDeposits.reduce((acc, deposit) => {
      // El backend real (Deposito.cs) solo tiene los estados recibido/
      // procesado/rechazado/confirmado — "en_validacion" no existe ahí. Un
      // "procesado" pasa a la columna "En Validación" cuando ya fue tomado
      // (validado_por) O cuando es antiguo (condicion "antiguo"). La regla
      // vive en getKanbanBucket para compartirla con DepositCard.
      const bucket = getKanbanBucket(deposit);

      if (!acc[bucket]) {
        acc[bucket] = [];
      }
      acc[bucket].push(deposit);
      return acc;
    }, {});

    // Ordenar cada grupo
    Object.keys(grouped).forEach((estado) => {
      grouped[estado].sort((a, b) => {
        const dateA = new Date(a.fecha_registro);
        const dateB = new Date(b.fecha_registro);

        // Para "confirmado" y "rechazado": más recientes primero (descendente)
        if (estado === "confirmado" || estado === "rechazado") {
          return dateB - dateA; // Descendente: más recientes arriba
        }

        // Para "pendiente" y "en_validacion": más antiguos primero (ascendente)
        return dateA - dateB; // Ascendente: más antiguos arriba
      });
    });

    return grouped;
  }, [visibleDeposits]);

  // Resumen de la cabecera (maqueta): cuántos depósitos se ven en el tablero
  // y cuánto suman los confirmados, separado por moneda. Solo lectura de lo
  // que ya está cargado, sin llamadas extra.
  const boardSummary = useMemo(() => {
    let pen = 0;
    let usd = 0;
    for (const deposit of groupedDeposits.confirmado || []) {
      const monto = Number(deposit.monto) || 0;
      if (String(deposit.moneda || "").toUpperCase() === "USD") usd += monto;
      else pen += monto;
    }
    return { total: visibleDeposits.length, confirmadoPen: pen, confirmadoUsd: usd };
  }, [groupedDeposits, visibleDeposits]);

  // Separar depósitos en validación en normales y antiguos. Usa
  // isDepositVisiblyAntiguo (no isDepositAntiguo a secas): un depósito
  // "traído a hoy" (ver botón "Traer rezagados a hoy") sigue enrutado acá
  // por getKanbanBucket, pero ya no debe verse en el subgrupo "Antiguos"
  // una vez que su fecha ya es la de hoy -- ver el comentario en
  // depositStatusHelpers.js.
  const validacionSeparated = useMemo(() => {
    const enValidacion = groupedDeposits["en_validacion"] || [];
    return {
      normales: enValidacion.filter((d) => !isDepositVisiblyAntiguo(d)),
      antiguos: enValidacion.filter((d) => isDepositVisiblyAntiguo(d)),
    };
  }, [groupedDeposits]);

  // Separar depósitos pendientes: primero por número de teléfono
  // 981199322 (especiales), luego por pagos con link de Niubiz (se
  // registran como un banco más, sin tocar el esquema de BD -- se
  // identifican por el banco. Asume abreviatura "NIUBIZ"; ajustar si el
  // código real usado al crear el banco difiere), y el resto en "otros".
  const pendientesSeparated = useMemo(() => {
    const pendientes = groupedDeposits["procesado"] || [];

    const esEspecial = (d) => {
      const telefono = d.trabajador?.telefono_origen;
      if (!telefono) return false;
      // Normalizar el teléfono (quitar +51 si lo tiene)
      const telefonoNormalizado = telefono.startsWith("51")
        ? telefono.slice(2)
        : telefono;
      return telefonoNormalizado === "981199322";
    };

    const esPagoConLink = (d) => isNiubizBanco(d.banco);

    const especiales = pendientes.filter((d) => esEspecial(d));
    const pagosConLink = pendientes.filter(
      (d) => !esEspecial(d) && esPagoConLink(d),
    );
    const otros = pendientes.filter(
      (d) => !esEspecial(d) && !esPagoConLink(d),
    );

    return { especiales, pagosConLink, otros };
  }, [groupedDeposits]);

  const handleCardClick = useCallback(
    async (deposit) => {
      // Si este depósito está en la cola de la extensión y el usuario ya
      // corrigió algún campo desde el side panel (fecha, número de
      // operación, importe, moneda, cliente), esos valores editados tienen
      // prioridad sobre los del depósito real -- así "viajan" al formulario
      // del detalle sin que el usuario tenga que volver a tipearlos acá.
      // useDepositForm.js inicializa editableData UNA sola vez por
      // deposit.id leyendo directo de este objeto, así que alcanza con
      // pisar los campos acá antes de abrir el modal.
      //
      // numero_operacion (NO numero_operacion_banco -- vestigio de un
      // sistema anterior que ya no usa ni el backend ni la BD) no es parte
      // de editableData/useDepositForm.js: se lee directo de `deposit` en
      // los lugares de solo lectura (DepositCard, "Nro. Op. Solicitante" en
      // el modal), así que alcanza con pisarlo acá también.
      const queueItem = depositQueue.queueItems.find((item) => item.id === deposit.id);
      const queueEdits = queueItem?.depositData;
      const depositToOpen = queueEdits
        ? {
            ...deposit,
            fecha_deposito: queueEdits.fecha_deposito || deposit.fecha_deposito,
            numero_operacion:
              queueEdits.numero_operacion_solicitante || deposit.numero_operacion,
            monto:
              queueEdits.monto !== undefined && queueEdits.monto !== ""
                ? queueEdits.monto
                : deposit.monto,
            moneda: queueEdits.moneda || deposit.moneda,
            cliente: queueEdits.cliente || deposit.cliente,
            anexo: queueEdits.anexo || deposit.anexo,
            banco_id: queueEdits.bancoId || deposit.banco_id,
          }
        : deposit;

      setSelectedDeposit(depositToOpen);

      // FIX: candado de validacion. El backend no permite que otro usuario
      // confirme/rechace un deposito ya tomado (ValidadoPor seteado), pero el
      // endpoint de lock en si NO revisa si ya esta tomado por alguien mas —
      // asi que la proteccion real vive aqui: si ya vemos "validado_por" de
      // OTRO usuario, ni siquiera intentamos tomarlo (evita pisar el candado).
      const lockedByOther =
        deposit.validado_por &&
        currentUser &&
        String(deposit.validado_por).toLowerCase() !== String(currentUser.id).toLowerCase();

      if (lockedByOther) {
      } else if (deposit.estado === "procesado" && !deposit.validado_por && currentUser) {
        // IMPORTANTE: el candado (POST /lock) se espera ANTES de pedir el
        // detalle completo (GET /v1/deposits/{id}), no en paralelo. Antes
        // ambas llamadas salian al mismo tiempo: si el GET (una simple
        // lectura) tardaba mas en resolver que el POST /lock, su respuesta
        // reflejaba el estado de ANTES del candado (validadoPor: null) y
        // terminaba pisando -por orden de llegada, no por cual dato era mas
        // reciente- el validado_por correcto que ya habia puesto el lock.
        // Al secuenciar (lock primero, detalle despues), el GET siempre se
        // dispara una vez que el candado ya quedo confirmado en la BD.
        const startTime = Date.now();
        const updatedDeposit = await onTakeDeposit(deposit);
        const endTime = Date.now();

        if (updatedDeposit) {
          setSelectedDeposit((prev) =>
            prev && prev.id === deposit.id ? { ...prev, ...updatedDeposit } : prev
          );
        } else {
          console.error(
            "❌ KANBAN: onTakeDeposit devolvió null/undefined - el modal ya fue abierto, pero la toma falló (el hook ya mostró el motivo)",
          );
        }
      }

      fetchDepositById(deposit.id)
        .then((fullDeposit) => {
          if (!fullDeposit) return;
          setSelectedDeposit((prev) => {
            if (!prev || prev.id !== deposit.id) return prev;
            // Reaplicar las ediciones de la cola encima del detalle completo
            // recién llegado: si no, fullDeposit (valores reales del backend)
            // pisaría lo que el usuario corrigió en el side panel.
            return {
              ...prev,
              ...fullDeposit,
              ...(queueEdits
                ? {
                    fecha_deposito: queueEdits.fecha_deposito || fullDeposit.fecha_deposito,
                    numero_operacion:
                      queueEdits.numero_operacion_solicitante || fullDeposit.numero_operacion,
                    monto:
                      queueEdits.monto !== undefined && queueEdits.monto !== ""
                        ? queueEdits.monto
                        : fullDeposit.monto,
                    moneda: queueEdits.moneda || fullDeposit.moneda,
                    cliente: queueEdits.cliente || fullDeposit.cliente,
                    anexo: queueEdits.anexo || fullDeposit.anexo,
                    banco_id: queueEdits.bancoId || fullDeposit.banco_id,
                  }
                : null),
            };
          });
        })
        .catch((error) => {
          console.warn("⚠️ KANBAN: No se pudo obtener el detalle completo del deposito:", error);
        });

    },
    [currentUser, onTakeDeposit, depositQueue],
  );
  handleCardClickRef.current = handleCardClick;

  // Siguiente a abrir: el pendiente más antiguo que nadie tomó, respetando
  // los filtros activos del Kanban (fecha, búsqueda, validador...). Incluye
  // los "antiguos" sin tomar, que viven en la columna En Validación.
  pickNextPendingRef.current = (excludeId) => {
    const candidatos = [
      ...(groupedDeposits["procesado"] || []),
      ...(groupedDeposits["en_validacion"] || []),
    ].filter((d) => d.id !== excludeId && d.estado === "procesado" && !d.validado_por);
    candidatos.sort((a, b) => new Date(a.fecha_registro) - new Date(b.fecha_registro));
    return candidatos[0] || null;
  };

  // Trae a "hoy" los depósitos que quedaron "procesado" (pendientes) de días
  // anteriores -- típicamente rezagados que llegaron después del horario de
  // oficina y nadie llegó a revisar. El backend les actualiza fecha_registro
  // al momento del click y los marca condicion="antiguo". Solo finanzas/admin.
  const handlePullRezagados = useCallback(async () => {
    if (isPullingRezagados) return;
    setIsPullingRezagados(true);
    try {
      const { movedCount } = await pullRezagadosAHoy();
      if (!movedCount) {
        toast.info("No hay depósitos rezagados para traer a hoy.");
        return;
      }
      toast.success(
        `Se ${movedCount === 1 ? "trajo" : "trajeron"} ${movedCount} depósito${movedCount === 1 ? "" : "s"} rezagado${movedCount === 1 ? "" : "s"} a hoy.`,
      );
      await onFetchDepositsByDate?.(hoyKanban);
    } catch (error) {
      toast.error(`No se pudo traer los rezagados: ${error.message}`);
    } finally {
      setIsPullingRezagados(false);
    }
  }, [hoyKanban, isPullingRezagados, onFetchDepositsByDate, toast]);

  // Envuelve onUpdateDeposit: cuando el depósito que estaba en el panel
  // lateral llega a un estado final (confirmado O rechazado), lo saca del
  // panel. Antes solo se sacaba al confirmar; un rechazo dejaba el item
  // fantasma en el panel lateral aunque el depósito ya hubiera cambiado de
  // estado.
  const handleUpdateDepositFromModal = useCallback(
    (updatedDeposit, options) => {
      onUpdateDeposit(updatedDeposit, options);

      const isFinalState =
        updatedDeposit?.estado === "confirmado" || updatedDeposit?.estado === "rechazado";
      if (!isFinalState) return;
      // Recordar que ESTE depósito se resolvió desde el detalle: al cerrarse
      // el detalle, si la casilla "Abrir el siguiente pendiente" está
      // marcada, se abre el siguiente (ver handleCloseModal).
      resolvedFromDetailIdRef.current = updatedDeposit.id;
      if (!depositQueue.queuedIds.has(updatedDeposit.id)) return;

      depositQueue.removeFromQueue(updatedDeposit.id);
    },
    [onUpdateDeposit, depositQueue],
  );

  const handleCloseModal = useCallback(() => {
    const now = Date.now();
    const timeSinceOpen = now - modalOpenTimeRef.current;

    // Ignorar cierres que ocurren menos del tiempo mínimo después de abrir
    // Esto previene cierres accidentales/automáticos
    if (timeSinceOpen < PERSISTENCE_CONFIG.MIN_MODAL_OPEN_TIME) {
      return;
    }

    // Limpiar localStorage ya que el usuario cerró explícitamente el modal
    clearOpenDepositId();

    // Si el usuario cierra SIN confirmar ni rechazar y todavía tiene el candado
    // (validado_por === el mismo usuario, estado sigue "procesado"), lo
    // liberamos para que otro pueda tomarlo y el depósito vuelva a "Pendiente".
    // Ya no se fuerza a que permanezca en "En Validación" al cerrar el modal.
    const depositBeingClosed = selectedDepositRef.current;
    if (depositBeingClosed && onUnlockDeposit) {
      void onUnlockDeposit(depositBeingClosed);
    }

    // Si además estaba en la cola del panel lateral, se saca de ahí también
    // -- si no, quedaba como un item fantasma que ya no tiene el candado que
    // lo protegía (otro usuario podría tomarlo mientras sigue "en cola" acá).
    if (depositBeingClosed && depositQueue.queuedIds.has(depositBeingClosed.id)) {
      depositQueue.removeFromQueue(depositBeingClosed.id);
    }

    setSelectedDeposit(null);

    // "Abrir el siguiente pendiente al terminar": solo si el detalle se
    // cerró porque se confirmó/rechazó (no al cerrar sin decidir).
    const resolvedId = resolvedFromDetailIdRef.current;
    resolvedFromDetailIdRef.current = null;
    if (depositBeingClosed && resolvedId === depositBeingClosed.id && getAutoNextPreference()) {
      const next = pickNextPendingRef.current?.(depositBeingClosed.id);
      if (next) {
        handleCardClickRef.current?.(next);
      } else {
        toast.info?.("No quedan depósitos pendientes por tomar.");
      }
    }
  }, [onUnlockDeposit, depositQueue, toast]);

  // Implementación real de closeModalForAutoUnlockRef (ver useDepositLockTimer
  // más arriba): a diferencia de handleCloseModal, acá NO se vuelve a llamar
  // onUnlockDeposit ni removeFromQueue -- el timer que disparó esto ya los
  // hizo (ver useDepositLockTimer.js). Se reasigna en cada render para que
  // siempre vea el selectedDeposit actual sin tener que declarar esta función
  // más arriba en el archivo (antes de que exista clearOpenDepositId/etc en
  // orden de lectura no importa, pero sí importaría en un array de deps).
  closeModalForAutoUnlockRef.current = (unlockedDeposit) => {
    console.debug("[lock-timer] callback de auto-cierre, comparando:", {
      unlockedId: unlockedDeposit.id,
      selectedId: selectedDepositRef.current?.id,
      match: selectedDepositRef.current?.id === unlockedDeposit.id,
    });
    if (selectedDepositRef.current?.id !== unlockedDeposit.id) return;
    clearOpenDepositId();
    setSelectedDeposit(null);
  };

  // Confirmar desde el side panel de AppExtension. Mismas validaciones que el
  // botón Confirmar del detalle (useDepositActions.js): campos obligatorios,
  // número de tarjeta si es Niubiz, anexo vs. moneda y duplicados; luego
  // POST /confirm con la sesión de esta página. Los datos vienen del panel
  // (lo que el usuario dejó en sus campos); lo que falte se toma del depósito.
  // Se reasigna en cada render para ver siempre deposits/bancos/usuario actuales.
  confirmFromPanelRef.current = async (depositId, fields = {}) => {
    if (!currentUser) {
      return { ok: false, message: "No hay una sesión iniciada en la pantalla principal." };
    }

    let deposit = (deposits || []).find((d) => String(d.id) === String(depositId));
    if (!deposit) {
      try {
        deposit = await fetchDepositById(depositId);
      } catch {
        deposit = null;
      }
    }
    if (!deposit) {
      return { ok: false, message: "No se encontró el depósito en la pantalla principal." };
    }
    if (deposit.estado !== "procesado") {
      return { ok: false, message: `El depósito ya no está pendiente (estado: ${deposit.estado}).` };
    }
    if (
      deposit.validado_por &&
      String(deposit.validado_por).toLowerCase() !== String(currentUser.id).toLowerCase()
    ) {
      return { ok: false, message: "Este depósito está siendo validado por otro usuario." };
    }

    const data = {
      anexo: String(fields.anexo || deposit.anexo || "").trim(),
      numeroOperacion: String(fields.numeroOperacion || deposit.numero_operacion || "").trim(),
      empresaId: fields.empresaId || deposit.empresa_id || deposit.empresa?.id || "",
      bancoId: fields.bancoId || deposit.banco_id || deposit.banco?.id || "",
      monto: fields.monto !== undefined && fields.monto !== "" ? fields.monto : deposit.monto,
      moneda: fields.moneda || deposit.moneda || "",
      fechaDeposito: fields.fechaDeposito || deposit.fecha_deposito || "",
      cliente: fields.cliente || deposit.cliente || "",
      numeroTarjeta: String(fields.numeroTarjeta || deposit.numero_tarjeta || "").trim(),
    };

    const banco =
      (bancos || []).find((b) => String(b.id).toLowerCase() === String(data.bancoId).toLowerCase()) ||
      deposit.banco;
    const missing = [];
    if (!data.empresaId) missing.push("Empresa");
    if (!data.bancoId) missing.push("Banco");
    if (!data.anexo) missing.push("Anexo");
    if (!data.moneda) missing.push("Moneda");
    if (data.monto === undefined || data.monto === null || data.monto === "") missing.push("Importe");
    if (!data.numeroOperacion) missing.push("Nro. operación");
    if (!data.fechaDeposito) missing.push("Fecha");
    if (isNiubizBanco(banco) && !data.numeroTarjeta) missing.push("Número de tarjeta");
    if (missing.length > 0) {
      return { ok: false, message: `Faltan datos: ${missing.join(", ")}.` };
    }

    const expectedMoneda = { MN: "PEN", ME: "USD" }[data.anexo.toUpperCase().slice(-2)];
    if (expectedMoneda && expectedMoneda !== data.moneda) {
      return { ok: false, message: `El anexo ${data.anexo} no corresponde a la moneda ${data.moneda}.` };
    }

    try {
      const dup = await checkDuplicate({
        monto: data.monto,
        moneda: data.moneda,
        numeroOperacion: data.numeroOperacion,
        excludeId: deposit.id,
      });
      if (dup?.error) {
        return { ok: false, message: `No se pudo comprobar duplicados: ${dup.error}` };
      }
      if (Array.isArray(dup?.duplicates) && dup.duplicates.length > 0) {
        const donde = dup.duplicates
          .map((d) => d?.sucursal?.nombre || (typeof d?.sucursal === "string" ? d.sucursal : ""))
          .filter(Boolean);
        return {
          ok: false,
          message:
            `DUPLICADO: ya hay ${dup.duplicates.length} depósito(s) confirmado(s) con el mismo importe, moneda y nro. de operación` +
            (donde.length ? ` (sucursal: ${[...new Set(donde)].join(", ")})` : "") +
            ". No se confirmó. Revísalo en la pantalla principal.",
        };
      }

      await confirmDeposit(deposit.id, data);
    } catch (error) {
      return { ok: false, message: error?.message || "No se pudo confirmar el depósito." };
    }

    // Mismo estado local que deja el Confirmar del detalle. handleUpdateDepositFromModal
    // además saca el depósito del panel lateral (estado final).
    handleUpdateDepositFromModal(
      {
        ...deposit,
        estado: "confirmado",
        motivo_rechazo: null,
        validado_por: currentUser.id,
        fecha_validacion: new Date().toISOString(),
        empresa_id: data.empresaId,
        banco_id: data.bancoId,
        anexo: data.anexo,
        monto: Number(data.monto),
        moneda: data.moneda,
        numero_operacion: data.numeroOperacion,
        fecha_deposito: data.fechaDeposito,
        cliente: data.cliente,
        numero_tarjeta: data.numeroTarjeta || deposit.numero_tarjeta || null,
      },
      { skipPersist: true },
    );

    // Si su detalle estaba abierto acá, se cierra (sin "unlock": ya está
    // confirmado), así el usuario no tiene que volver a esta pantalla.
    if (selectedDepositRef.current?.id === deposit.id) {
      clearOpenDepositId();
      setSelectedDeposit(null);
    }

    // Bitácora: el backend ya registra "confirmado"; acá se deja constancia
    // de que vino del panel de la extensión (sin abrir el detalle).
    logDepositEvent(deposit.id, "accion", { metadata: { accion: "confirmar_desde_extension" } });
    toast.success(`Depósito ${data.numeroOperacion} confirmado desde el panel lateral.`);
    return { ok: true, message: "Depósito confirmado." };
  };

  return (
    <>
      <div className="min-h-full p-6 flex flex-col bg-gray-50 dark:bg-zinc-950 lg:h-full">
        <KanbanToolbar
          isCompactKanban={isCompactKanban}
          showConnectionStatus={showConnectionStatus}
          connectionStatus={connectionStatus}
          attendedUsersSummary={attendedUsersSummary}
          selectedValidatorFilter={selectedValidatorFilter}
          handleValidatorFilterToggle={handleValidatorFilterToggle}
          clearValidatorFilter={clearValidatorFilter}
          setShowContactosModal={setShowContactosModal}
          specificDate={specificDate}
          setSpecificDate={setSpecificDate}
          onSelectDate={onSelectDate}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          filterDateOption={filterDateOption}
          setFilterDateOption={setFilterDateOption}
          amountSearch={amountSearch}
          setAmountSearch={setAmountSearch}
          // Con filtro por cuenta (desde el chat) el chip muestra el nombre del
          // vendedor; al quitarlo o editar el texto, se vuelve al filtro normal.
          branchPersonSearch={vendedorIdFilter ? branchPersonLabel || "Vendedor" : branchPersonSearch}
          setBranchPersonSearch={(value) => {
            // Si se edita/limpia a mano, la etiqueta del chat ya no aplica.
            setVendedorIdFilter("");
            setBranchPersonSearch(value);
            setBranchPersonLabel("");
          }}
          branchPersonLabel={branchPersonLabel}
          onFetchDepositsByDate={onFetchDepositsByDate}
          puedeTraerRezagados={puedeTraerRezagados}
          viendoHoy={viendoHoy}
          isPullingRezagados={isPullingRezagados}
          onPullRezagados={handlePullRezagados}
          boardSummary={boardSummary}
        />

        <KanbanColumns
          columns={KANBAN_COLUMN_DEFS}
          groupedDeposits={groupedDeposits}
          validacionSeparated={validacionSeparated}
          pendientesSeparated={pendientesSeparated}
          showNormales={showNormales}
          setShowNormales={setShowNormales}
          showAntiguos={showAntiguos}
          setShowAntiguos={setShowAntiguos}
          showPendientesEspeciales={showPendientesEspeciales}
          setShowPendientesEspeciales={setShowPendientesEspeciales}
          showPendientesOtros={showPendientesOtros}
          setShowPendientesOtros={setShowPendientesOtros}
          showPagosConLink={showPagosConLink}
          setShowPagosConLink={setShowPagosConLink}
          handleCardClick={handleCardClick}
          selectedDepositId={selectedDeposit?.id}
          realtimeActivity={realtimeActivity}
        />
      </div>
      <AnimatePresence>
        {selectedDeposit && (
          <DepositDetailModal
            deposit={selectedDeposit}
            onClose={handleCloseModal}
            onUpdateDeposit={handleUpdateDepositFromModal}
            empresas={empresas}
            bancos={bancos}
            cuentas={cuentas}
            sucursales={sucursales}
            personal={personal}
            allDeposits={deposits}
            onOpenVoucherWindow={onOpenVoucherWindow}
            presentationMode={detailPresentationMode}
            showAutoNextOption
            queueItem={depositQueue.queueItems.find((item) => item.id === selectedDeposit.id)}
          />
        )}
        {showContactosModal && (
          <ContactosModal onClose={() => setShowContactosModal(false)} />
        )}
      </AnimatePresence>
    </>
  );
};

export default KanbanPage;
