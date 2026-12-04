import {
  getBancoOptions,
  getCuentasBancariasForEmpresa,
} from "../../deposits/utils/depositQueueCatalogHelpers.js";
import { useDepositForm } from "../hooks/useDepositForm.js";
import { useDepositActions } from "../hooks/useDepositActions.js";
import { useDepositSql } from "../hooks/useDepositSql.js";
import { useDepositEventTracking } from "../hooks/useDepositEventTracking.js";
import { getAutoNextPreference, setAutoNextPreference } from "../../../utils/autoNextPreference.js";
import { DepositVoucherPanel } from "./DepositVoucherPanel.jsx";
import ZoomableVoucherImage from "./ZoomableVoucherImage.jsx";
import { DepositFormPanel } from "./DepositFormPanel.jsx";
import { campoVerificacion, claseSegunAccion, motivoVisible } from "../../deposits/utils/verificacionOcrHelpers.js";
import { searchActiveTab } from "../lib/activeTabSearch.js";
import {
  fetchCuentas,
  markDepositForRegularize,
  unmarkDepositForRegularize,
  financeRegularizeImage,
  markDepositAntiguo,
  unmarkDepositAntiguo,
  fetchRechazosHistorial,
  getRechazoHistorialImagenUrl,
} from "../../deposits/api/depositsApi.js";
import RegularizeImageModal from "../../deposits/components/RegularizeImageModal.jsx";
import ConfirmedDepositAdminPanel from "./ConfirmedDepositAdminPanel.jsx";
import { useEscapeClose } from "../../../hooks/useEscapeClose.js";
import React, {
  useState,
  useEffect,
  useContext,
  useMemo,
  useCallback,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { AuthContext } from "../../auth/context/AuthContext.jsx";
import { apiGet, apiPost, apiPut } from "../../../services/backendApi.js";
import { isDepositAntiguo } from "../../../utils/depositStatusHelpers.js";
import {
  X, User, Building2, CreditCard, Calendar, Clock, DollarSign, ArrowLeftRight,
  CheckCircle, XCircle, AlertCircle, FileText, Hash, Building, Info,
  Search, Loader2, Ban, MessageSquare, PanelRightOpen, Save, Fingerprint,
  Eye, AlertTriangle, Phone, FileDown, ExternalLink, UploadCloud, RotateCw,
  Hourglass,
} from "lucide-react";
import { getDepositLockRemainingMs, formatLockRemaining } from "../../../utils/depositLockHelpers.js";
import RejectionModal from "../../../components/RejectionModal";
import GoogleDrivePicker from "../../../components/GoogleDrivePicker.jsx";
import {
  ContactDetailsPortal,
  DuplicateDepositsPortal,
  FloatingVoucherPortal,
  NoDuplicatePortal,
} from "./DepositDetailOverlays.jsx";
import {
  formatCompactMoney,
  formatDepositDateTime,
} from "../lib/depositDetailFormatters.js";
import {
  CompactFieldCard,
  FALLBACK_VOUCHER_PREVIEW,
  FormRow,
  SQL_CORTADO_COLUMNS,
  SQL_MOVEMENTS_COLUMNS,
  formatSqlDateDDMMYYYY,
  formatSqlMovementDate,
  getReplyMessageIdFromDeposit,
  getSqlMovementSelectionLabel,
  getSqlPeriodRangeFromYYYYMM,
  getSqlServerCompanyConfigFromEmpresaId,
  getSqlServerDefaultRange,
  getMovimientosBancariosEmpresaCodigo,
  getMovimientosBancariosDefaultRange,
  getStatusInfo,
  getYYYYMMFromDate,
  isNiubizBanco,
  normalizeDateForInput,
  normalizeDepositCurrency,
  normalizeSqlServerRow,
  renderSqlCell,
} from "../../deposits/components/depositDetailModalHelpers.jsx";

// Etiquetas legibles para el aviso de anexoMonedaWarning (ver useDepositForm.js).
const MONEDA_LABEL = { PEN: "Soles (PEN)", USD: "Dólares (USD)" };

// YYYY-MM-DD en horario local (no UTC) -- coincide con lo que espera un
// <input type="date">. Mismo criterio que getTodayDateInputValue en
// AppExtension/sidepanel.js.
function getTodayDateInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * DepositDetailModal — Refactorizado
 *
 * BUGS CORREGIDOS:
 * - empresa_id / banco_id: usa fallback deposit.empresa_id (campo plano) cuando
 *   el backend/WebSocket no incluye el objeto empresa anidado completo.
 * - lastInitializedDepositId (useRef): evita que el WebSocket sobreescriba
 *   lo que el usuario ya seleccionó manualmente en Empresa, Banco o Anexo.
 * - Anexos: cargados desde el backend (fetchCuentas) en lugar del prop vacío.
 * - Select de Anexo: ya no está disabled por lista vacía.
 *
 * TODO (refactor incremental — hooks ya creados en hooks/):
 *   useDepositForm.js   → estado del formulario
 *   useDepositActions.js → confirmar / rechazar
 *   useDepositSql.js    → SQL movements / cortado
 */

// Ícono acorde a la acción de verificación OCR, usado junto a
// motivoVisible() en el panel compacto (mismo criterio que
// DepositFormPanel.jsx en el modo default, ver VerificacionIcon ahí).
const CompactVerificacionIcon = ({ accion }) => {
  if (accion === "ninguna")
    return <CheckCircle className="h-3 w-3 shrink-0 text-green-600 dark:text-green-400" />;
  if (accion === "revision_manual")
    return <AlertTriangle className="h-3 w-3 shrink-0 text-red-600 dark:text-red-400" />;
  if (accion === "auto_corregido")
    return <Info className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />;
  return null;
};

const DepositDetailModal = ({
  deposit,
  onClose,
  onUpdateDeposit,
  empresas,
  bancos,
  cuentas,
  allDeposits = [],
  onOpenVoucherWindow,
  editMode = "full",
  presentationMode = "default",
  queueItem,
  // Solo el Kanban sabe abrir "el siguiente pendiente": muestra la casilla.
  showAutoNextOption = false,
}) => {
  if (!deposit) return null;
  const isCompactPresentation = presentationMode === "compact";

  // Lado del voucher en el detalle (vista normal): preferencia de CADA
  // usuario, guardada en este navegador. Por defecto a la izquierda.
  const VOUCHER_SIDE_KEY = "confirmo-voucher-side";
  const [voucherSide, setVoucherSide] = useState(() => {
    try {
      return localStorage.getItem(VOUCHER_SIDE_KEY) === "right" ? "right" : "left";
    } catch {
      return "left";
    }
  });
  const toggleVoucherSide = () => {
    setVoucherSide((prev) => {
      const next = prev === "left" ? "right" : "left";
      try {
        localStorage.setItem(VOUCHER_SIDE_KEY, next);
      } catch {
        // sin localStorage: solo dura esta sesión
      }
      return next;
    });
  };
  const voucherOnRight = voucherSide === "right";
  const shouldUseDuplicateModals = isCompactPresentation;
  const { currentUser, users } = useContext(AuthContext);
  const isBackendConnected = !!currentUser;

  // Bitácora de horas-hombre: tiempo con el detalle abierto (total, visible
  // y activo) y acciones clave. Ver useDepositEventTracking.js.
  const { trackAction } = useDepositEventTracking(deposit, {
    presentacion: isCompactPresentation ? "compacta" : "default",
  });

  // 1. Hook de Formulario
  const {
    editableData,
    setEditableData,
    filteredAnexos,
    selectedMoneda,
    selectedBanco,
    activeEmpresas,
    activeBancos,
    voucherUrl: displayVoucherUrl,
    verificacionOcr,
    handleChange,
    handleFileSelect,
    handleFileSelectFromPicker,
    isDetailLoaded,
    anexoMonedaWarning,
  } = useDepositForm({ deposit, empresas, bancos, queueItem });

  // 2. Hook de Acciones
  const {
    isChecking,
    isProcessing,
    isSending,
    checkResult,
    invalidateDuplicateCheck,
    duplicateDeposits,
    isRejectionModalOpen,
    setIsRejectionModalOpen,
    dateReviewWarning,
    canConfirm,
    canCheckDuplicates,
    handleCheckDuplicates,
    handleConfirmDeposit,
    handleConfirmRejection,
    handleRestoreToPending,
    handleSaveChanges,
  } = useDepositActions({
    deposit,
    editableData,
    selectedMoneda,
    selectedBanco,
    currentUser,
    empresas,
    bancos,
    allDeposits,
    onUpdateDeposit,
    onClose
  });

  // 3. Hook de SQL
  const {
    isSqlMovementsModalOpen,
    setIsSqlMovementsModalOpen,
    sqlMovementsLoading,
    sqlMovementsError,
    sqlMovementsActionMessage,
    setSqlMovementsActionMessage,
    sqlMovementsRows,
    sqlMovementsMeta,
    sqlCortadoLoading,
    sqlCortadoError,
    sqlCortadoRows,
    sqlCortadoMeta,
    sqlMovementsSearch,
    setSqlMovementsSearch,
    sqlMovementsEmpresa,
    setSqlMovementsEmpresa,
    sqlMovementsFechaDesde,
    setSqlMovementsFechaDesde,
    sqlMovementsFechaHasta,
    setSqlMovementsFechaHasta,
    sqlCortadoPeriod,
    setSqlCortadoPeriod,
    sqlCortadoNroOperacionFilter,
    setSqlCortadoNroOperacionFilter,
    sqlCortadoBancoFilter,
    setSqlCortadoBancoFilter,
    sqlCortadoFechaFilter,
    setSqlCortadoFechaFilter,
    sqlCortadoImporteFilter,
    setSqlCortadoImporteFilter,
    sqlCortadoPage,
    setSqlCortadoPage,
    sqlCortadoPageSize,
    sqlCortadoTotalCount,
    setSqlCortadoTotalCount,
    sqlActiveTab,
    setSqlActiveTab,
    sqlSelectedMovement,
    sqlSelectedMovementId,
    sqlSelectionToast,
    isSqlLoading,
    closeSqlMovementsModal,
    loadSqlMovements,
    loadSqlCortado,
    exportSqlMovementsToExcel,
    exportSqlCortadoToExcel,
    handleSelectSqlMovement,
    handleSelectSqlCortado,
    persistSelectedSqlTipoIfNeeded,
    executeSqlMovementSelection,
  } = useDepositSql({
    empresaId: editableData.empresa_id,
    empresas,
    deposit,
    editableData,
    setEditableData,
    selectedMoneda
  });

  // Utilidades que usaba el modal
  const openSqlMovementsModal = () => {
    trackAction("consulta_sql");
    setIsSqlMovementsModalOpen(true);
  };

  const [isNoDuplicateModalOpen, setIsNoDuplicateModalOpen] = useState(false);
  const [isDuplicatesModalOpen, setIsDuplicatesModalOpen] = useState(false);
  const [duplicateModalMode, setDuplicateModalMode] = useState("none");
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [duplicateStoreDataSnapshot, setDuplicateStoreDataSnapshot] = useState("");
  // Estado del selector de Google Drive (se referenciaba en la vista compacta
  // sin estar definido, lo que rompía el modal en móvil).
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  // Cuenta regresiva del candado de 4 min (mismo dato que ya muestra la
  // tarjeta del Kanban, DepositCard.jsx, pero acá no se veía nada -- el
  // usuario no tenía forma de saber cuánto le quedaba antes de que
  // useDepositLockTimer.js liberara el depósito y cerrara este modal solo).
  const [lockRemainingMs, setLockRemainingMs] = useState(null);
  useEffect(() => {
    const isMine =
      deposit?.estado === "procesado" &&
      currentUser &&
      String(deposit?.validado_por || "").toLowerCase() === String(currentUser.id).toLowerCase();
    if (!isMine || !deposit?.fecha_bloqueo) {
      setLockRemainingMs(null);
      return undefined;
    }
    const tick = () => setLockRemainingMs(getDepositLockRemainingMs(deposit));
    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [deposit?.estado, deposit?.validado_por, deposit?.fecha_bloqueo, currentUser]);

  // Modal propio de confirmación (panel compacto Y modal completo): reemplaza
  // los window.alert() que usaba handleConfirmDeposit -- además de que
  // alert() no se ve de forma confiable en un side panel de Chrome, es un
  // diálogo nativo con el nombre de la extensión en el título, no algo que
  // se sienta parte de la app. A diferencia de un toast que desaparece solo,
  // este se queda centrado en pantalla hasta que el usuario lo cierra
  // ("Aceptar" o clic afuera).
  const [compactActionToast, setCompactActionToast] = useState(null);

  // Aviso cuando el Anexo elegido no coincide con la Moneda ya seleccionada
  // (ver anexoMonedaWarning en useDepositForm.js -- "MN" = Soles, "ME" =
  // Dólares). Objeto nuevo en cada aviso real, así este efecto no reabre el
  // mismo mensaje en cada render.
  useEffect(() => {
    if (!anexoMonedaWarning) return;
    showCompactToast(
      `⚠️ Anexo "${anexoMonedaWarning.anexo}" es de ${MONEDA_LABEL[anexoMonedaWarning.expectedMoneda] || anexoMonedaWarning.expectedMoneda}, pero la moneda elegida es ${MONEDA_LABEL[anexoMonedaWarning.currentMoneda] || anexoMonedaWarning.currentMoneda}.`,
      "warning",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anexoMonedaWarning]);

  // Aviso cuando la Fecha depósito no es la de hoy (ver dateReviewWarning en
  // useDepositActions.js) -- se dispara al tocar "Duplicados". No bloquea
  // nada, solo pide revisar (hay depósitos legítimos de días anteriores).
  useEffect(() => {
    if (!dateReviewWarning) return;
    showCompactToast(`⚠️ La fecha de depósito (${dateReviewWarning.fecha}) no es la de hoy. Revisala antes de continuar.`, "warning");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateReviewWarning]);

  // tone "warning" (anexoMonedaWarning / dateReviewWarning más arriba) NO se
  // cierran solos -- son avisos/errores que hay que leer con atención y
  // decidir algo (revisar el anexo, revisar la fecha, corregir el error de
  // duplicados/confirmar), no algo para pasar de largo. Solo "success"
  // (confirmar/rechazar OK) se sigue cerrando solo a los 4s como antes.
  const showCompactToast = (message, tone = "success") => {
    setCompactActionToast({ message, tone });
    if (tone !== "success") return;
    setTimeout(() => {
      setCompactActionToast((current) => (current?.message === message ? null : current));
    }, 4000);
  };
  const closeCompactToast = () => setCompactActionToast(null);

  // Lleva el foco (y hace scroll) al campo real cuando el usuario hace click
  // en un ítem del aviso "Campos requeridos faltantes" -- antes había que
  // buscar el campo a ojo en el panel de arriba. Los ids field-* se definen
  // en DepositFormPanel.jsx.
  const focusMissingField = (fieldId) => {
    const el = document.getElementById(fieldId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  // Wrapper compartido por los 3 botones de "Confirmar" (panel compacto,
  // popup "Sin duplicados" del modal completo, y el botón directo del modal
  // completo): todos dependen de este mismo toast en vez de window.alert().
  // closeOnSuccess es una función opcional (p. ej. cerrar el popup de
  // duplicados) que se llama solo si la confirmación salió bien.
  const handleConfirmDepositWithFeedback = async (closeOnSuccess) => {
    const result = await handleConfirmDeposit();
    if (result?.success) {
      closeOnSuccess?.();
      showCompactToast("✅ Depósito confirmado exitosamente.", "success");
      // Con "Abrir el siguiente pendiente al terminar" marcado, el detalle se
      // cierra solo (normalmente queda abierto para poder Regularizar) y el
      // Kanban abre el siguiente. La pausa deja ver el aviso de éxito.
      if (showAutoNextOption && getAutoNextPreference()) {
        setTimeout(() => onClose(), 600);
      }
    } else if (result?.error) {
      showCompactToast(`❌ ${result.error}`, "error");
    }
  };

  // Wrapper para los 2 botones "Duplicados" (panel compacto y modal
  // completo): si handleCheckDuplicates corta el flujo antes de buscar de
  // verdad (campos incompletos, anexo/moneda que no coinciden, o el dato de
  // la cuenta no aparece en la pestaña activa -- ver Validacion.xlsx /
  // anexoValidationRules.js), se muestra en el mismo modal de error que ya
  // se usa para confirmar/rechazar, además del mensaje que ya queda en la
  // barra de estado.
  const handleCheckDuplicatesWithFeedback = async () => {
    trackAction("comprobar_duplicados");
    const result = await handleCheckDuplicates();
    if (result?.blocked) {
      showCompactToast(`❌ ${result.message}`, "error");
    }
  };

  // Cierre con tecla Escape del modal raíz (ver hooks/useEscapeClose.js).
  useEscapeClose(onClose);

  // Sub-modales inline en modo compacto: se montan después que el modal raíz,
  // así que la pila de useEscapeClose ya prioriza el de "más arriba" solo.
  useEscapeClose(() => setIsContactModalOpen(false), isContactModalOpen);
  useEscapeClose(() => {
    setDuplicateModalMode("none");
    setIsNoDuplicateModalOpen(false);
  }, duplicateModalMode === "no_duplicate");
  useEscapeClose(() => {
    setDuplicateModalMode("none");
    setIsDuplicatesModalOpen(false);
  }, duplicateModalMode === "duplicate");

  // Regularizar voucher (solo finanzas/admin, independiente del Estado): el
  // mismo flujo que ya existe en el listado de tabla (TablePage), pero
  // disponible aca tambien porque el Kanban abre el detalle SIEMPRE a traves
  // de este modal (no tiene un listado propio donde marcar la fila).
  const userRolForRegularize = currentUser?.user_rol || "";
  const canRegularize = userRolForRegularize === "finanzas" || userRolForRegularize === "admin";
  const [isMarkingRegularize, setIsMarkingRegularize] = useState(false);
  const [showRegularizeUpload, setShowRegularizeUpload] = useState(false);

  const handleMarkRegularize = async () => {
    if (!canRegularize || isMarkingRegularize) return;
    if (!window.confirm("¿Marcar este depósito para regularizar el voucher?")) return;

    setIsMarkingRegularize(true);
    try {
      await markDepositForRegularize(deposit.id);
      onUpdateDeposit({ ...deposit, pendiente_regularizar: true }, { skipPersist: true });
    } catch (error) {
      alert(`No se pudo marcar el depósito: ${error.message}`);
    } finally {
      setIsMarkingRegularize(false);
    }
  };

  const handleUnmarkRegularize = async () => {
    if (!canRegularize || isMarkingRegularize) return;
    if (!window.confirm("¿Quitar la marca de regularizar de este depósito?")) return;

    setIsMarkingRegularize(true);
    try {
      await unmarkDepositForRegularize(deposit.id);
      onUpdateDeposit({ ...deposit, pendiente_regularizar: false }, { skipPersist: true });
    } catch (error) {
      alert(`No se pudo desmarcar el depósito: ${error.message}`);
    } finally {
      setIsMarkingRegularize(false);
    }
  };

  // Sube el archivo nuevo via PUT /finance-regularize-image. No cambia
  // Estado ni encola nada al python-worker -- solo reemplaza el archivo. La
  // URL del voucher (endpoint redirect estable) no necesita actualizarse.
  const handleSubmitRegularizeImage = async (imagenBase64) => {
    await financeRegularizeImage(deposit.id, imagenBase64);
    onUpdateDeposit({ ...deposit, pendiente_regularizar: false }, { skipPersist: true });
    setShowRegularizeUpload(false);
  };

  // Historial de rechazos-regularizados (solo finanzas/admin): cada vez que
  // el vendedor regulariza un depósito rechazado desde la app (PUT
  // /{id}/regularize), api-bridge guarda una fila con el voucher/motivo que
  // causó el rechazo, ANTES de que se pisen con los datos nuevos. Esto es
  // distinto del flujo de "Regularizar" de más arriba (ese es manual, vía
  // pendiente_regularizar). Se carga una sola vez por depósito abierto.
  const [rechazosHistorial, setRechazosHistorial] = useState([]);
  const [isLoadingRechazosHistorial, setIsLoadingRechazosHistorial] = useState(false);

  useEffect(() => {
    if (!canRegularize || !deposit?.id) {
      setRechazosHistorial([]);
      return;
    }
    let cancelled = false;
    setIsLoadingRechazosHistorial(true);
    fetchRechazosHistorial(deposit.id)
      .then((data) => {
        if (!cancelled) setRechazosHistorial(data);
      })
      .catch(() => {
        if (!cancelled) setRechazosHistorial([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRechazosHistorial(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canRegularize, deposit?.id]);

  // Marcar/desmarcar "antiguo" a mano (solo finanzas/admin). Normalmente
  // Condicion la calcula el backend solo (FechaDeposito < hoy), esto la
  // fuerza manualmente para el caso puntual en que esa regla no aplica.
  const [isMarkingAntiguo, setIsMarkingAntiguo] = useState(false);
  const depositIsAntiguo = isDepositAntiguo(deposit);

  const handleMarkAntiguo = async () => {
    if (!canRegularize || isMarkingAntiguo) return;
    if (!window.confirm("¿Marcar este depósito como antiguo?")) return;

    setIsMarkingAntiguo(true);
    try {
      await markDepositAntiguo(deposit.id);
      onUpdateDeposit({ ...deposit, condicion: "antiguo" }, { skipPersist: true });
    } catch (error) {
      alert(`No se pudo marcar el depósito como antiguo: ${error.message}`);
    } finally {
      setIsMarkingAntiguo(false);
    }
  };

  const handleUnmarkAntiguo = async () => {
    if (!canRegularize || isMarkingAntiguo) return;
    if (!window.confirm("¿Quitar la marca de antiguo de este depósito?")) return;

    setIsMarkingAntiguo(true);
    try {
      await unmarkDepositAntiguo(deposit.id);
      onUpdateDeposit({ ...deposit, condicion: "actual" }, { skipPersist: true });
    } catch (error) {
      alert(`No se pudo desmarcar el depósito: ${error.message}`);
    } finally {
      setIsMarkingAntiguo(false);
    }
  };

  const openDuplicateModal = (mode) => {
    setDuplicateModalMode(mode);
    setIsDuplicatesModalOpen(true);
  };

  const closeDuplicateModal = () => {
    setIsDuplicatesModalOpen(false);
    setDuplicateModalMode("none");
  };

  // En el panel compacto (isCompactPresentation / "Ventana de validación",
  // usado por el extension.html) no hay una tabla de resultados aparte como
  // en el modal completo: la barra de estado (checkResult.message) es lo
  // único que mostraba algo, pero el modal "Sin duplicados" (con el botón
  // Confirmar) y el modal "Duplicados encontrados" nunca se abrían solos --
  // shouldUseDuplicateModals se había declarado para esto (ver arriba) pero
  // nunca se usaba. Acá se abre el que corresponda apenas termina
  // "Comprobar Duplicados", usando un ref para no reabrirlo en cada
  // re-render mientras checkResult no cambie de verdad.
  const lastAutoOpenedCheckResultRef = useRef(null);

  useEffect(() => {
    if (!shouldUseDuplicateModals) return;
    if (!checkResult.checked) return;
    // La comprobación automática solo abre popup si ENCONTRÓ duplicados;
    // el popup "Sin duplicados" queda para cuando el usuario pulsa el botón.
    if (checkResult.auto && !checkResult.isDuplicate) return;
    if (lastAutoOpenedCheckResultRef.current === checkResult) return;
    lastAutoOpenedCheckResultRef.current = checkResult;

    if (checkResult.isDuplicate) {
      // isDuplicate también se usa para "faltan campos requeridos" (ver
      // handleCheckDuplicates), caso en el que duplicateDeposits queda
      // vacío -- ahí no hay nada que mostrar en un modal, la barra de
      // estado ya explica qué falta.
      if (duplicateDeposits.length > 0) openDuplicateModal("duplicate");
    } else if (canConfirm) {
      // Regla principal: el popup "Sin duplicados" (con el botón Confirmar)
      // solo se abre si de verdad se puede confirmar -- canConfirm ya exige
      // todos los campos completos salvo Cliente (ver useDepositActions.js).
      // Sin este chequeo acá, si el usuario borraba un campo justo después
      // de comprobar duplicados, el popup se abría igual con datos
      // incompletos.
      openDuplicateModal("no_duplicate");
    }
  }, [checkResult, duplicateDeposits, shouldUseDuplicateModals, canConfirm]);

  // Status computation
  const statusInfo = getStatusInfo(deposit.estado);
  const statusColor = statusInfo.color;
  const statusLabel = statusInfo.label;
  const StatusIcon = statusInfo.Icon;

  // Depósito ya resuelto (terminal): "Transcurrido" pierde sentido acá --
  // ese contador es para saber cuánto lleva esperando validación. Una vez
  // confirmado/rechazado, lo relevante es CUÁNDO se resolvió, no un timer
  // corriendo indefinidamente desde que se recibió.
  const isResolved = deposit.estado === "confirmado" || deposit.estado === "rechazado";
  const resolvedLabel = deposit.estado === "confirmado" ? "Confirmado" : "Rechazado";

  // Candado de validacion: el backend marca "validado_por" cuando alguien
  // toma el deposito (POST /lock) y lo revisa antes de aceptar confirm/reject
  // de otro usuario. Si el que tiene el candado no somos nosotros, el
  // formulario entero debe quedar en solo-lectura para no pisar su trabajo.
  const isLockedByOther = Boolean(
    deposit.validado_por &&
      currentUser &&
      String(deposit.validado_por).toLowerCase() !== String(currentUser.id).toLowerCase()
  );
  const lockedByUser = isLockedByOther
    ? users?.find((u) => String(u.id).toLowerCase() === String(deposit.validado_por).toLowerCase())
    : null;

  // FIX: el backend (Deposito.cs) solo usa los estados reales
  // "recibido" | "procesado" | "rechazado" | "confirmado" — el estado
  // "pendiente" que se comparaba aquí NUNCA existe en los datos reales,
  // así que esta condición quedaba SIEMPRE deshabilitada para todo depósito
  // que no estuviera "rechazado" (incluyendo "procesado", que es justo el
  // estado que el Kanban muestra en su columna "Pendiente"). Por eso los
  // selects de Empresa/Banco/Anexo quedaban bloqueados sin poder abrirse:
  // no era un problema de datos ni de carga, era que el formulario entero
  // estaba disabled. Ahora solo se bloquea en el estado terminal "confirmado"
  // o cuando otro usuario tiene el candado de validación.
  const isFullEditDisabled = editMode === "readonly" || deposit.estado === "confirmado" || isLockedByOther;
  const isFieldsOnlyEdit = editMode === "fields-only";

  const canShowConfirmActions = editMode !== "fields-only" && !isLockedByOther &&
    (deposit.estado === "recibido" || deposit.estado === "procesado" || deposit.estado === "rechazado");

  // ─── Invalidación de la comprobación de duplicados ──────────────────────
  // La comprobación se hace solo con el botón. Si después cambia un dato que
  // influye (empresa, banco, anexo, moneda, importe, nro. de operación,
  // fecha o tarjeta), el resultado anterior deja de valer y hay que volver a
  // comprobar antes de confirmar.
  const canDecide =
    deposit.estado === "procesado" && !isLockedByOther && !isFieldsOnlyEdit && editMode !== "readonly";
  const autoDuplicateCheckEnabled = isDetailLoaded && canDecide;
  const duplicateCheckKey = [
    editableData.empresa_id,
    editableData.banco_id,
    editableData.anexo,
    selectedMoneda,
    editableData.monto,
    editableData.numero_operacion_banco,
    editableData.fecha_deposito,
    editableData.numero_tarjeta,
  ].join("|");
  useEffect(() => {
    if (!autoDuplicateCheckEnabled) return undefined;
    invalidateDuplicateCheck();
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplicateCheckKey, autoDuplicateCheckEnabled]);

  const [isFloatingIframeOpen, setIsFloatingIframeOpen] = useState(false);

  // ─── Atajos de teclado ──────────────────────────────────────────────────
  // Ctrl+Enter (Cmd+Enter en Mac) = Confirmar · Alt+R = Rechazar.
  // (Ctrl+R no se usa: es "recargar página" del navegador.)
  // Solo con el depósito pendiente y tomado por uno mismo, y nunca mientras
  // hay otra ventana encima (rechazo, duplicados, SQL, etc.).
  const shortcutsEnabled = canDecide;
  const [autoNextEnabled, setAutoNextEnabled] = useState(() => getAutoNextPreference());
  const shortcutStateRef = useRef({});
  shortcutStateRef.current = {
    blocked:
      isRejectionModalOpen ||
      duplicateModalMode !== "none" ||
      isSqlMovementsModalOpen ||
      showRegularizeUpload ||
      isContactModalOpen ||
      isPickerOpen ||
      isFloatingIframeOpen ||
      Boolean(compactActionToast) ||
      isProcessing ||
      isSending,
    canConfirm,
    isChecking,
    checkMessage: checkResult.message,
    // Funciones del render actual (leen editableData vigente, no la del
    // primer render).
    confirm: handleConfirmDepositWithFeedback,
    toast: showCompactToast,
    track: trackAction,
  };
  useEffect(() => {
    if (!shortcutsEnabled) return undefined;
    const onKeyDown = (e) => {
      const st = shortcutStateRef.current;
      if (st.blocked) return;
      const isConfirm = e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      const isReject = e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "r" || e.key === "R" || e.code === "KeyR");
      if (isConfirm) {
        e.preventDefault();
        if (st.canConfirm) {
          st.track("atajo_confirmar");
          void st.confirm();
        } else {
          st.toast(
            st.isChecking
              ? "⏳ Comprobando duplicados, espera un momento."
              : `⚠️ Aún no se puede confirmar. ${st.checkMessage || "Completa los datos y comprueba duplicados."}`,
            "warning",
          );
        }
      } else if (isReject) {
        e.preventDefault();
        st.track("atajo_rechazar");
        setIsRejectionModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcutsEnabled]);
  const [rejectedObservationText, setRejectedObservationText] = useState("");
  
  const [elapsedTime, setElapsedTime] = useState("");
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [receivedTime, setReceivedTime] = useState("");
  const [receivedDate, setReceivedDate] = useState("");
  const [resolvedTime, setResolvedTime] = useState("");
  const [resolvedDate, setResolvedDate] = useState("");
  // "Recibido" (fecha_registro) se pisa cuando el depósito se trae de
  // rezagados a hoy -- fecha_registro_original nunca se toca, así que si
  // difieren significa que este depósito fue "traído a hoy" y su hora real
  // de llegada es otra. Se muestra solo en ese caso, como respaldo/auditoría.
  const [originalReceivedText, setOriginalReceivedText] = useState("");

  useEffect(() => {
    if (!deposit.fecha_registro) return;

    // Calcular hora de recibido (solo una vez)
    const registeredAt = new Date(deposit.fecha_registro);
    setReceivedTime(
      registeredAt.toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );
    setReceivedDate(
      registeredAt.toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }),
    );

    if (
      deposit.fecha_registro_original &&
      deposit.fecha_registro_original !== deposit.fecha_registro
    ) {
      const originalAt = new Date(deposit.fecha_registro_original);
      if (originalAt.getTime() !== registeredAt.getTime()) {
        setOriginalReceivedText(
          `${originalAt.toLocaleDateString("es-ES", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          })} ${originalAt.toLocaleTimeString("es-ES", {
            hour: "2-digit",
            minute: "2-digit",
          })}`,
        );
      } else {
        setOriginalReceivedText("");
      }
    } else {
      setOriginalReceivedText("");
    }

    // Ya resuelto: no hace falta un timer de "transcurrido" corriendo cada
    // segundo -- ver el segundo useEffect de más abajo, que en su lugar
    // calcula UNA vez la fecha/hora de confirmación o rechazo.
    if (isResolved) return;

    // Función para calcular tiempo transcurrido
    const calculateElapsed = () => {
      const now = new Date();
      const diffMs = now - registeredAt;
      const diffMins = Math.floor(diffMs / 60000);
      const diffSecs = Math.floor((diffMs % 60000) / 1000);

      setElapsedTime(`${diffMins}:${diffSecs.toString().padStart(2, "0")}`);
      setElapsedMinutes(diffMins);
    };

    // Calcular inmediatamente
    calculateElapsed();

    // Actualizar cada segundo
    const timer = setInterval(calculateElapsed, 1000);

    return () => clearInterval(timer);
  }, [deposit.fecha_registro, deposit.fecha_registro_original, isResolved]);

  // fecha_validacion se pisa tanto al tomar el candado (POST /lock) como al
  // confirmar/rechazar -- pero solo en el estado terminal (confirmado/
  // rechazado) representa el momento de la resolución, que es lo que se
  // muestra acá.
  useEffect(() => {
    if (!isResolved || !deposit.fecha_validacion) {
      setResolvedDate("");
      setResolvedTime("");
      return;
    }

    const resolvedAt = new Date(deposit.fecha_validacion);
    setResolvedDate(
      resolvedAt.toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }),
    );
    setResolvedTime(
      resolvedAt.toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    );
  }, [isResolved, deposit.fecha_validacion]);

  useEffect(() => {
    if (deposit.estado === "rechazado") {
      try {
        const obs = deposit.observaciones ? JSON.parse(deposit.observaciones) : [];
        const rejectedObs = obs.find((o) => o.tipo === "rechazo");
        setRejectedObservationText(rejectedObs ? rejectedObs.texto : deposit.observaciones || "");
      } catch (e) {
        setRejectedObservationText(deposit.observaciones || "");
      }
    }
  }, [deposit.estado, deposit.observaciones]);
  
  const rejectedObservationSummary = rejectedObservationText.length > 100 
    ? rejectedObservationText.substring(0, 100) + "..." 
    : rejectedObservationText;

  // Variables no migradass del panel de solicitante
  const [editingSolicitante, setEditingSolicitante] = useState(false);
  const [searchTrabajador, setSearchTrabajador] = useState("");
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);
  const [trabajadoresEncontrados, setTrabajadoresEncontrados] = useState([]);
  const [solicitanteData, setSolicitanteData] = useState({
    trabajador_id: "",
    trabajador_nombre: "",
    telefono_origen: "",
    sucursal_id: "",
    sucursal_nombre: "",
  });

  const seleccionarTrabajador = (trabajador) => {
    setSolicitanteData({
      trabajador_id: trabajador.id,
      trabajador_nombre: trabajador.nombre,
      telefono_origen: trabajador.telefono_origen || "",
      sucursal_id: trabajador.sucursal?.id || "",
      sucursal_nombre: trabajador.sucursal?.nombre || "",
    });
    setTrabajadoresEncontrados([]);
    setSearchTrabajador(trabajador.nombre);
  };

  const cancelarEdicionSolicitante = () => {
    setEditingSolicitante(false);
    setSearchTrabajador("");
    setTrabajadoresEncontrados([]);
    setSolicitanteData({
      trabajador_id: "",
      trabajador_nombre: "",
      telefono_origen: "",
      sucursal_id: "",
      sucursal_nombre: "",
    });
  };

  const guardarCambiosSolicitante = async () => {
    // Logica reducida por ahora
    setEditingSolicitante(false);
  };

  const [isCompactSearching, setIsCompactSearching] = useState(false);
  const [compactVoucherUrl, setCompactVoucherUrl] = useState("");
  const canUseChromeSearch = true; // simplificado

  // Fallback PDF: si el <img> falla al cargar (p.ej. la URL /image es en realidad
  // un PDF, sin extensión que lo delate), pasamos a mostrarlo en iframe.
  const [voucherImgFailed, setVoucherImgFailed] = useState(false);
  useEffect(() => {
    setVoucherImgFailed(false);
  }, [displayVoucherUrl, compactVoucherUrl]);

  // Rotación del voucher (botón "Rotar imagen" del panel principal, en
  // múltiplos de 90°) -- se resetea cada vez que cambia el voucher mostrado,
  // mismo comportamiento que el botón equivalente del panel lateral de la
  // extensión (sidepanel.js, rotateVoucherImage).
  const [voucherRotation, setVoucherRotation] = useState(0);
  useEffect(() => {
    setVoucherRotation(0);
  }, [displayVoucherUrl, compactVoucherUrl]);
  const rotateVoucherImage = () => setVoucherRotation((prev) => (prev + 90) % 360);

  // Zoom con la rueda del mouse (+ arrastrar cuando ya está ampliado), mismo
  // comportamiento que el side panel de la extensión (sidepanel.js,
  // setupVoucherZoom) -- acá no había NADA de esto, la imagen no se podía
  // agrandar. offset/scale se resetean junto con la rotación cada vez que
  // cambia el voucher mostrado. El arrastre usa un ref (no state) para las
  // coordenadas del último mousemove, así no dispara un render por cada
  // pixel movido.
  const [voucherZoomScale, setVoucherZoomScale] = useState(1);
  const [voucherZoomOffset, setVoucherZoomOffset] = useState({ x: 0, y: 0 });
  const voucherZoomDragRef = useRef({ dragging: false, lastX: 0, lastY: 0 });

  useEffect(() => {
    setVoucherZoomScale(1);
    setVoucherZoomOffset({ x: 0, y: 0 });
  }, [displayVoucherUrl, compactVoucherUrl]);

  const handleVoucherWheelZoom = (event) => {
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.2 : -0.2;
    setVoucherZoomScale((prev) => {
      const next = Math.min(Math.max(prev + step, 1), 6);
      if (next === 1) setVoucherZoomOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleVoucherDragStart = (event) => {
    if (voucherZoomScale <= 1) return;
    voucherZoomDragRef.current = { dragging: true, lastX: event.clientX, lastY: event.clientY };
    event.preventDefault();
  };

  const handleVoucherDragMove = (event) => {
    if (!voucherZoomDragRef.current.dragging) return;
    const dx = event.clientX - voucherZoomDragRef.current.lastX;
    const dy = event.clientY - voucherZoomDragRef.current.lastY;
    voucherZoomDragRef.current.lastX = event.clientX;
    voucherZoomDragRef.current.lastY = event.clientY;
    setVoucherZoomOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
  };

  const stopVoucherDrag = () => {
    voucherZoomDragRef.current.dragging = false;
  };

  const resetVoucherZoom = () => {
    setVoucherZoomScale(1);
    setVoucherZoomOffset({ x: 0, y: 0 });
  };

  // FIX: la vista compacta/móvil usa compactVoucherUrl, pero nunca se poblaba
  // (setCompactVoucherUrl no se llamaba en ningún lado), así que el voucher no
  // se veía en móvil. Lo sincronizamos con la URL real del voucher del hook.
  useEffect(() => {
    setCompactVoucherUrl(displayVoucherUrl || "");
  }, [displayVoucherUrl]);

  const [compactSearchTone, setCompactSearchTone] = useState("neutral");
  const [compactSearchStatus, setCompactSearchStatus] = useState("Sin verificar.");

  useEffect(() => {
    setCompactSearchTone("neutral");
    setCompactSearchStatus("Sin verificar.");
  }, [deposit?.id]);

  // Busca el importe o el nro. de operación en la PESTAÑA ACTIVA (el portal del
  // banco abierto en otra pestaña) y resalta la coincidencia. Solo funciona en
  // la extensión (usa chrome.scripting). Da feedback visible en cada paso.
  const runCompactSearch = async (type) => {
    console.log("[busqueda] runCompactSearch:", type);
    const terms = [];
    const add = (value) => {
      const text = String(value ?? "").trim();
      if (text && !terms.includes(text)) terms.push(text);
    };

    if (type === "amount") {
      const raw = editableData.monto || deposit.monto;
      if (raw !== undefined && raw !== null && raw !== "") {
        add(raw);
        const n = Number(String(raw).replace(/[^0-9,.-]/g, "").replace(",", "."));
        if (!Number.isNaN(n)) {
          add(n.toFixed(2));
          add(n.toLocaleString("es-PE"));
          add(n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
          add(n.toLocaleString("en-US"));
          add(n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        }
      }
    } else {
      const op = editableData.numero_operacion_banco || deposit.numero_operacion_banco;
      [op, deposit.numero_operacion].forEach((value) => {
        add(value);
        const digits = String(value || "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
        if (digits) add(digits);
      });
    }

    console.log("[busqueda] términos:", terms);

    if (terms.length === 0) {
      setCompactSearchTone("error");
      setCompactSearchStatus("No hay importe / nro. operación para buscar.");
      return;
    }

    setIsCompactSearching(true);
    setCompactSearchStatus("Buscando en la pestaña activa...");
    try {
      const res = await searchActiveTab(terms);
      console.log("[busqueda] resultado:", res);
      if (res.available === false) {
        setCompactSearchTone("error");
        setCompactSearchStatus("Solo disponible dentro de la extensión.");
      } else if (res.found) {
        setCompactSearchTone("success");
        setCompactSearchStatus(
          `Encontrado y resaltado${res.matches ? ` (${res.matches})` : ""}.`,
        );
      } else {
        setCompactSearchTone("error");
        setCompactSearchStatus("No se encontró en la pestaña activa.");
      }
    } catch (error) {
      setCompactSearchTone("error");
      setCompactSearchStatus(`Error: ${error?.message || "no se pudo buscar"}`);
      console.warn("[busqueda] error:", error);
    } finally {
      setIsCompactSearching(false);
    }
  };

  const compactModalBorderClass =
    deposit.estado === "rechazado"
      ? "border-red-500/70"
      : deposit.estado === "en_validacion"
        ? "border-blue-500/70"
        : deposit.estado === "validado"
          ? "border-emerald-500/70"
          : deposit.estado === "recibido"
            ? "border-orange-500/70"
            : "border-slate-200";

  const compactModalHeaderClass =
    deposit.estado === "rechazado"
      ? "border-red-200 bg-red-50/95 dark:border-red-900/40 dark:bg-red-950/35"
      : deposit.estado === "en_validacion"
        ? "border-blue-200 bg-blue-50/95 dark:border-blue-900/40 dark:bg-blue-950/35"
        : deposit.estado === "validado"
          ? "border-emerald-200 bg-emerald-50/95 dark:border-emerald-900/40 dark:bg-emerald-950/35"
          : deposit.estado === "recibido"
            ? "border-orange-200 bg-orange-50/95 dark:border-orange-900/40 dark:bg-orange-950/35"
            : "border-gray-200 bg-white/95 dark:border-zinc-800 dark:bg-zinc-900/95";

  const compactModalHeaderTitleClass =
    deposit.estado === "rechazado"
      ? "text-red-900 dark:text-red-100"
      : deposit.estado === "en_validacion"
        ? "text-blue-900 dark:text-blue-100"
        : deposit.estado === "validado"
          ? "text-emerald-900 dark:text-emerald-100"
          : deposit.estado === "recibido"
            ? "text-orange-900 dark:text-orange-100"
            : "text-slate-900 dark:text-slate-100";

  // Motivo de rechazo sugerido cuando "Comprobar Duplicados" encontró
  // coincidencias: sin esto, quien rechaza tiene que volver a mirar la lista
  // de duplicados (arriba) y tipear a mano a nombre de quién ya estaba
  // confirmado. RejectionModal ya soporta precargar el textarea via
  // initialReason (el usuario lo puede editar/borrar antes de mandar).
  const duplicateRejectionReason = useMemo(() => {
    if (!duplicateDeposits || duplicateDeposits.length === 0) return "";
    const parts = duplicateDeposits.map((dup) => {
      const tienda = dup.sucursal?.nombre || "tienda no identificada";
      const vendedor = dup.trabajador?.nombre || "vendedor no identificado";
      const estadoTexto = dup.estado === "confirmado" ? "confirmado" : `en estado "${dup.estado}"`;
      return `${estadoTexto} en la tienda ${tienda} por el vendedor ${vendedor}`;
    });
    return `Depósito duplicado: ya está ${parts.join("; y también ")}.`;
  }, [duplicateDeposits]);

  const compactStoreDataRows = useMemo(
    () => [
      {
        label: "Empresa",
        value: getMovimientosBancariosEmpresaCodigo(editableData.empresa_id, empresas) || "-",
      },
      { label: "Banco", value: selectedBanco?.abreviatura || selectedBanco?.nombre || "-" },
      { label: "Anexo", value: editableData.anexo || deposit?.anexo || "-" },
      { label: "Moneda", value: selectedMoneda || "-" },
      { label: "Nro. op. banco", value: editableData.numero_operacion_banco || deposit?.numero_operacion_banco || "-" },
      { label: "Importe", value: formatCompactMoney(editableData.monto || deposit?.monto, selectedMoneda || deposit?.moneda) },
      { label: "Fecha depósito", value: editableData.fecha_deposito || deposit?.fecha_deposito || "-" },
    ],
    [deposit, editableData, empresas, selectedBanco, selectedMoneda],
  );

  const compactStoreDataText = useMemo(
    () =>
      compactStoreDataRows.map((row) => `${row.label}: ${row.value}`).join("\n"),
    [compactStoreDataRows],
  );
  const compactStoreDataSnapshot = duplicateStoreDataSnapshot || compactStoreDataText;

  const compactContactRows = useMemo(
    () => [
      { label: "Personal", value: deposit?.trabajador?.nombre || "-" },
      { label: "Sucursal", value: deposit?.sucursal?.nombre || "-" },
      { label: "Teléfono trabajador", value: deposit?.trabajador?.telefono_origen || "-" },
      { label: "Teléfono sucursal", value: deposit?.sucursal?.telefono || "-" },
      { label: "Teléfono de contacto", value: deposit?.trabajador?.telefono_origen || deposit?.sucursal?.telefono || "-" },
    ],
    [deposit],
  );

  const compactUsesIframe =
    compactVoucherUrl &&
    (compactVoucherUrl.toLowerCase().includes(".pdf") ||
      compactVoucherUrl.toLowerCase().includes("/preview"));
  const compactSearchStatusClass =
    compactSearchTone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-900/30 dark:text-emerald-200"
      : compactSearchTone === "error"
        ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-900/30 dark:text-rose-200"
        : "border-slate-200 bg-slate-50 text-slate-600 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-slate-300";


  const nroOperacionClasses = "border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-700 focus:ring-blue-500 dark:focus:ring-blue-400";
  const getCardBorderColor = (type) => "border-gray-200";

  const sqlMovementsModalPortal =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {isSqlMovementsModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[170] flex items-center justify-center bg-black/70 p-4"
                onClick={closeSqlMovementsModal}
              >
                <motion.div
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="flex h-[90vh] w-[98vw] max-w-[98vw] min-w-0 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-zinc-900"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/70">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                        {sqlMovementsMeta?.empresaNombre ||
                          getSqlServerCompanyConfigFromEmpresaId(
                            editableData.empresa_id,
                            empresas,
                          ).empresaNombre}
                      </h3>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        Consulta SQL Server.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeSqlMovementsModal}
                      className="rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-zinc-700 dark:hover:text-white"
                      title="Cerrar"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="flex flex-1 gap-4 overflow-hidden p-4">
                    <div className="flex h-full min-h-[34rem] w-[340px] shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900/40">
                      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-slate-400">
                        Voucher
                      </div>
                      <div className="min-h-0 flex-1 p-3">
                        <div className="flex h-full min-h-0 items-stretch">
                          {displayVoucherUrl ? (
                            displayVoucherUrl.includes(".pdf") || displayVoucherUrl.includes("/preview") || voucherImgFailed ? (
                              <iframe src={displayVoucherUrl} title="Voucher PDF" className="h-full w-full rounded-xl border border-slate-200 bg-white dark:border-zinc-700" />
                            ) : (
                              <div className="h-full w-full rounded-xl border border-slate-200 dark:border-zinc-700">
                                <ZoomableVoucherImage
                                  src={displayVoucherUrl}
                                  alt={"Voucher " + (deposit.numero_voucher || deposit.numero_operacion)}
                                  resetKey={displayVoucherUrl}
                                  imgClassName="h-full w-full rounded-xl object-contain"
                                  onError={() => { if (displayVoucherUrl) setVoucherImgFailed(true); }}
                                />
                              </div>
                            )
                          ) : (
                            <div className="flex h-full w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-sm text-slate-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-slate-400">
                              No hay voucher disponible.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-700 dark:bg-zinc-900/40">
                      <div className="border-b border-slate-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900/40">
                        <div className="mb-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setSqlActiveTab("movimientos")}
                            className={"rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
                              (sqlActiveTab === "movimientos"
                                ? "bg-slate-800 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700")}
                          >
                            Movimientos por identificar
                          </button>
                          <button
                            type="button"
                            onClick={() => setSqlActiveTab("cortado")}
                            className={"rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
                              (sqlActiveTab === "cortado"
                                ? "bg-slate-800 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700")}
                          >
                            Cortado vs RegistrosConcar
                          </button>
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                          {sqlActiveTab === "cortado" ? (
                            <>
                              <div className="w-[132px] flex-none">
                                <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                  Periodo del reporte (YYYYMM)
                                </label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={6}
                                  value={sqlCortadoPeriod}
                                  onChange={(e) => setSqlCortadoPeriod(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void loadSqlCortado(1);
                                    }
                                  }}
                                  placeholder="Ej. 202606"
                                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <div className="w-[150px] flex-none">
                                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                    Nro. operación
                                  </label>
                                  <input
                                    type="text"
                                    value={sqlCortadoNroOperacionFilter}
                                    onChange={(e) => setSqlCortadoNroOperacionFilter(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void loadSqlCortado(1);
                                      }
                                    }}
                                    placeholder="Ej. 123456"
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                                <div className="w-[150px] flex-none">
                                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                    Banco
                                  </label>
                                  <input
                                    type="text"
                                    value={sqlCortadoBancoFilter}
                                    onChange={(e) => setSqlCortadoBancoFilter(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void loadSqlCortado(1);
                                      }
                                    }}
                                    placeholder="Ej. BCP"
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                                <div className="w-[150px] flex-none">
                                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                    Fecha
                                  </label>
                                  <input
                                    type="date"
                                    value={sqlCortadoFechaFilter}
                                    onChange={(e) => setSqlCortadoFechaFilter(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void loadSqlCortado(1);
                                      }
                                    }}
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                                <div className="w-[150px] flex-none">
                                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                    Importe
                                  </label>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    value={sqlCortadoImporteFilter}
                                    onChange={(e) => setSqlCortadoImporteFilter(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        void loadSqlCortado(1);
                                      }
                                    }}
                                    placeholder="Ej. 1500.00"
                                    step="0.01"
                                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="w-[120px] flex-none">
                                <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                  Empresa
                                </label>
                                <select
                                  value={sqlMovementsEmpresa}
                                  onChange={(e) => setSqlMovementsEmpresa(e.target.value)}
                                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                >
                                  <option value="">Seleccionar</option>
                                  <option value="JCH">JCH</option>
                                  <option value="EVO">EVO</option>
                                </select>
                              </div>
                              <div className="w-[150px] flex-none">
                                <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                  Desde
                                </label>
                                <input
                                  type="date"
                                  value={sqlMovementsFechaDesde}
                                  onChange={(e) => setSqlMovementsFechaDesde(e.target.value)}
                                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                              </div>
                              <div className="w-[150px] flex-none">
                                <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                  Hasta
                                </label>
                                <input
                                  type="date"
                                  value={sqlMovementsFechaHasta}
                                  onChange={(e) => setSqlMovementsFechaHasta(e.target.value)}
                                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                              </div>
                              <div className="w-[36ch] max-w-full flex-none">
                                <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                  Buscar en movimientos
                                </label>
                                <input
                                  type="text"
                                  inputMode="text"
                                  value={sqlMovementsSearch}
                                  onChange={(e) => setSqlMovementsSearch(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void loadSqlMovements(sqlMovementsSearch);
                                    }
                                  }}
                                  placeholder="Nro. operacion, banco, sucursal, contacto, RUC, observacion..."
                                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                              </div>
                            </>
                          )}

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (sqlActiveTab === "cortado") {
                                  void loadSqlCortado(1);
                                } else {
                                  void loadSqlMovements(sqlMovementsSearch);
                                }
                              }}
                              disabled={sqlMovementsLoading || sqlCortadoLoading}
                              className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {sqlMovementsLoading || sqlCortadoLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Search className="h-4 w-4" />
                              )}
                              {sqlActiveTab === "cortado" ? "Consultar BD" : "Buscar"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSqlMovementsSearch("");
                                setSqlMovementsEmpresa(
                                  getMovimientosBancariosEmpresaCodigo(editableData.empresa_id, empresas),
                                );
                                const defaultRange = getMovimientosBancariosDefaultRange();
                                setSqlMovementsFechaDesde(defaultRange.fechaInicio);
                                setSqlMovementsFechaHasta(defaultRange.fechaFin);
                                setSqlCortadoPeriod("");
                                setSqlCortadoNroOperacionFilter("");
                                setSqlCortadoBancoFilter("");
                                setSqlCortadoFechaFilter("");
                                setSqlCortadoImporteFilter("");
                                setSqlCortadoPage(1);
                                setSqlCortadoTotalCount(0);
                              }}
                              disabled={sqlMovementsLoading || sqlCortadoLoading}
                              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            >
                              Limpiar
                            </button>
                          </div>
                        </div>

                        {sqlMovementsActionMessage ? (
                          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-900/20 dark:text-emerald-200">
                            {sqlMovementsActionMessage}
                          </div>
                        ) : null}
                        {sqlMovementsError ? (
                          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-900/20 dark:text-rose-200">
                            {sqlMovementsError}
                          </div>
                        ) : null}
                        {sqlCortadoError ? (
                          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-900/20 dark:text-rose-200">
                            {sqlCortadoError}
                          </div>
                        ) : null}
                        {sqlActiveTab === "cortado" && sqlCortadoPeriod && !/^\d{6}$/.test(sqlCortadoPeriod) ? (
                          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
                            El periodo debe tener formato YYYYMM, por ejemplo 202606.
                          </div>
                        ) : null}
                      </div>

                      <div className="min-h-0 flex-1 overflow-hidden">
                        {sqlActiveTab === "movimientos" ? (
                          sqlMovementsLoading && sqlMovementsRows.length === 0 ? (
                            <div className="flex h-full items-center justify-center">
                              <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
                                <Loader2 className="h-8 w-8 animate-spin" />
                                <span className="text-sm">Consultando SQL Server...</span>
                              </div>
                            </div>
                          ) : sqlMovementsRows.length === 0 ? (
                            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                              No hay movimientos para mostrar con los filtros actuales.
                            </div>
                          ) : (
                            <div className="h-full overflow-x-auto overflow-y-auto">
                              <table className="w-max min-w-max table-auto border-separate border-spacing-0 whitespace-nowrap">
                                <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-zinc-800">
                                  <tr className="text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                    {SQL_MOVEMENTS_COLUMNS.map((col) => (
                                      <th
                                        key={col.key}
                                        className={
                                          "border-b border-slate-200 px-4 py-3 dark:border-zinc-700" +
                                          (["ABONO", "REG"].includes(col.key) ? " text-right" : "") +
                                          (col.key === "BANCO" ? " w-[15ch] max-w-[15ch]" : "")
                                        }
                                      >
                                        {col.label}
                                      </th>
                                    ))}
                                    <th className="sticky right-0 z-20 border-b border-l border-slate-200 bg-slate-100 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-800">Accion</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                                  {sqlMovementsRows.map((row, index) => {
                                    // Coloreado: verde = ya hay match con deposito Y algun registro
                                    // en Concar (reg>0); ambar = hay match con deposito pero todavia
                                    // no esta en Concar; blanco = sin match de deposito (CUO) todavia.
                                    const tieneDeposito = Boolean(row.Sucursal || row.Contacto || row.ValidadoPor);
                                    const tieneRegistro = Number(row.REG || 0) > 0;
                                    const rowTone = tieneDeposito
                                      ? tieneRegistro
                                        ? "bg-emerald-100/80 text-emerald-950 hover:bg-emerald-200/80 dark:bg-emerald-900/35 dark:text-emerald-50 dark:hover:bg-emerald-800/45"
                                        : "bg-amber-200/90 text-amber-950 hover:bg-amber-300/90 dark:bg-amber-900/40 dark:text-amber-50 dark:hover:bg-amber-800/50"
                                      : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-zinc-800/60";

                                    return (
                                      <tr
                                        key={String(row.CUO || row.NRO_OPER || index)}
                                        className={"align-top text-sm transition-colors border-b-2 border-slate-300 dark:border-zinc-600 " + rowTone}
                                      >
                                        {SQL_MOVEMENTS_COLUMNS.map((col) => {
                                          if (col.key === "Contacto") {
                                            return (
                                              <td key={col.key} className="whitespace-nowrap px-4 py-3 text-xs">
                                                <div>{row.Contacto || "-"}</div>
                                                {row.TelefonoContacto ? (
                                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.TelefonoContacto}</div>
                                                ) : null}
                                              </td>
                                            );
                                          }
                                          return (
                                            <td
                                              key={col.key}
                                              className={
                                                "whitespace-nowrap px-4 py-3 text-xs" +
                                                (["ABONO", "REG"].includes(col.key) ? " text-right font-mono" : "") +
                                                (col.key === "NRO_OPER" ? " font-mono" : "") +
                                                (col.key === "BANCO" ? " w-[15ch] max-w-[15ch] overflow-hidden text-ellipsis" : "")
                                              }
                                              title={col.key === "BANCO" ? row.BANCO || "-" : undefined}
                                            >
                                              {renderSqlCell(row[col.key], col.key)}
                                            </td>
                                          );
                                        })}
                                        <td className="sticky right-0 z-10 whitespace-nowrap border-l border-slate-200 bg-inherit px-4 py-3 dark:border-zinc-700 dark:bg-inherit">
                                          <button type="button" onClick={() => void executeSqlMovementSelection(row)} className="inline-flex items-center rounded-lg border border-amber-400 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600">Seleccionar</button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )
                        ) : (
                          <div className="flex h-full flex-col">
                            {sqlCortadoLoading && sqlCortadoRows.length === 0 ? (
                              <div className="flex h-full items-center justify-center">
                                <div className="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
                                  <Loader2 className="h-8 w-8 animate-spin" />
                                  <span className="text-sm">Consultando SQL Server...</span>
                                </div>
                              </div>
                            ) : sqlCortadoRows.length === 0 ? (
                              <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                                No hay registros para mostrar con los filtros actuales.
                              </div>
                            ) : (
                              <div className="h-full overflow-x-auto overflow-y-auto">
                                <table className="w-max min-w-max table-auto border-separate border-spacing-0 whitespace-nowrap">
                                  <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-zinc-800">
                                    <tr className="text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">Fecha</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">Banco</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">Nro. op.</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">Descripcion</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700 text-right">Cargo</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700 text-right">Abono</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700 text-right">Reg</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700 text-right">Dif</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">Registro</th>
                                      <th className="border-b border-slate-200 px-4 py-3 dark:border-zinc-700">GLOSA</th>
                                      <th className="sticky right-0 z-20 border-b border-l border-slate-200 bg-slate-100 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-800">
                                        Accion
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                                    {sqlCortadoRows.map((row, index) => (
                                      <tr
                                        key={String(row.CUO || row.ID || index)}
                                        className={"align-top text-sm transition-colors border-b-2 border-slate-300 dark:border-zinc-600 " +
                                          (String(row.REGISTRO || "").trim()
                                            ? "bg-emerald-100/80 text-emerald-950 hover:bg-emerald-200/80 dark:bg-emerald-900/35 dark:text-emerald-50 dark:hover:bg-emerald-800/45"
                                            : Number(row.DIF || 0) !== 0
                                              ? "bg-amber-200/90 text-amber-950 hover:bg-amber-300/90 dark:bg-amber-900/40 dark:text-amber-50 dark:hover:bg-amber-800/50"
                                              : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-zinc-800/60")}
                                      >
                                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{formatSqlMovementDate(row.FECHA)}</td>
                                      <td className="whitespace-nowrap px-4 py-3">{row.BANCO || "-"}</td>
                                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{row.NRO_OPER || row.CUO || "-"}</td>
                                      <td className="whitespace-nowrap px-4 py-3 text-xs">{row.DESCRIPCION || "-"}</td>
                                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono">{formatCompactMoney(row.CARGO, "PEN")}</td>
                                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono">{formatCompactMoney(row.ABONO, "PEN")}</td>
                                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono">{formatCompactMoney(row.REG, "PEN")}</td>
                                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono">{formatCompactMoney(row.DIF, "PEN")}</td>
                                        <td className="whitespace-nowrap px-4 py-3">{row.REGISTRO || "-"}</td>
                                        <td className="whitespace-nowrap px-4 py-3">{row.GLOSA || "-"}</td>
                                        <td className="sticky right-0 z-10 whitespace-nowrap border-l border-slate-200 bg-inherit px-4 py-3 dark:border-zinc-700 dark:bg-inherit">
                                          <button
                                            type="button"
                                            onClick={() => void handleSelectSqlCortado(row)}
                                            className="inline-flex items-center rounded-lg border border-amber-400 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600"
                                          >
                                            Seleccionar
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-slate-300">
                              <div>
                                {sqlCortadoTotalCount
                                  ? "Mostrando " + Math.min((sqlCortadoPage - 1) * sqlCortadoPageSize + 1, sqlCortadoTotalCount) + "-" + Math.min(sqlCortadoPage * sqlCortadoPageSize, sqlCortadoTotalCount) + " de " + sqlCortadoTotalCount
                                  : "Sin resultados"}
                              </div>
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={() => void loadSqlCortado(Math.max(1, sqlCortadoPage - 1))} disabled={sqlCortadoLoading || sqlCortadoPage <= 1} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800">Anterior</button>
                                <span className="min-w-[7rem] text-center font-semibold">Página {sqlCortadoPage} / {Math.max(1, Math.ceil((sqlCortadoTotalCount || 0) / sqlCortadoPageSize))}</span>
                                <button type="button" onClick={() => void loadSqlCortado(sqlCortadoPage + 1)} disabled={sqlCortadoLoading || sqlCortadoPage >= Math.max(1, Math.ceil((sqlCortadoTotalCount || 0) / sqlCortadoPageSize))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800">Siguiente</button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-slate-300">
                    <div>
                      {sqlActiveTab === "cortado"
                        ? sqlCortadoTotalCount
                          ? sqlCortadoTotalCount + " registro(s) encontrado(s)"
                          : "Consulta SQL Server"
                        : sqlMovementsMeta?.count != null
                          ? sqlMovementsMeta.count + " movimiento(s) cargado(s)"
                          : "Consulta SQL Server"}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={sqlActiveTab === "cortado" ? exportSqlCortadoToExcel : exportSqlMovementsToExcel}
                        disabled={sqlActiveTab === "cortado" ? !sqlCortadoRows.length : !sqlMovementsRows.length}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Save className="h-4 w-4" />
                        Exportar Excel
                      </button>
                      <button type="button" onClick={closeSqlMovementsModal} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800">
                        Cerrar
                      </button>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null;

  if (isCompactPresentation) {
    return (
      <>
        {sqlMovementsModalPortal}
        <AnimatePresence>
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-0">
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 16 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className={`relative flex h-[99vh] w-full min-w-0 max-w-none flex-col overflow-hidden rounded-xl border bg-gray-50 shadow-2xl dark:bg-zinc-950 ${compactModalBorderClass}`}
          >
            {/* Cabecera compacta en una sola línea, igual que el modal
                completo: importe · empresa · banco · op · tiempos. El fondo
                sigue el color del estado (compactModalHeaderClass). */}
            <div
              className={`flex flex-col gap-0.5 border-b px-3 py-1.5 ${compactModalHeaderClass}`}
              aria-label="Ventana de validación"
            >
              {/* Línea 1: importe + moneda · empresa · banco · op | estado y acciones */}
              <div className="flex min-w-0 items-center gap-2">
                <h2 className={`shrink-0 text-base font-bold tabular-nums ${compactModalHeaderTitleClass}`}>
                  {Number(deposit.monto || 0).toLocaleString("es-ES", { minimumFractionDigits: 2 })}
                </h2>
                <span
                  className={`shrink-0 rounded border px-1 py-px text-[10px] font-bold ${
                    String(deposit.moneda || "").toUpperCase() === "USD"
                      ? "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700"
                      : "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700"
                  }`}
                >
                  {String(deposit.moneda || "").toUpperCase() === "USD" ? "USD" : "S/"}
                </span>
                <p
                  className="min-w-0 flex-1 truncate text-xs text-gray-600 dark:text-zinc-300"
                  title={[deposit.empresa?.nombre, deposit.banco?.abreviatura, deposit.numero_operacion ? `Op. ${deposit.numero_operacion}` : null].filter(Boolean).join(" · ")}
                >
                  {[deposit.empresa?.nombre, deposit.banco?.abreviatura, deposit.numero_operacion ? `Op. ${deposit.numero_operacion}` : null]
                    .filter(Boolean)
                    .join(" · ") || "Detalle del depósito"}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  {lockRemainingMs !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums ${
                        lockRemainingMs <= 60000
                          ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                      }`}
                      title="Se libera solo si nadie lo confirma/rechaza en 4 minutos"
                    >
                      <Hourglass className="h-3 w-3" />
                      {formatLockRemaining(lockRemainingMs)}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[11px] font-medium ${statusColor}`}
                  >
                    <StatusIcon className="h-3 w-3" />
                    <span>{statusLabel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsContactModalOpen(true)}
                    className="rounded-md border border-gray-300 bg-white p-1 text-gray-600 transition-colors hover:bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    title="Contacto"
                    aria-label="Contacto"
                  >
                    <Phone className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={onClose}
                    className="rounded-full p-1 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    title="Cerrar ventana"
                    aria-label="Cerrar ventana"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Línea 2: tiempos + marcas (riesgo / regularizar) */}
              <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                {receivedDate && (
                  <span className="text-gray-500 dark:text-zinc-400">
                    Recibido{" "}
                    <strong className="font-semibold text-blue-600 dark:text-blue-400">
                      {receivedDate} {receivedTime}
                    </strong>
                  </span>
                )}
                {isResolved ? (
                  resolvedDate && (
                    <span className="text-gray-500 dark:text-zinc-400">
                      {resolvedLabel}{" "}
                      <strong
                        className={`font-semibold ${
                          deposit.estado === "confirmado"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {resolvedDate} {resolvedTime}
                      </strong>
                    </span>
                  )
                ) : (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px font-bold tabular-nums ${
                      elapsedMinutes >= 30
                        ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                        : elapsedMinutes >= 15
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                          : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                    }`}
                    title="Tiempo en espera desde que se recibió el depósito"
                  >
                    <Clock className="h-3 w-3" />
                    {elapsedTime}
                  </span>
                )}
                {originalReceivedText && (
                  <span
                    className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-1.5 py-px font-semibold text-amber-700 dark:border-amber-700/60 dark:bg-amber-900/30 dark:text-amber-300"
                    title="Este depósito fue traído de rezagados a hoy: 'Recibido' ya no refleja la fecha/hora real en que el vendedor lo subió."
                  >
                    Orig.: {originalReceivedText}
                  </span>
                )}
                {deposit.riesgo && (
                  <span className="danger-blink inline-flex items-center gap-0.5 rounded-full border border-red-400 bg-red-100 px-1.5 py-px font-bold uppercase text-red-700 dark:border-red-700 dark:bg-red-900/40 dark:text-red-200">
                    <AlertTriangle className="h-3 w-3" />
                    Riesgo · Revisar
                  </span>
                )}
                {deposit.pendiente_regularizar && (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-yellow-400 bg-yellow-100 px-1.5 py-px font-bold uppercase text-yellow-800 dark:border-yellow-600 dark:bg-yellow-900/40 dark:text-yellow-200">
                    <FileText className="h-3 w-3" />
                    Pend. regularizar
                  </span>
                )}
              </div>
            </div>

            {deposit.estado === "rechazado" &&
              rejectedObservationText.length > 0 && (
                <div
                  className="border-b border-red-200 bg-red-50 px-3 py-1 text-xs text-red-800 dark:border-red-900/40 dark:bg-red-950/25 dark:text-red-100"
                  title={rejectedObservationSummary}
                >
                  <div className="flex items-start gap-2">
                    <div className="shrink-0 font-semibold text-red-600 dark:text-red-300">
                      Observación del rechazo:
                    </div>
                    <div className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-tight">
                      {rejectedObservationSummary}
                    </div>
                  </div>
                </div>
              )}

            <div className="flex-1 overflow-hidden px-2 py-2">
              <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
                <div className="shrink-0 rounded-lg border border-gray-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-zinc-100">
                      Datos del depósito
                    </h4>
                    {/* Empresa + Cliente, después Banco/Moneda/Anexo y
                        Importe/Nro.op/Fecha en tríos -- mismo agrupamiento
                        que ya usa el side panel de AppExtension (ver
                        AppExtension/sidepanel.js), para que el flujo se vea
                        igual en los dos lugares. */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="space-y-0.5">
                        <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                          Empresa <span className="text-red-500 dark:text-red-400">*</span>
                        </label>
                        <select
                          id="field-empresa_id-compact"
                          name="empresa_id"
                          value={editableData.empresa_id}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? false : isFullEditDisabled}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none transition-colors focus:ring-2 ${
                            !editableData.empresa_id
                              ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20"
                              : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
                          }`}
                        >
                          <option value="">Seleccionar</option>
                          {activeEmpresas.map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.AliasEmpresa || e.nombre}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-0.5">
                        <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                          Cliente
                        </label>
                        <input
                          type="text"
                          name="cliente"
                          value={editableData.cliente}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? false : isFullEditDisabled}
                          className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                          placeholder="Nombre del cliente"
                        />
                      </div>
                    </div>

                    {isNiubizBanco(selectedBanco) &&
                      (deposit.estado === "procesado" || deposit.estado === "confirmado") && (
                      <div className="grid grid-cols-1 gap-1.5">
                        <div className="space-y-0.5">
                          <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                            Últimos 4 Dígitos de la Tarjeta
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            name="numero_tarjeta"
                            value={editableData.numero_tarjeta}
                            onChange={handleChange}
                            disabled={isFieldsOnlyEdit ? false : isFullEditDisabled}
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none transition-colors focus:ring-2 ${
                              !editableData.numero_tarjeta
                                ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20"
                                : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
                            }`}
                            placeholder="Ej: 7801"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="space-y-0.5">
                        <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                          Banco <span className="text-red-500 dark:text-red-400">*</span>
                        </label>
                        <select
                          id="field-banco_id-compact"
                          name="banco_id"
                          value={editableData.banco_id}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? false : isFullEditDisabled}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-sm font-mono outline-none transition-colors focus:ring-2 ${
                            !editableData.banco_id
                              ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20"
                              : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
                          }`}
                        >
                          <option value="">Seleccionar</option>
                          {activeBancos.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.abreviatura}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-0.5">
                        <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                          Moneda <span className="text-red-500 dark:text-red-400">*</span>
                        </label>
                        <select
                          id="field-moneda-compact"
                          name="moneda"
                          value={selectedMoneda}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? true : isFullEditDisabled}
                          title={motivoVisible(campoVerificacion(verificacionOcr, "moneda")) || undefined}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none transition-colors focus:ring-2 ${
                            !selectedMoneda
                              ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20"
                              : claseSegunAccion(campoVerificacion(verificacionOcr, "moneda")?.accion, { compact: true })
                          }`}
                        >
                          <option value="">Seleccionar</option>
                          <option value="PEN">Soles (PEN)</option>
                          <option value="USD">Dólares (USD)</option>
                        </select>
                        {motivoVisible(campoVerificacion(verificacionOcr, "moneda")) && (
                          <p className="flex items-center gap-1 truncate text-[10px] leading-tight text-gray-500 dark:text-zinc-400">
                            <CompactVerificacionIcon accion={campoVerificacion(verificacionOcr, "moneda")?.accion} />
                            {motivoVisible(campoVerificacion(verificacionOcr, "moneda"))}
                          </p>
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <label className="block text-xs font-medium text-gray-600 dark:text-zinc-400">
                          Anexo <span className="text-red-500 dark:text-red-400">*</span>
                        </label>
                        <select
                          id="field-anexo-compact"
                          name="anexo"
                          value={editableData.anexo}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? false : isFullEditDisabled}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-sm font-mono outline-none transition-colors focus:ring-2 ${
                            !editableData.anexo
                              ? "border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20"
                              : "border-gray-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
                          }`}
                        >
                          <option value="">{filteredAnexos.length === 0 ? "N/A" : "Seleccionar"}</option>
                          {filteredAnexos.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="space-y-0.5">
                        <label className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600 dark:text-zinc-400">
                          <span>Importe</span>
                          <button
                            type="button"
                            onClick={() => runCompactSearch("amount")}
                            disabled={!compactVoucherUrl || isCompactSearching}
                            className="inline-flex h-6 min-w-[4.75rem] shrink-0 items-center justify-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 text-[10px] font-semibold text-violet-700 transition-colors hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-900/50 dark:bg-violet-900/30 dark:text-violet-200 dark:hover:bg-violet-900/50"
                            title="Buscar importe"
                            aria-label="Buscar importe"
                          >
                            <Search className="h-3 w-3" />
                            <span>Buscar</span>
                          </button>
                        </label>
                        <input
                          type="number"
                          name="monto"
                          value={editableData.monto}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? true : isFullEditDisabled}
                          className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm font-semibold font-mono text-right outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                          placeholder="0.00"
                          step="0.01"
                        />
                        {motivoVisible(campoVerificacion(verificacionOcr, "monto")) && (
                          <p className="flex items-center gap-1 truncate text-[10px] leading-tight text-gray-500 dark:text-zinc-400">
                            <CompactVerificacionIcon accion={campoVerificacion(verificacionOcr, "monto")?.accion} />
                            {motivoVisible(campoVerificacion(verificacionOcr, "monto"))}
                          </p>
                        )}
                      </div>

                      <div className="space-y-0.5">
                        <label className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600 dark:text-zinc-400">
                          <span>Nro. op.</span>
                          <button
                            type="button"
                            onClick={() => runCompactSearch("operation")}
                            disabled={!compactVoucherUrl || isCompactSearching}
                            className="inline-flex h-6 min-w-[4.75rem] shrink-0 items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[10px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-900/50 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50"
                            title="Buscar nro. operación"
                            aria-label="Buscar nro. operación"
                          >
                            <Search className="h-3 w-3" />
                            <span>Buscar</span>
                          </button>
                        </label>
                        <input
                          type="text"
                          name="numero_operacion_banco"
                          value={editableData.numero_operacion_banco}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? true : isFullEditDisabled}
                          className={`w-full rounded-lg border px-2.5 py-1.5 text-sm font-semibold font-mono outline-none transition-colors focus:ring-2 ${nroOperacionClasses}`}
                          placeholder="pega la operacion"
                        />
                      </div>

                      <div className="space-y-0.5">
                        <label className="flex items-center justify-between gap-2 text-xs font-medium text-gray-600 dark:text-zinc-400">
                          <span>Fecha depósito</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleChange({ target: { name: "fecha_deposito", value: getTodayDateInputValue() } })
                            }
                            disabled={isFieldsOnlyEdit ? true : isFullEditDisabled}
                            className="inline-flex h-6 min-w-[3.25rem] shrink-0 items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 text-[10px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-900/50 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50"
                            title="Usar fecha de hoy"
                            aria-label="Usar fecha de hoy"
                          >
                            <Calendar className="h-3 w-3" />
                            <span>Hoy</span>
                          </button>
                        </label>
                        <input
                          type="date"
                          name="fecha_deposito"
                          value={editableData.fecha_deposito}
                          onChange={handleChange}
                          disabled={isFieldsOnlyEdit ? true : isFullEditDisabled}
                          className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        {motivoVisible(campoVerificacion(verificacionOcr, "fecha_deposito")) && (
                          <p className="flex items-center gap-1 truncate text-[10px] leading-tight text-gray-500 dark:text-zinc-400">
                            <CompactVerificacionIcon accion={campoVerificacion(verificacionOcr, "fecha_deposito")?.accion} />
                            {motivoVisible(campoVerificacion(verificacionOcr, "fecha_deposito"))}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={handleCheckDuplicatesWithFeedback}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={isProcessing || !canCheckDuplicates}
                      >
                        <AlertCircle className="h-3.5 w-3.5" />
                        Duplicados
                      </button>

                      {/* Cluster administrativo: SQL, Regularizar y Marcar
                          antiguo agrupados en un fondo tenue para que no
                          compitan en peso visual con Duplicados/Rechazar,
                          que son las acciones críticas de esta barra. */}
                      {(deposit.estado === "rechazado" || isDepositAntiguo(deposit) || canRegularize) && (
                        <div className="flex shrink-0 flex-nowrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50/70 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-800/40">
                          {/* Rechazado: "Volver a pendiente" vive acá (antes era
                              el botón "Pendiente" de la cabecera), igual que en
                              la botonera del modal completo. */}
                          {deposit.estado === "rechazado" && (
                            <button
                              type="button"
                              onClick={handleRestoreToPending}
                              disabled={isProcessing}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                              title="Restaurar depósito a pendiente"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Volver a pendiente
                            </button>
                          )}
                          {isDepositAntiguo(deposit) && (
                            <button
                              type="button"
                              onClick={openSqlMovementsModal}
                              disabled={isProcessing}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-slate-700 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                              title="Ver movimientos SQL por identificar"
                            >
                              <Search className="h-3.5 w-3.5" />
                              SQL
                            </button>
                          )}
                          {/* Regularizar/Marcar antiguo: mismas condiciones que el
                              modal completo (solo finanzas/admin) -- ver esas
                              mismas reglas más abajo en el return no-compacto. */}
                          {canRegularize &&
                            deposit.estado === "confirmado" &&
                            !deposit.pendiente_regularizar && (
                              <button
                                type="button"
                                onClick={handleMarkRegularize}
                                disabled={isMarkingRegularize}
                                className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-800 transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50"
                                title="Marcar para regularizar el voucher"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Regularizar
                              </button>
                            )}
                          {canRegularize && deposit.pendiente_regularizar && (
                            <>
                              <button
                                type="button"
                                onClick={() => setShowRegularizeUpload(true)}
                                className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-purple-100 px-3 py-1.5 text-sm font-medium text-purple-800 transition-colors hover:bg-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:hover:bg-purple-900/50"
                                title="Subir la nueva imagen/pdf del voucher"
                              >
                                <UploadCloud className="h-3.5 w-3.5" />
                                Subir imagen
                              </button>
                              <button
                                type="button"
                                onClick={handleUnmarkRegularize}
                                disabled={isMarkingRegularize}
                                className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
                                title="Quitar la marca de regularizar"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Quitar marca
                              </button>
                            </>
                          )}
                          {canRegularize && !depositIsAntiguo && deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                            <button
                              type="button"
                              onClick={handleMarkAntiguo}
                              disabled={isMarkingAntiguo}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-300 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                              title="Marcar este depósito como antiguo manualmente"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Marcar antiguo
                            </button>
                          )}
                          {canRegularize && depositIsAntiguo && deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                            <button
                              type="button"
                              onClick={handleUnmarkAntiguo}
                              disabled={isMarkingAntiguo}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-400 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-600 dark:text-slate-100 dark:hover:bg-slate-500"
                              title="Quitar la marca de antiguo"
                            >
                              <RotateCw className="h-3.5 w-3.5" />
                              Quitar antiguo
                            </button>
                          )}
                        </div>
                      )}

                      {/* Depósito ya resuelto: sin decisión que tomar (misma
                          regla que la botonera del modal completo). */}
                      {deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                        <button
                          type="button"
                          onClick={() => setIsRejectionModalOpen(true)}
                          disabled={isProcessing}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Rechazar
                        </button>
                      )}
                    </div>

                    {/* Barra de estado: línea 1 = duplicados (incluye "comprobando…"
                        y los avisos pendientes, p. ej. N° del voucher); línea 2 =
                        resultado de la búsqueda en la pestaña del banco. */}
                    <div
                      className={`flex w-full flex-none items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                        isChecking
                          ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/50 dark:bg-blue-900/30 dark:text-blue-200"
                          : checkResult.checked
                            ? checkResult.isDuplicate
                              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-900/30 dark:text-rose-200"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-900/30 dark:text-emerald-200"
                            : checkResult.message
                              ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-900/30 dark:text-amber-200"
                              : compactSearchStatusClass
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5 leading-tight">
                        {(isChecking || checkResult.message) && (
                          <span className="block whitespace-normal">
                            {isChecking ? "Comprobando duplicados..." : checkResult.message}
                          </span>
                        )}
                        {(isCompactSearching || compactSearchStatus !== "Sin verificar." || !(isChecking || checkResult.message)) && (
                          <span className="block whitespace-normal opacity-80">
                            {isCompactSearching ? "Buscando..." : compactSearchStatus}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Historial de rechazos regularizados -- versión compacta
                        del mismo bloque del modal completo, ver ahí el
                        comentario largo. Solo un link por evento, sin
                        motivo/observaciones (no hay espacio en este panel). */}
                    {canRegularize && rechazosHistorial.length > 0 && (
                      <div className="flex w-full flex-none flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs dark:border-amber-900/50 dark:bg-amber-900/20">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Rechazado antes ({rechazosHistorial.length}):
                        </span>
                        {rechazosHistorial.map((r) => (
                          <a
                            key={r.id}
                            href={getRechazoHistorialImagenUrl(r.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-amber-900/40"
                            title={r.motivoRechazo || r.observaciones || "Ver voucher rechazado"}
                          >
                            <Eye className="h-3 w-3" />
                            {new Date(r.fechaRechazo || r.createdAt).toLocaleDateString("es-ES")}
                          </a>
                        ))}
                      </div>
                    )}

                  </div>
                </div>
              <div className="flex min-h-0 flex-1 self-stretch flex-col rounded-lg border border-gray-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
                <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-gray-200 bg-black/80 dark:border-zinc-700">
                  {/* Rotar/Abrir flotan sobre la imagen (esquina superior
                      derecha) en vez de una fila aparte arriba -- el nombre
                      del cliente ya se ve en la cabecera (campo Cliente), no
                      hace falta repetirlo acá. Mismo patrón que el side
                      panel de AppExtension (.preview-toolbar en
                      sidepanel.css). */}
                  {compactVoucherUrl && (
                    <div className="absolute right-2 top-2 z-10 flex items-center gap-2">
                      {!compactUsesIframe && !voucherImgFailed && (
                        <button
                          type="button"
                          onClick={rotateVoucherImage}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                          title="Rotar imagen"
                          aria-label="Rotar imagen"
                        >
                          <RotateCw className="h-4 w-4" />
                        </button>
                      )}
                      <a
                        href={compactVoucherUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                        title="Abrir en pestaña nueva"
                        aria-label="Abrir en pestaña nueva"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  )}

                  {!compactVoucherUrl ? (
                    <div className="flex h-full min-h-0 items-center justify-center p-6 text-center text-sm text-slate-300">
                      No hay voucher disponible.
                    </div>
                  ) : compactUsesIframe || voucherImgFailed ? (
                    <div className="absolute inset-0">
                      <iframe
                        src={`${compactVoucherUrl}#toolbar=1&navpanes=1&scrollbar=1&view=Fit`}
                        title="Voucher lateral"
                        className="h-full w-full border-0 bg-black"
                      />
                    </div>
                  ) : (
                    <div
                      className="absolute inset-0 flex items-center justify-center bg-black"
                      onWheel={handleVoucherWheelZoom}
                      onMouseDown={handleVoucherDragStart}
                      onMouseMove={handleVoucherDragMove}
                      onMouseUp={stopVoucherDrag}
                      onMouseLeave={stopVoucherDrag}
                      onDoubleClick={resetVoucherZoom}
                      title="Rueda del mouse para acercar/alejar. Doble clic para restablecer."
                    >
                      <img
                        src={compactVoucherUrl}
                        alt={`Voucher ${deposit.numero_voucher || deposit.numero_operacion}`}
                        className="max-h-full max-w-full object-contain object-center transition-transform duration-150"
                        style={{
                          transform: `translate(${voucherZoomOffset.x}px, ${voucherZoomOffset.y}px) scale(${voucherZoomScale}) rotate(${voucherRotation}deg)`,
                          cursor: voucherZoomScale > 1 ? "grab" : "default",
                        }}
                        onError={() => {
                          if (compactVoucherUrl) setVoucherImgFailed(true);
                        }}
                      />
                    </div>
                  )}

                </div>

                {/* Cliente y botón abrir quedan arriba para mantener el card compacto */}
              </div>

              {isContactModalOpen && (
                <div
                  className="absolute inset-0 z-[200] flex items-center justify-center bg-black/60 p-4"
                  onClick={() => setIsContactModalOpen(false)}
                >
                  <div
                    className="w-full max-w-3xl overflow-hidden rounded-lg bg-white shadow-xl dark:bg-zinc-900"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
                      <div>
                        <h3 className="text-base font-semibold text-gray-900 dark:text-zinc-100">
                          Datos del contacto
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Información de la persona y sucursal asociada al depósito.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsContactModalOpen(false)}
                        className="rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-zinc-700 dark:hover:text-white"
                        title="Cerrar"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="max-h-[70vh] overflow-y-auto p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {compactContactRows.map((row) => (
                          <div
                            key={row.label}
                            className="rounded-lg border border-gray-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60"
                          >
                            <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                              {row.label}
                            </div>
                            <div className="mt-1 break-words text-sm font-mono text-slate-900 dark:text-slate-100">
                              {row.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 border-t border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
                      <button
                        type="button"
                        onClick={() => setIsContactModalOpen(false)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {duplicateModalMode === "no_duplicate" && (
                <div
                  className="absolute inset-0 z-[210] flex items-center justify-center bg-black/70 p-4"
                  onClick={() => {
                    setDuplicateModalMode("none");
                    setIsNoDuplicateModalOpen(false);
                  }}
                >
                  <div
                    className="w-full max-w-4xl overflow-hidden rounded-lg bg-white shadow-xl dark:bg-zinc-900"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/40 dark:bg-emerald-900/20">
                      <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-emerald-500 p-2">
                          <CheckCircle className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-emerald-900 dark:text-emerald-100">
                            Sin duplicados
                          </h3>
                          <p className="text-sm text-emerald-700 dark:text-emerald-200">
                            No se encontraron coincidencias. Puedes confirmar el depósito.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDuplicateModalMode("none");
                          setIsNoDuplicateModalOpen(false);
                        }}
                        className="rounded-full p-2 text-emerald-700 transition-colors hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                        title="Cerrar"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    <div className="p-4">
                      <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800/60">
                        <div className="mb-2 text-sm font-semibold text-gray-900 dark:text-zinc-100">
                          Datos de la tienda
                        </div>
                        <div className="whitespace-pre-line rounded-lg border border-slate-200 bg-white px-4 py-3 font-mono text-sm leading-6 text-slate-900 dark:border-slate-700 dark:bg-zinc-950/30 dark:text-slate-100">
                          {compactStoreDataSnapshot}
                        </div>
                      </div>
                    </div>

                    {/* Confirmado/rechazado: no se ofrece Confirmar (misma
                        regla que la botonera del modal completo). */}
                    {deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                    <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
                      <button
                        type="button"
                        onClick={() => handleConfirmDepositWithFeedback(closeDuplicateModal)}
                        disabled={!canConfirm || isSending || isProcessing}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                        title="Confirmar depósito"
                      >
                        {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                        Confirmar
                      </button>
                    </div>
                    )}
                  </div>
                </div>
              )}

              {duplicateModalMode === "duplicate" && (
                <div
                  className="absolute inset-0 z-[210] flex items-center justify-center bg-black/80 p-4"
                  onClick={() => {
                    setDuplicateModalMode("none");
                    setIsDuplicatesModalOpen(false);
                  }}
                >
                  <div
                    className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-xl dark:bg-zinc-800"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-gray-200 bg-red-50 p-4 dark:border-zinc-700 dark:bg-red-900/20">
                      <div className="flex items-center space-x-3">
                        <div className="rounded-lg bg-red-500 p-2">
                          <AlertCircle className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-red-900 dark:text-red-100">
                            Depósitos Duplicados Encontrados
                          </h3>
                          <p className="text-sm text-red-700 dark:text-red-300">
                            Se encontraron {duplicateDeposits.length} depósito(s) con datos similares
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setDuplicateModalMode("none");
                          setIsDuplicatesModalOpen(false);
                        }}
                        className="rounded-full p-2 transition-colors hover:bg-red-100 dark:hover:bg-red-900/40"
                        title="Cerrar"
                      >
                        <X className="h-5 w-5 text-red-600 dark:text-red-400" />
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4">
                      <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                        <div className="text-sm font-semibold text-red-900 dark:text-red-100">
                          Depósitos duplicados encontrados
                        </div>
                        <div className="mt-1 text-sm text-red-700 dark:text-red-200">
                          Se muestran los depósitos encontrados como cards individuales.
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {duplicateDeposits.map((dup, index) => {
                          const statusInfo = getStatusInfo(dup.estado);
                          const StatusIcon = statusInfo.Icon;
                          return (
                            <div
                              key={dup.id || `${dup.numero_operacion_banco || dup.numero_operacion || "dup"}-${index}`}
                              className="rounded-lg border border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Duplicado #{index + 1}
                                  </div>
                                  <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {dup.sucursal?.nombre || "Sin sucursal"}
                                  </div>
                                </div>
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${statusInfo.color}`}>
                                  <StatusIcon className="h-3.5 w-3.5" />
                                  {statusInfo.label}
                                </span>
                              </div>

                              <div className="mt-4 grid gap-2 text-sm">
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Empresa
                                  </div>
                                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {dup.empresa?.nombre || "-"}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Banco
                                  </div>
                                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {dup.banco?.abreviatura || dup.banco?.nombre || "-"}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Nro. operación
                                  </div>
                                  <div className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                                    {dup.numero_operacion_banco || dup.numero_operacion || "-"}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Importe
                                  </div>
                                  <div className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                                    {formatCompactMoney(dup.monto, dup.moneda)}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Fecha depósito
                                  </div>
                                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {dup.fecha_deposito || "-"}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Fecha registro
                                  </div>
                                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {formatDepositDateTime(dup.fecha_registro)}
                                  </div>
                                </div>
                                <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-zinc-800/70 md:col-span-2">
                                  <div className="text-xs font-medium text-gray-600 dark:text-zinc-400">
                                    Personal
                                  </div>
                                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                                    {dup.trabajador?.nombre || "-"}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-gray-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800">
                      <button
                        onClick={() => {
                          setDuplicateModalMode("none");
                          setIsDuplicatesModalOpen(false);
                        }}
                        className="rounded-lg bg-gray-600 px-4 py-2 font-medium text-white transition-colors hover:bg-gray-700"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          </motion.div>
          {compactActionToast && (
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-4"
              onClick={closeCompactToast}
            >
              <div
                className="w-full max-w-md rounded-lg bg-white p-8 text-center shadow-xl dark:bg-zinc-900"
                onClick={(event) => event.stopPropagation()}
              >
                <div
                  className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
                    compactActionToast.tone === "error"
                      ? "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300"
                      : compactActionToast.tone === "warning"
                        ? "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300"
                        : "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
                  }`}
                >
                  {compactActionToast.tone === "error" ? (
                    <XCircle className="h-8 w-8" />
                  ) : compactActionToast.tone === "warning" ? (
                    <AlertTriangle className="h-8 w-8" />
                  ) : (
                    <CheckCircle className="h-8 w-8" />
                  )}
                </div>
                <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {compactActionToast.message}
                </p>
                <button
                  type="button"
                  onClick={closeCompactToast}
                  className={`mt-6 w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors ${
                    compactActionToast.tone === "error"
                      ? "bg-red-600 hover:bg-red-700"
                      : compactActionToast.tone === "warning"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  Aceptar
                </button>
              </div>
            </div>
          )}
          {isRejectionModalOpen && (
            <RejectionModal
              onClose={() => setIsRejectionModalOpen(false)}
              onConfirm={handleConfirmRejection}
              initialReason={duplicateRejectionReason}
              deposit={deposit}
            />
          )}
          {isPickerOpen && (
            <GoogleDrivePicker
              onClose={() => setIsPickerOpen(false)}
              onFileSelect={handleFileSelectFromPicker}
            />
          )}
          {showRegularizeUpload && (
            <RegularizeImageModal
              deposit={deposit}
              onClose={() => setShowRegularizeUpload(false)}
              onSubmit={handleSubmitRegularizeImage}
            />
          )}

        </div>
        </AnimatePresence>
      </>
    );
  }


  return (
    <>
      {sqlMovementsModalPortal}
      {sqlSelectionToast ? (
        <div className="fixed left-1/2 top-4 z-[220] -translate-x-1/2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 shadow-lg dark:border-emerald-900/60 dark:bg-emerald-900/30 dark:text-emerald-100">
          {sqlSelectionToast}
        </div>
      ) : null}
      {compactActionToast && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 p-4"
          onClick={closeCompactToast}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl dark:bg-zinc-900"
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
                compactActionToast.tone === "error"
                  ? "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-300"
                  : compactActionToast.tone === "warning"
                    ? "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300"
              }`}
            >
              {compactActionToast.tone === "error" ? (
                <XCircle className="h-8 w-8" />
              ) : compactActionToast.tone === "warning" ? (
                <AlertTriangle className="h-8 w-8" />
              ) : (
                <CheckCircle className="h-8 w-8" />
              )}
            </div>
            <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {compactActionToast.message}
            </p>
            <button
              type="button"
              onClick={closeCompactToast}
              className={`mt-6 w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors ${
                compactActionToast.tone === "error"
                  ? "bg-red-600 hover:bg-red-700"
                  : compactActionToast.tone === "warning"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              Aceptar
            </button>
          </div>
        </div>
      )}
      <div
        className={`fixed inset-0 z-50 flex items-center justify-center ${
          isCompactPresentation ? "bg-black/45 p-2 md:p-3" : "bg-black/60 dark:bg-black/70 p-4"
        }`}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.2 }}
          className={`bg-white dark:bg-zinc-800 w-full flex flex-col shadow-2xl ${
            isCompactPresentation
              ? "w-full max-w-[1400px] min-w-0 max-h-[96vh] h-[96vh] rounded-2xl"
              : "max-w-7xl max-h-[85vh] h-[85vh] md:max-h-[93vh] md:h-[93vh] rounded-xl"
          }`}
        >
          <div className="flex items-center justify-between gap-3 px-3 py-2 md:px-5 md:py-2.5 border-b border-gray-200 dark:border-zinc-700 flex-shrink-0">
            <div className="flex min-w-0 flex-1 items-center">
              {/* Cabecera en una sola línea: importe · empresa · banco · op ·
                  tiempos. Antes ocupaba tres renglones con poca información. */}
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <div className="flex shrink-0 items-center gap-2">
                  <h2 className="text-lg font-bold tabular-nums text-gray-900 dark:text-zinc-100">
                    {Number(deposit.monto || 0).toLocaleString("es-ES", { minimumFractionDigits: 2 })}
                  </h2>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-xs font-bold ${
                      String(deposit.moneda || "").toUpperCase() === "USD"
                        ? "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700"
                        : "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700"
                    }`}
                  >
                    {String(deposit.moneda || "").toUpperCase() === "USD" ? "USD" : "S/"}
                  </span>
                </div>
                <p className="min-w-0 truncate text-[13px] text-gray-600 dark:text-zinc-300">
                  {[deposit.empresa?.nombre, deposit.banco?.abreviatura, deposit.numero_operacion ? `Op. ${deposit.numero_operacion}` : null]
                    .filter(Boolean)
                    .join(" · ") || "Detalle del depósito"}
                </p>
                <div className="hidden sm:flex items-center gap-4 text-[13px]">
                  <span className="text-gray-600 dark:text-zinc-400">
                    Recibido:{" "}
                    <strong className="text-blue-600 dark:text-blue-400">
                      {receivedDate} {receivedTime}
                    </strong>
                  </span>
                  {originalReceivedText && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:border-amber-700/60 dark:bg-amber-900/30 dark:text-amber-300"
                      title="Este depósito fue traído de rezagados a hoy: 'Recibido' ya no refleja la fecha/hora real en que el vendedor lo subió."
                    >
                      🕓 Registrado originalmente: {originalReceivedText}
                    </span>
                  )}
                  {isResolved ? (
                    resolvedDate && (
                      <span className="text-gray-600 dark:text-zinc-400">
                        {deposit.estado === "confirmado" ? "✅" : "🚫"} {resolvedLabel}:{" "}
                        <strong
                          className={
                            deposit.estado === "confirmado"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-red-600 dark:text-red-400"
                          }
                        >
                          {resolvedDate} {resolvedTime}
                        </strong>
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-gray-600 dark:text-zinc-400">
                      Transcurrido:{" "}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                          elapsedMinutes >= 30
                            ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                            : elapsedMinutes >= 15
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
                        }`}
                        title="Tiempo en espera desde que se recibió el depósito"
                      >
                        <Clock className="h-3 w-3" />
                        {elapsedTime}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              {deposit.riesgo && (
                <span className="danger-blink inline-flex items-center gap-1.5 rounded-full border border-red-400 bg-red-100 px-3 py-1 text-sm font-bold uppercase tracking-wide text-red-700 dark:border-red-700 dark:bg-red-900/40 dark:text-red-200">
                  <AlertTriangle className="h-4 w-4" />
                  Riesgo · Revisar
                </span>
              )}
              {deposit.pendiente_regularizar && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-yellow-400 bg-yellow-100 px-3 py-1 text-sm font-bold uppercase tracking-wide text-yellow-800 dark:border-yellow-600 dark:bg-yellow-900/40 dark:text-yellow-200">
                  <FileText className="h-4 w-4" />
                  Pendiente regularizar
                </span>
              )}
              <span
                className={`inline-flex items-center space-x-2 px-3 py-1 rounded-full text-sm font-medium ${statusColor}`}
              >
                <StatusIcon className="h-4 w-4" />
                <span>{statusLabel}</span>
              </span>

              {isDepositAntiguo(deposit) && (
                <button
                  type="button"
                  onClick={openSqlMovementsModal}
                  className="flex items-center space-x-2 px-2 md:px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm font-medium transition-colors"
                  title="Ver movimientos SQL por identificar"
                >
                  <Search className="h-4 w-4" />
                  <span className="hidden md:inline">SQL</span>
                </button>
              )}


              {/* Chatwoot desactivado */}
              {false && (
                  <>
                    <button
                      onClick={() => {}}
                      className="flex items-center space-x-2 px-2 md:px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm font-medium transition-colors"
                      title="Ver conversación de Chatwoot embebida"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span className="hidden md:inline">Ver Chat</span>
                    </button>
                    <button
                      onClick={() => {
                        void 0;
                      }}
                      className="flex items-center space-x-2 px-2 md:px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors"
                      title="Abrir conversación en Chatwoot (nueva pestaña)"
                    >
                      <PanelRightOpen className="h-4 w-4" />
                      <span className="hidden md:inline">Ir al Chat</span>
                    </button>
                  </>
                )}

              <button
                type="button"
                onClick={toggleVoucherSide}
                className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                title={voucherOnRight ? "Mover el voucher a la izquierda" : "Mover el voucher a la derecha"}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Voucher {voucherOnRight ? "a la izquierda" : "a la derecha"}
              </button>

              <button
                onClick={onClose}
                className="p-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-700"
              >
                <X className="h-5 w-5 text-gray-500 dark:text-zinc-400" />
              </button>
            </div>
          </div>

          {/* En confirmados/rechazados validado_por queda guardado como
              "quién lo resolvió", no es un candado activo: no se muestra. */}
          {isLockedByOther && !isResolved && (
            <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-900/25 dark:text-amber-100">
              <div className="flex items-center gap-2">
                <Ban className="h-4 w-4 flex-shrink-0" />
                <span>
                  Este depósito está siendo validado por{" "}
                  <strong>{lockedByUser?.nombre || "otro usuario"}</strong>. Se muestra en solo lectura
                  hasta que lo libere.
                </span>
              </div>
            </div>
          )}

          {deposit.estado === "rechazado" &&
            rejectedObservationText.length > 0 && (
              <div
                className="border-b border-red-200 bg-red-50 px-5 py-1.5 text-[13px] text-red-800 dark:border-red-900/40 dark:bg-red-950/25 dark:text-red-100"
                title={rejectedObservationSummary}
              >
                <div className="flex items-start gap-2">
                  <div className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-600 dark:text-red-300">
                    Observación del rechazo
                  </div>
                  <div className="min-w-0 flex-1 whitespace-pre-wrap break-words leading-tight">
                    {rejectedObservationSummary}
                  </div>
                </div>
              </div>
            )}

          {/* Iframe de Chatwoot embebido */}

          <div
            className={`flex-1 min-h-0 overflow-y-auto lg:overflow-hidden ${
              isCompactPresentation ? "p-2.5 md:p-3" : "p-0"
            } bg-white dark:bg-zinc-800`}
          >
            {/* lg:grid-rows-[minmax(0,1fr)]: fija la fila al alto disponible. Sin
                esto la fila "auto" crecía al alto del contenido de la columna
                izquierda, el contenedor (overflow-hidden) la recortaba y las
                tarjetas de abajo (historiales, corrección) quedaban
                inaccesibles en vez de scrollear. */}
            <div className={`grid h-full grid-cols-1 lg:grid-rows-[minmax(0,1fr)] ${isCompactPresentation ? "gap-4 items-stretch lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]" : "gap-0 lg:grid-cols-9"}`}>
              <div className={`space-y-5 lg:h-full lg:min-h-0 lg:overflow-y-auto ${isCompactPresentation ? "lg:col-span-3 lg:pr-2" : `${voucherOnRight ? "lg:order-1" : "lg:order-2"} lg:col-span-4 px-5 py-5 md:px-7`}`}>
                <div
                  className={`relative w-full bg-white dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 border-l-4 ${getCardBorderColor(
                    "form",
                  )} rounded-lg p-4`}
                >
                  {/* Mientras no llega el detalle completo (GET /v1/deposits/{id})
                      no mostramos el formulario a medias (empresa/anexo en rojo,
                      "campos requeridos faltantes" engañoso) -- se ve roto y
                      ademas confunde, porque esos campos SI estan cargados,
                      solo que todavia no llegaron del backend. Se tapa con un
                      loader hasta que editableData ya refleje el deposito real. */}
                  {!isDetailLoaded && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-[1px]">
                      <Loader2 className="h-6 w-6 animate-spin text-gray-400 dark:text-zinc-500" />
                      <span className="text-xs text-gray-500 dark:text-zinc-400">
                        Cargando detalle del depósito...
                      </span>
                    </div>
                  )}
                  <DepositFormPanel
                    editableData={editableData}
                    handleChange={handleChange}
                    isFieldsOnlyEdit={isFieldsOnlyEdit}
                    isFullEditDisabled={isFullEditDisabled}
                    verificacionOcr={verificacionOcr}
                    activeEmpresas={activeEmpresas}
                    activeBancos={activeBancos}
                    filteredAnexos={filteredAnexos}
                    selectedMoneda={selectedMoneda}
                    nroOperacionClasses={nroOperacionClasses}
                    selectedBanco={selectedBanco}
                    deposit={deposit}
                  />
                  {!isFieldsOnlyEdit && (
                    <div className="mt-4 pt-4 border-t border-gray-100 dark:border-zinc-700">
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <h4 className="text-sm font-semibold text-gray-900 dark:text-zinc-100">
                            Verificación de duplicados
                          </h4>
                        </div>
                        <button
                          onClick={handleCheckDuplicatesWithFeedback}
                          disabled={isChecking || !canCheckDuplicates}
                          className="px-3 py-1.5 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 font-medium flex items-center justify-center disabled:bg-yellow-300 w-full sm:w-auto flex-shrink-0 text-sm"
                        >
                          {isChecking ? (
                            <Loader2 className="animate-spin mr-2" size={12} />
                          ) : (
                            <Search className="mr-2" size={12} />
                          )}
                          {isChecking
                            ? "Comprobando..."
                            : "Comprobar Duplicados"}
                        </button>
                      </div>
                      <AnimatePresence>
                        {(checkResult.checked || checkResult.message) && (
                          <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 10 }}
                            className={`mt-3 text-sm font-medium p-2.5 rounded-lg ${
                              isChecking
                                ? "bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300"
                                : checkResult.pending || (!checkResult.checked && !checkResult.isDuplicate)
                                  ? "bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200"
                                : checkResult.isDuplicate
                                  ? "bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300"
                                  : "bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                {checkResult.isDuplicate ? (
                                  <Info size={12} />
                                ) : isChecking ? (
                                  <Search size={12} />
                                ) : (
                                  <CheckCircle size={12} />
                                )}
                                <span className="whitespace-pre-line">{checkResult.message}</span>
                              </div>
                              {checkResult.isDuplicate &&
                                duplicateDeposits.length > 0 && (
                                  <button
                                    onClick={() => {
                                      openDuplicateModal("duplicate");
                                    }}
                                    className="ml-3 inline-flex items-center space-x-1 rounded bg-red-600 px-2 py-1 text-xs font-medium text-white flex-shrink-0 hover:bg-red-700"
                                  >
                                    <Eye size={12} />
                                    <span>Ver Duplicados</span>
                                  </button>
                                )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </div>

                <div
                  className={`w-full bg-white dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 border-l-4 ${
                    editingSolicitante
                      ? "border-l-blue-500 dark:border-l-blue-400"
                      : getCardBorderColor("solicitante")
                  } rounded-lg p-4`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-semibold text-gray-900 dark:text-zinc-100">
                      Solicitante
                    </h4>
                  </div>

                  {editingSolicitante ? (
                    <div className="space-y-3">
                      {/* Campo de búsqueda de trabajador */}
                      <div className="relative">
                        <label className="block text-xs font-medium text-gray-700 dark:text-zinc-300 mb-1">
                          Buscar Vendedor (nombre o teléfono)
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={searchTrabajador}
                            onChange={(e) =>
                              setSearchTrabajador(e.target.value)
                            }
                            placeholder="Escribe para buscar..."
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 dark:border-zinc-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-zinc-700 text-gray-900 dark:text-zinc-100"
                            autoComplete="off"
                          />
                          {buscandoTrabajador && (
                            <div className="absolute right-2 top-1/2 transform -translate-y-1/2">
                              <div className="animate-spin h-4 w-4 border-2 border-blue-500 border-t-transparent rounded-full"></div>
                            </div>
                          )}
                        </div>

                        {/* Lista de trabajadores encontrados */}
                        {trabajadoresEncontrados.length > 0 && (
                          <div className="absolute z-10 w-full mt-1 bg-white dark:bg-zinc-800 border border-gray-300 dark:border-zinc-600 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                            {trabajadoresEncontrados.map((trabajador) => (
                              <button
                                key={trabajador.id}
                                onClick={() =>
                                  seleccionarTrabajador(trabajador)
                                }
                                className="w-full px-3 py-2 text-left hover:bg-gray-100 dark:hover:bg-zinc-700 border-b border-gray-100 dark:border-zinc-600 last:border-b-0 text-sm"
                              >
                                <div className="font-medium text-gray-900 dark:text-zinc-100">
                                  {trabajador.nombre}
                                </div>
                                <div className="text-xs text-gray-500 dark:text-zinc-400">
                                  📱 {trabajador.telefono_origen} • 🏢{" "}
                                  {trabajador.sucursal?.nombre ||
                                    "Sin sucursal"}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Datos seleccionados */}
                      {solicitanteData.trabajador_id && (
                        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded p-3">
                          <div className="grid grid-cols-1 gap-2 text-sm">
                            <div>
                              <span className="font-medium text-blue-800 dark:text-blue-200">
                                Vendedor:
                              </span>
                              <span className="ml-2 text-gray-900 dark:text-zinc-100">
                                {solicitanteData.trabajador_nombre}
                              </span>
                            </div>
                            <div>
                              <span className="font-medium text-blue-800 dark:text-blue-200">
                                Sucursal:
                              </span>
                              <span className="ml-2 text-gray-900 dark:text-zinc-100">
                                {solicitanteData.sucursal_nombre ||
                                  "Sin sucursal"}
                              </span>
                            </div>
                            <div>
                              <span className="font-medium text-blue-800 dark:text-blue-200">
                                Teléfono:
                              </span>
                              <span className="ml-2 text-gray-900 dark:text-zinc-100">
                                {solicitanteData.telefono_origen}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Botones de acción */}
                      <div className="flex items-center justify-end space-x-2 pt-2 border-t border-gray-200 dark:border-zinc-600">
                        <button
                          onClick={cancelarEdicionSolicitante}
                          disabled={isProcessing}
                          className="px-3 py-1 text-xs bg-gray-100 dark:bg-zinc-700 text-gray-700 dark:text-zinc-300 rounded hover:bg-gray-200 dark:hover:bg-zinc-600 transition-colors disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={guardarCambiosSolicitante}
                          disabled={
                            isProcessing || !solicitanteData.trabajador_id
                          }
                          className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-1"
                        >
                          {isProcessing ? (
                            <>
                              <div className="animate-spin h-3 w-3 border border-white border-t-transparent rounded-full"></div>
                              <span>Guardando...</span>
                            </>
                          ) : (
                            <span>Guardar</span>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 truncate">
                          <Building2 className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-zinc-500" />
                          <span
                            className="font-semibold text-gray-900 dark:text-zinc-100 text-base truncate"
                            title={deposit.sucursal?.nombre}
                          >
                            {deposit.sucursal?.nombre || "-"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 truncate">
                          <User className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-zinc-500" />
                          <span
                            className="font-semibold text-gray-900 dark:text-zinc-100 text-base truncate"
                            title={deposit.trabajador?.nombre}
                          >
                            {deposit.trabajador?.nombre || "-"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 truncate">
                          <Phone className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-zinc-500" />
                          <span className="font-semibold text-gray-900 dark:text-zinc-100 text-base truncate">
                            {deposit.trabajador?.telefono_origen || "-"}
                          </span>
                        </div>
                      </div>

                      {/* Chat flotante con el trabajador (solicitante) */}
                      {deposit.trabajador && (
                        <div className="pt-3 border-t border-gray-200 dark:border-zinc-600 space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              trackAction("abrir_chat") ||
                              window.dispatchEvent(
                                new CustomEvent("confirmo:open-vendor-chat", {
                                  detail: {
                                    // Cuenta de la app que ENVIÓ el depósito: es la
                                    // clave exacta del chat. Teléfono/nombre del
                                    // trabajador quedan solo como respaldo.
                                    vendedorId: deposit.vendedor_id,
                                    id: deposit.trabajador?.id,
                                    nombre: deposit.trabajador?.nombre,
                                    telefono: deposit.trabajador?.telefono_origen,
                                  },
                                }),
                              )
                            }
                            className="w-full px-3 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 font-medium text-sm flex items-center justify-center space-x-2 transition-colors"
                            title="Abrir chat con el trabajador"
                          >
                            <MessageSquare size={14} />
                            <span>Chat con el trabajador</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Historial de rechazos regularizados: solo aparece si este
                    depósito fue rechazado y luego regularizado por el
                    vendedor desde la app al menos una vez (PUT /regularize
                    guarda una fila por cada ciclo, ver fetchRechazosHistorial
                    más arriba). Se oculta si no hay nada que mostrar -- no
                    tiene sentido una tarjeta vacía para el caso común. */}
                {canRegularize && rechazosHistorial.length > 0 && (
                  <div className="w-full bg-white dark:bg-zinc-800/50 border border-gray-200 dark:border-zinc-700 border-l-4 border-l-amber-500 dark:border-l-amber-400 rounded-lg p-2 shadow-md dark:shadow-black/30">
                    <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-800 dark:text-zinc-200">
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                      Historial de Rechazos
                    </h4>
                    <div className="space-y-2">
                      {rechazosHistorial.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs dark:border-amber-900/50 dark:bg-amber-900/20"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-amber-900 dark:text-amber-200">
                              {r.fechaRechazo
                                ? new Date(r.fechaRechazo).toLocaleString("es-ES")
                                : new Date(r.createdAt).toLocaleString("es-ES")}
                            </span>
                            {r.imagenVoucherRechazada && (
                              <a
                                href={getRechazoHistorialImagenUrl(r.id)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-800 dark:text-amber-200 dark:hover:bg-amber-900/40"
                              >
                                <Eye className="h-3 w-3" />
                                Ver voucher rechazado
                              </a>
                            )}
                          </div>
                          {(r.motivoRechazo || r.observaciones) && (
                            <p className="mt-1 text-amber-800 dark:text-amber-300">
                              {r.motivoRechazo || r.observaciones}
                            </p>
                          )}
                          <p className="mt-1 text-[10px] text-amber-700/80 dark:text-amber-400/80">
                            {r.rechazadoPorNombre && `Rechazado por ${r.rechazadoPorNombre}`}
                            {r.rechazadoPorNombre && r.regularizadoPorNombre && " · "}
                            {r.regularizadoPorNombre && `Regularizado por ${r.regularizadoPorNombre}`}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {canRegularize && isLoadingRechazosHistorial && rechazosHistorial.length === 0 && (
                  <div className="w-full text-center text-xs text-gray-400 dark:text-zinc-500">
                    Cargando historial de rechazos...
                  </div>
                )}

                {/* Corrección administrativa de depósitos CONFIRMADOS (solo
                    admin) + historial de correcciones (finanzas/admin). Ver
                    ConfirmedDepositAdminPanel.jsx. */}
                <ConfirmedDepositAdminPanel
                  deposit={deposit}
                  empresas={empresas}
                  bancos={bancos}
                  cuentas={cuentas}
                  isAdmin={userRolForRegularize === "admin"}
                  canViewHistory={canRegularize}
                  onDepositUpdated={(updated) =>
                    onUpdateDeposit({ ...deposit, ...updated }, { skipPersist: true })
                  }
                />

                {/* Mensaje de campos requeridos debajo del card Datos del Solicitante.
                    Se oculta mientras isDetailLoaded es false: recien sabemos
                    si de verdad faltan datos (o si solo no llego el detalle
                    todavia) una vez que editableData quedo inicializado con
                    la respuesta completa de GET /v1/deposits/{id}. */}
                {isDetailLoaded &&
                  (!editableData.empresa_id ||
                  !editableData.banco_id ||
                  !editableData.anexo ||
                  !selectedMoneda) && (
                  <div className="w-full p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                    <p className="text-sm text-yellow-800 dark:text-yellow-200 font-medium">
                      ⚠️ Campos requeridos faltantes:
                    </p>
                    <ul className="text-xs text-yellow-700 dark:text-yellow-300 mt-1 ml-4 space-y-0.5">
                      {!editableData.empresa_id && (
                        <li>
                          <button
                            type="button"
                            onClick={() => focusMissingField("field-empresa_id")}
                            className="underline decoration-dotted underline-offset-2 hover:text-yellow-900 dark:hover:text-yellow-100"
                          >
                            • Empresa
                          </button>
                        </li>
                      )}
                      {!editableData.banco_id && (
                        <li>
                          <button
                            type="button"
                            onClick={() => focusMissingField("field-banco_id")}
                            className="underline decoration-dotted underline-offset-2 hover:text-yellow-900 dark:hover:text-yellow-100"
                          >
                            • Banco
                          </button>
                        </li>
                      )}
                      {!editableData.anexo && (
                        <li>
                          <button
                            type="button"
                            onClick={() => focusMissingField("field-anexo")}
                            className="underline decoration-dotted underline-offset-2 hover:text-yellow-900 dark:hover:text-yellow-100"
                          >
                            • Anexo
                          </button>
                        </li>
                      )}
                      {!selectedMoneda && (
                        <li>
                          <button
                            type="button"
                            onClick={() => focusMissingField("field-moneda")}
                            className="underline decoration-dotted underline-offset-2 hover:text-yellow-900 dark:hover:text-yellow-100"
                          >
                            • Moneda
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>

              <DepositVoucherPanel
                  displayVoucherUrl={displayVoucherUrl}
                  deposit={deposit}
                  setIsFloatingIframeOpen={setIsFloatingIframeOpen}
                  isLoading={!isDetailLoaded}
                  layoutClassName={
                    isCompactPresentation
                      ? "lg:col-span-6"
                      : `${voucherOnRight ? "lg:order-2 lg:border-l" : "lg:order-1 lg:border-r"} lg:col-span-5 bg-gray-50 dark:bg-zinc-900/60 border-b lg:border-b-0 border-gray-200 dark:border-zinc-700 p-5`
                  }
                />
            </div>
          </div>

          <div
            className={`flex flex-shrink-0 items-center justify-end gap-2 border-t border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 ${
              isCompactPresentation ? "rounded-b-2xl p-3" : "rounded-b-xl px-6 py-3.5"
            }`}
          >
            <div className="mr-auto hidden md:flex items-center gap-3 text-xs text-gray-500 dark:text-zinc-400">
              <span>
                Esc: cerrar
                {canDecide && " · Ctrl+Enter: confirmar · Alt+R: rechazar"}
              </span>
              {showAutoNextOption && canDecide && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-gray-200 bg-white px-2 py-0.5 text-gray-600 hover:bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5"
                    checked={autoNextEnabled}
                    onChange={(e) => {
                      setAutoNextEnabled(e.target.checked);
                      setAutoNextPreference(e.target.checked);
                    }}
                  />
                  Abrir el siguiente pendiente al terminar
                </label>
              )}
            </div>
            {isFieldsOnlyEdit ? (
              <>
                <button
                  onClick={onClose}
                  className="px-3 py-1.5 bg-gray-200 dark:bg-zinc-700 text-gray-800 dark:text-zinc-200 rounded-md hover:bg-gray-300 dark:hover:bg-zinc-600 font-medium text-sm"
                >
                  Cancelar
                </button>
                {displayVoucherUrl && (
                  <button
                    onClick={() =>
                      trackAction("panel_lateral") ||
                      onOpenVoucherWindow(displayVoucherUrl, {
                        fecha_deposito:
                          editableData.fecha_deposito || deposit.fecha_deposito,
                        fechaDeposito:
                          editableData.fecha_deposito || deposit.fecha_deposito,
                        numero_operacion_solicitante: deposit.numero_operacion,
                        numero_operacion_voucher:
                          deposit.numero_operacion_voucher ?? deposit.numero_operacion ?? "",
                        es_antiguo: depositIsAntiguo,
                        numero_operacion_banco:
                          editableData.numero_operacion_banco ||
                          deposit.numero_operacion_banco ||
                          "",
                        importe: editableData.monto || deposit.monto,
                        moneda: selectedMoneda || "",
                        cliente: editableData.cliente || deposit.cliente,
                        anexo: editableData.anexo || deposit.anexo || "",
                        anexoOptions: filteredAnexos,
                        bancoOptions: getBancoOptions(activeBancos),
                        cuentasBancarias: getCuentasBancariasForEmpresa(
                          deposit,
                          cuentas,
                        ),
                        empresaId:
                          editableData.empresa_id ||
                          deposit.empresa?.id ||
                          deposit.empresa_id ||
                          "",
                        empresa: deposit.empresa?.nombre || "",
                        bancoId:
                          editableData.banco_id ||
                          deposit.banco?.id ||
                          deposit.banco_id ||
                          "",
                        estado: deposit.estado,
                        sucursal: deposit.sucursal?.nombre || "",
                        banco:
                          deposit.banco?.abreviatura || deposit.banco?.nombre || "",
                        monto: editableData.monto || deposit.monto,
                        deposit_id: deposit.id,
                        // Niubiz exige tarjeta para confirmar desde el panel lateral.
                        numeroTarjeta:
                          editableData.numero_tarjeta || deposit.numero_tarjeta || "",
                        verificacionOcr,
                      })
                    }
                    className="px-2 md:px-3 py-1.5 bg-purple-600 text-white rounded-md hover:bg-purple-700 font-medium flex items-center justify-center space-x-2 text-sm"
                    title="Abrir panel lateral"
                  >
                    <PanelRightOpen size={12} />
                    <span className="hidden md:inline">Panel Lateral</span>
                  </button>
                )}
                <button
                  onClick={handleSaveChanges}
                  className="px-3 md:px-4 py-1.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium flex items-center justify-center space-x-2 text-sm"
                >
                  <Save size={12} />
                  <span className="hidden sm:inline">Guardar Cambios</span>
                  <span className="sm:hidden">Guardar</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onClose}
                  className="px-3 py-1.5 bg-gray-200 dark:bg-zinc-700 text-gray-800 dark:text-zinc-200 rounded-md hover:bg-gray-300 dark:hover:bg-zinc-600 font-medium text-sm"
                >
                  Cancelar
                </button>
                {displayVoucherUrl && deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                  <button
                    onClick={() =>
                      trackAction("panel_lateral") ||
                      onOpenVoucherWindow(displayVoucherUrl, {
                        fecha_deposito:
                          editableData.fecha_deposito || deposit.fecha_deposito,
                        fechaDeposito:
                          editableData.fecha_deposito || deposit.fecha_deposito,
                        numero_operacion_solicitante: deposit.numero_operacion,
                        numero_operacion_voucher:
                          deposit.numero_operacion_voucher ?? deposit.numero_operacion ?? "",
                        es_antiguo: depositIsAntiguo,
                        numero_operacion_banco:
                          editableData.numero_operacion_banco ||
                          deposit.numero_operacion_banco ||
                          "",
                        importe: editableData.monto || deposit.monto,
                        moneda: selectedMoneda || "",
                        cliente: editableData.cliente || deposit.cliente,
                        anexo: editableData.anexo || deposit.anexo || "",
                        anexoOptions: filteredAnexos,
                        bancoOptions: getBancoOptions(activeBancos),
                        cuentasBancarias: getCuentasBancariasForEmpresa(
                          deposit,
                          cuentas,
                        ),
                        empresaId:
                          editableData.empresa_id ||
                          deposit.empresa?.id ||
                          deposit.empresa_id ||
                          "",
                        empresa: deposit.empresa?.nombre || "",
                        bancoId:
                          editableData.banco_id ||
                          deposit.banco?.id ||
                          deposit.banco_id ||
                          "",
                        estado: deposit.estado,
                        sucursal: deposit.sucursal?.nombre || "",
                        banco:
                          deposit.banco?.abreviatura || deposit.banco?.nombre || "",
                        monto: editableData.monto || deposit.monto,
                        deposit_id: deposit.id,
                        // Niubiz exige tarjeta para confirmar desde el panel lateral.
                        numeroTarjeta:
                          editableData.numero_tarjeta || deposit.numero_tarjeta || "",
                        verificacionOcr,
                      })
                    }
                    className="px-2 md:px-3 py-1.5 bg-purple-600 text-white rounded-md hover:bg-purple-700 font-medium flex items-center justify-center space-x-2 text-sm"
                    title="Abrir panel lateral"
                  >
                    <PanelRightOpen size={12} />
                    <span className="hidden md:inline">Panel Lateral</span>
                  </button>
                )}

                {/* Cluster de acciones administrativas: agrupadas en un
                    fondo tenue para que no compitan en peso visual con la
                    decisión crítica (Rechazar / Confirmar). canRegularize
                    ya garantiza que "Marcar/Quitar antiguo" siempre se
                    renderiza, así que alcanza con esas dos condiciones. */}
                {(deposit.estado === "rechazado" || canRegularize) && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50/70 px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-800/40">
                    {deposit.estado === "rechazado" && (
                      <button
                        onClick={handleRestoreToPending}
                        disabled={isProcessing}
                        className="px-3 py-1.5 bg-amber-600 text-white rounded-md hover:bg-amber-700 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                        title="Restaurar depósito a pendiente"
                      >
                        <Clock size={12} />
                        <span>Volver a pendiente</span>
                      </button>
                    )}

                    {/* Regularizar voucher: solo finanzas/admin y SOLO cuando el
                        depósito ya está confirmado (validado). */}
                    {canRegularize &&
                      deposit.estado === "confirmado" &&
                      !deposit.pendiente_regularizar && (
                      <button
                        onClick={handleMarkRegularize}
                        disabled={isMarkingRegularize}
                        className="px-3 py-1.5 bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 rounded-md hover:bg-amber-200 dark:hover:bg-amber-900/50 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                        title="Marcar para regularizar el voucher (independiente del estado)"
                      >
                        <AlertTriangle size={12} />
                        <span>Regularizar</span>
                      </button>
                    )}
                    {canRegularize && deposit.pendiente_regularizar && (
                      <>
                        <button
                          onClick={() => setShowRegularizeUpload(true)}
                          className="px-3 py-1.5 bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 rounded-md hover:bg-purple-200 dark:hover:bg-purple-900/50 font-medium flex items-center justify-center space-x-2 text-sm"
                          title="Subir la nueva imagen/pdf del voucher"
                        >
                          <UploadCloud size={12} />
                          <span>Subir imagen</span>
                        </button>
                        <button
                          onClick={handleUnmarkRegularize}
                          disabled={isMarkingRegularize}
                          className="px-3 py-1.5 bg-gray-200 dark:bg-zinc-700 text-gray-700 dark:text-zinc-200 rounded-md hover:bg-gray-300 dark:hover:bg-zinc-600 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                          title="Quitar la marca de regularizar"
                        >
                          <XCircle size={12} />
                          <span>Quitar marca</span>
                        </button>
                      </>
                    )}

                    {/* Marcar/desmarcar como antiguo a mano: solo finanzas/admin.
                        Independiente del Estado y de Regularizar -- es otro campo
                        (Condicion), normalmente calculado solo por el backend
                        segun la fecha del voucher. */}
                    {canRegularize && !depositIsAntiguo && deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                      <button
                        onClick={handleMarkAntiguo}
                        disabled={isMarkingAntiguo}
                        className="px-3 py-1.5 bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-300 dark:hover:bg-slate-600 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                        title="Marcar este depósito como antiguo manualmente"
                      >
                        <Clock size={12} />
                        <span>Marcar antiguo</span>
                      </button>
                    )}
                    {canRegularize && depositIsAntiguo && deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                      <button
                        onClick={handleUnmarkAntiguo}
                        disabled={isMarkingAntiguo}
                        className="px-3 py-1.5 bg-slate-300 text-slate-800 dark:bg-slate-600 dark:text-slate-100 rounded-md hover:bg-slate-400 dark:hover:bg-slate-500 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                        title="Quitar la marca de antiguo"
                      >
                        <RotateCw size={12} />
                        <span>Quitar antiguo</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Depósito ya resuelto: no hay decisión que tomar. Confirmado
                    -> solo Cancelar y Regularizar; Rechazado -> solo Cancelar y
                    Volver a pendiente (pedido del usuario). */}
                {deposit.estado !== "confirmado" && deposit.estado !== "rechazado" && (
                <>
                {/* Separador antes del par de decisión crítica (Rechazar /
                    Confirmar), para que queden agrupados y no se confundan
                    con las acciones administrativas de arriba. */}
                {(deposit.estado === "rechazado" || canRegularize) && (
                  <div className="hidden sm:block h-6 w-px self-stretch bg-gray-300 dark:bg-zinc-600" />
                )}

                <button
                  onClick={() => {
                    setIsRejectionModalOpen(true);
                  }}
                  disabled={isProcessing}
                  className="px-3 py-1.5 bg-red-600 text-white rounded-md hover:bg-red-700 font-medium flex items-center justify-center space-x-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Ban size={12} />
                  <span>Rechazar</span>
                </button>

                {/* Grupo de confirmación */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleConfirmDepositWithFeedback()}
                    disabled={!canConfirm || isSending || isProcessing}
                    className="px-4 py-1.5 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium disabled:bg-gray-400 dark:disabled:bg-zinc-600 disabled:cursor-not-allowed text-sm flex items-center justify-center space-x-2"
                    title="Confirmar depósito"
                  >
                    {isSending ? (
                      <Loader2 className="animate-spin" size={12} />
                    ) : (
                      <CheckCircle size={12} />
                    )}
                    <span>
                      {isSending ? "Enviando..." : "Confirmar"}
                    </span>
                  </button>
                </div>
                </>
                )}
              </>
            )}
          </div>
        </motion.div>
      </div>

      {/* Overlay de loading durante procesamiento */}
      <AnimatePresence>
        {isProcessing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-[80] flex items-center justify-center"
            style={{ pointerEvents: "all" }}
          >
            <div className="bg-white dark:bg-zinc-800 rounded-lg p-6 shadow-xl flex flex-col items-center space-y-4">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <p className="text-gray-700 dark:text-zinc-300 font-medium">
                Procesando...
              </p>
              <p className="text-sm text-gray-500 dark:text-zinc-400 text-center">
                Por favor espere mientras se completa la operación
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isRejectionModalOpen && (
        <RejectionModal
          onClose={() => setIsRejectionModalOpen(false)}
          onConfirm={handleConfirmRejection}
          initialReason={duplicateRejectionReason}
          deposit={deposit}
        />
      )}
      {showRegularizeUpload && (
        <RegularizeImageModal
          deposit={deposit}
          onClose={() => setShowRegularizeUpload(false)}
          onSubmit={handleSubmitRegularizeImage}
        />
      )}
      <ContactDetailsPortal
        isOpen={isContactModalOpen}
        onClose={() => setIsContactModalOpen(false)}
        contactRows={compactContactRows}
        phoneNumber={
          deposit?.trabajador?.telefono_origen || deposit?.sucursal?.telefono
        }
      />
      <FloatingVoucherPortal
        isOpen={isFloatingIframeOpen}
        onClose={() => setIsFloatingIframeOpen(false)}
        voucherUrl={displayVoucherUrl}
        operationNumber={deposit?.numero_operacion_banco}
      />
      <NoDuplicatePortal
        isOpen={duplicateModalMode === "no_duplicate"}
        onClose={() => {
          setDuplicateModalMode("none");
          setIsNoDuplicateModalOpen(false);
        }}
        snapshotText={compactStoreDataSnapshot}
        onConfirm={() =>
          handleConfirmDepositWithFeedback(() => {
            setDuplicateModalMode("none");
            setIsNoDuplicateModalOpen(false);
          })
        }
        canConfirm={canConfirm}
        isSending={isSending}
        isProcessing={isProcessing}
      />
      <DuplicateDepositsPortal
        isOpen={duplicateModalMode === "duplicate"}
        onClose={() => {
          setDuplicateModalMode("none");
          setIsDuplicatesModalOpen(false);
        }}
        onReject={() => {
          setDuplicateModalMode("none");
          setIsDuplicatesModalOpen(false);
          setIsRejectionModalOpen(true);
        }}
        duplicateDeposits={duplicateDeposits}
        empresas={empresas}
        bancos={bancos}
        getStatusInfo={getStatusInfo}
        formatCompactMoney={formatCompactMoney}
        formatDateTime={formatDepositDateTime}
      />

      {/* Modal de Chatwoot embebido */}
      <AnimatePresence>{false}</AnimatePresence>
    </>
  );
};

export default DepositDetailModal;


