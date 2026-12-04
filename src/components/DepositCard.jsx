import React, { useState, useEffect, memo } from "react";
import {
  MessageSquare,
  Clock,
  Hourglass,
  AlertTriangle,
} from "lucide-react";
import {
  getStatusInfo,
  getKanbanBucket,
  isDepositVisiblyAntiguo,
} from "../utils/depositStatusHelpers";
import { formatDate, formatShortDateFromDateOnly } from "../utils/dateFormatters";
import { getBankBadgeClassName } from "../utils/bankColors";
import { getCompanyLogo } from "../utils/companyLogos";
import { getCurrencyBadge } from "../utils/currencyBadge";
import { getDepositLockRemainingMs, formatLockRemaining } from "../utils/depositLockHelpers";
import { isNiubizBanco } from "../features/deposits/components/depositDetailModalHelpers.jsx";

const DepositCard = ({
  deposit,
  onClick,
  isSelected = false,
}) => {
  const [elapsedTime, setElapsedTime] = useState("");
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [lockRemainingMs, setLockRemainingMs] = useState(null);

  // Temporizador de 4 min del candado: mientras el depósito siga "procesado"
  // y tomado (validado_por + fecha_bloqueo), cuenta regresivo hasta que el
  // backend lo libere automáticamente (ver utils/depositLockHelpers.js y
  // useDepositLockTimer.js, que además lo libera proactivamente del lado
  // del cliente al llegar a 0).
  useEffect(() => {
    if (deposit.estado !== "procesado" || !deposit.fecha_bloqueo) {
      setLockRemainingMs(null);
      return undefined;
    }

    const tick = () => setLockRemainingMs(getDepositLockRemainingMs(deposit));
    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [deposit.estado, deposit.fecha_bloqueo]);

  useEffect(() => {
    const calculateTime = () => {
      if (!deposit.fecha_registro) return;
      const now = new Date();
      const registeredAt = new Date(deposit.fecha_registro);
      const diffMs = now - registeredAt;
      const diffMins = Math.floor(diffMs / 60000);
      const diffSecs = Math.floor((diffMs % 60000) / 1000);
      setElapsedMinutes(diffMins);

      if (diffMins > 60) {
        setElapsedTime("+60 min");
      } else {
        // Mostrar segundos si el estado es "pendiente" o "en_validacion"
        if (
          deposit.estado === "recibido" ||
          deposit.estado === "en_validacion"
        ) {
          setElapsedTime(`${diffMins}:${diffSecs.toString().padStart(2, "0")}`);
        } else {
          setElapsedTime(`${diffMins} min`);
        }
      }
    };

    calculateTime();
    // Actualizar cada segundo si es pendiente o en_validacion, cada minuto si no
    const interval =
      deposit.estado === "recibido" || deposit.estado === "en_validacion"
        ? 1000
        : 60000;
    const intervalId = setInterval(calculateTime, interval);

    return () => clearInterval(intervalId);
  }, [deposit.fecha_registro, deposit.estado]);

  const getUserInitials = (name) => {
    if (!name || typeof name !== "string") return "??";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase();
  };

  // Mismo criterio visual que KanbanPage.groupedDeposits: el backend no tiene
  // un estado "en_validacion" real. getKanbanBucket lo deriva (procesado +
  // validado_por, o procesado antiguo) para que la card tome el color correcto.
  const effectiveEstado = getKanbanBucket(deposit);
  const statusStyles = getStatusInfo(effectiveEstado);


  const companyLogo = deposit.empresa ? getCompanyLogo(deposit.empresa) : null;
  const currencyBadge = getCurrencyBadge(deposit.moneda);

  // Determinar si es un depósito antiguo en validación. isDepositVisiblyAntiguo
  // (no isDepositAntiguo a secas) para que la card deje de verse "antigua"
  // (borde/color) una vez que ya se trajo a hoy con "Traer rezagados a hoy"
  // -- mismo criterio que usa KanbanPage.jsx para el subgrupo "Antiguos".
  const isOldDeposit =
    isDepositVisiblyAntiguo(deposit) && effectiveEstado === "en_validacion";
  // Depósito procesado marcado con riesgo -> peligro (parpadeo rojo + ícono).
  const isRiesgo = deposit.estado === "procesado" && deposit.riesgo === true;
  // Depósito procesado vía pago con link (Niubiz, ver sección "Pagos con
  // link" del Kanban) -> fondo turquesa (color de marca Niubiz), mismo
  // criterio que pendientesSeparated en KanbanPage.jsx (banco.abreviatura
  // === "NIUBIZ").
  const isPagoConLink = deposit.estado === "procesado" && isNiubizBanco(deposit.banco);
  // Depósito marcado como pendiente de regularizar -> color turquesa.
  const isRegularizar = deposit.pendiente_regularizar === true;

  // Semáforo de urgencia por tiempo de espera: solo tiene sentido en las
  // columnas donde "esperar mucho" es un problema (Pendiente/En Validación
  // -- alguien todavía tiene que atenderlo). En Confirmado/Rechazado el dato
  // es solo informativo (ya se resolvió), así que se muestra neutro.
  const urgencyApplies =
    effectiveEstado === "procesado" || effectiveEstado === "en_validacion";
  const urgencyTier = !urgencyApplies
    ? "neutral"
    : elapsedMinutes >= 30
      ? "danger"
      : elapsedMinutes >= 15
        ? "warning"
        : "ok";
  const urgencyBadgeClasses = {
    neutral: "bg-gray-100 text-gray-500 dark:bg-zinc-800 dark:text-zinc-400",
    ok: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
    warning: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
    danger: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  }[urgencyTier];
  const rejectedObservation =
    deposit.estado === "rechazado"
      ? String(deposit.observaciones || deposit.motivo_rechazo || "").trim()
      : "";

  // Colores de siempre: borde izquierdo + degradado del estado, y los casos
  // especiales (riesgo, pago con link, regularizar, antiguo) con su tono.
  const surfaceClass = `border-gray-200 dark:border-zinc-700/80 border-l-4 ${
    isRiesgo
      ? "border-l-red-600 bg-gradient-to-br from-red-100 to-rose-50 dark:from-red-950/50 dark:to-rose-950/30"
      : isPagoConLink
        ? "border-l-teal-500 bg-gradient-to-br from-teal-100 to-cyan-50 dark:from-teal-950/50 dark:to-cyan-950/30"
        : isRegularizar
          ? "border-l-purple-500 bg-gradient-to-br from-purple-100 to-violet-50 dark:from-purple-950/50 dark:to-violet-950/30"
          : isOldDeposit
            ? "border-l-orange-500 bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-900/20 dark:to-amber-900/20 ring-1 ring-orange-300 dark:ring-orange-500/40"
            : `${statusStyles.borderColor} ${statusStyles.gradient} ${statusStyles.shadow}`
  }`;

  const registeredTime = deposit.fecha_registro
    ? new Date(deposit.fecha_registro).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "America/Lima",
      })
    : "";
  const phone = deposit.trabajador?.telefono_origen
    ? deposit.trabajador.telefono_origen.startsWith("51")
      ? deposit.trabajador.telefono_origen.slice(2)
      : deposit.trabajador.telefono_origen
    : "";
  const personLine = [deposit.sucursal?.nombre, deposit.trabajador?.nombre].filter(Boolean).join(" · ") || "N/A";

  return (
    <div
      onClick={() => onClick?.(deposit)}
      className={`relative flex h-full cursor-pointer flex-col rounded-xl border px-3.5 py-3 transition-all duration-300 ${surfaceClass} ${
        isRiesgo ? "danger-blink ring-2 ring-red-400 dark:ring-red-600" : ""
      } ${
        isSelected
          ? "ring-2 ring-emerald-300 shadow-[0_0_0_1px_rgba(34,197,94,0.18),0_0_22px_rgba(34,197,94,0.35)] dark:ring-emerald-400 dark:shadow-[0_0_0_1px_rgba(74,222,128,0.22),0_0_24px_rgba(74,222,128,0.28)]"
          : ""
      }`}
    >
      {/* Fila 1: empresa | banco */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {deposit.empresa &&
            (companyLogo ? (
              <img
                src={companyLogo}
                alt={deposit.empresa.nombre}
                title={`Empresa: ${deposit.empresa.nombre}`}
                loading="lazy"
                className="h-6 w-6 flex-shrink-0 rounded-full border border-gray-200 bg-white object-contain p-px dark:border-zinc-600"
              />
            ) : null)}
          <span className="truncate text-[13px] text-gray-500 dark:text-zinc-400" title={deposit.empresa?.nombre}>
            {deposit.empresa?.nombre || "Sin empresa"}
          </span>
        </div>
        <span
          className={`flex-shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${getBankBadgeClassName(deposit.banco)}`}
          title={deposit.banco?.nombre || deposit.banco?.abreviatura}
        >
          {deposit.banco?.abreviatura || "N/A"}
        </span>
      </div>

      {/* Fila 2: monto + moneda */}
      <div className="mt-2.5 flex items-center gap-2">
        <p className="truncate text-xl font-bold leading-tight tabular-nums text-gray-900 dark:text-zinc-100">
          {(deposit.monto || 0).toLocaleString("es-ES", { minimumFractionDigits: 2 })}
        </p>
        <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${currencyBadge.className}`}>
          {currencyBadge.label}
        </span>
      </div>

      {/* Fila 3: operación · fecha | hora de recepción */}
      <div className="mt-1 flex items-center justify-between gap-2 text-[13px] text-gray-500 dark:text-zinc-400">
        <span className="truncate">
          Op. {deposit.numero_operacion || "N/A"} · {formatDate(deposit.fecha_deposito)}
        </span>
        {registeredTime && (
          <span
            className="flex flex-shrink-0 items-center gap-1"
            title={`Recibido ${formatShortDateFromDateOnly(deposit.fecha_solo_date)} ${registeredTime}`}
          >
            <Clock size={11} className={statusStyles.iconColor} />
            {registeredTime}
          </span>
        )}
      </div>

      {/* Fila 4: sucursal · trabajador | validador, candado y tiempo */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-gray-100 pt-2 text-[13px] dark:border-zinc-700">
        <span
          className="min-w-0 truncate text-gray-700 dark:text-zinc-300"
          title={phone ? `${personLine} · Tel. ${phone}` : personLine}
        >
          {personLine}
        </span>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          {deposit.validado_por_usuario?.nombre && (
            <span
              className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
              title={`Por: ${deposit.validado_por_usuario.nombre}`}
            >
              {getUserInitials(deposit.validado_por_usuario.nombre)}
            </span>
          )}
          {lockRemainingMs !== null && (
            <span
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${
                lockRemainingMs <= 60000
                  ? "bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
              }`}
              title="Se libera automáticamente si nadie lo confirma en 4 minutos"
            >
              <Hourglass size={10} />
              {formatLockRemaining(lockRemainingMs)}
            </span>
          )}
          <span
            className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-bold whitespace-nowrap ${urgencyBadgeClasses}`}
            title={urgencyApplies ? "Tiempo en espera de validación" : "Tiempo transcurrido desde el registro"}
          >
            <Hourglass size={11} />
            {elapsedTime}
          </span>
        </div>
      </div>

      {rejectedObservation && deposit.estado === "rechazado" && (
        <div
          className="mt-2 flex items-start gap-1.5 text-[13px] text-red-700 dark:text-red-300"
          title={rejectedObservation}
        >
          <MessageSquare size={11} className="mt-0.5 flex-shrink-0" />
          <span className="min-w-0 truncate">{rejectedObservation}</span>
        </div>
      )}

      {/* Indicador de peligro (riesgo) */}
      {isRiesgo && (
        <div
          className="absolute -top-2 right-2 z-10 flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ring-2 ring-white dark:ring-zinc-900"
          title="Depósito con riesgo: revisar"
        >
          <AlertTriangle size={11} />
          <span>Revisar</span>
        </div>
      )}
    </div>
  );
};

// Memoizar el componente para evitar re-renders innecesarios
const MemoizedDepositCard = memo(DepositCard, (prevProps, nextProps) => {
  // IMPORTANTE: Retornar TRUE significa NO re-renderizar
  // Retornar FALSE significa SÍ re-renderizar

  // Si CUALQUIERA de estos campos cambió, RE-RENDERIZAR (return false)
  const shouldNotRerender =
    prevProps.deposit.id === nextProps.deposit.id &&
    prevProps.deposit.estado === nextProps.deposit.estado &&
    prevProps.deposit.monto === nextProps.deposit.monto &&
    prevProps.deposit.fecha_registro === nextProps.deposit.fecha_registro &&
    prevProps.deposit.validado_por === nextProps.deposit.validado_por &&
    // El id (validado_por) puede llegar sin cambios en el patch optimista
    // de rechazo/confirmación mientras el nombre enriquecido
    // (validado_por_usuario) todavía viaja del backend -- sin comparar esto
    // acá, la card nunca re-renderiza cuando el nombre por fin llega (el
    // avatar de iniciales y el "Rechazado por" de abajo quedan sin usuario).
    prevProps.deposit.validado_por_usuario?.nombre ===
      nextProps.deposit.validado_por_usuario?.nombre &&
    prevProps.deposit.fecha_bloqueo === nextProps.deposit.fecha_bloqueo &&
    prevProps.deposit.observaciones === nextProps.deposit.observaciones &&
    // Mismo caso que validado_por_usuario de arriba: motivo_rechazo es el
    // fallback que usa rejectedObservation cuando no hay observaciones, pero
    // no estaba acá -- si el backend lo llena en un refetch posterior al
    // rechazo optimista, la card se quedaba sin mostrar el motivo.
    prevProps.deposit.motivo_rechazo === nextProps.deposit.motivo_rechazo &&
    prevProps.deposit.es_antiguo === nextProps.deposit.es_antiguo &&
    prevProps.deposit.condicion === nextProps.deposit.condicion &&
    prevProps.deposit.riesgo === nextProps.deposit.riesgo &&
    prevProps.deposit.pendiente_regularizar ===
      nextProps.deposit.pendiente_regularizar &&
    prevProps.isSelected === nextProps.isSelected &&
    prevProps.isQueued === nextProps.isQueued &&
    prevProps.isAttended === nextProps.isAttended &&
    prevProps.deposit.trabajador?.telefono_origen ===
      nextProps.deposit.trabajador?.telefono_origen;

  return shouldNotRerender;
});

MemoizedDepositCard.displayName = "DepositCard";

export default MemoizedDepositCard;
