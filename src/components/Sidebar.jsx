import React, { useContext, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { AuthContext } from "../contexts/AuthContext.jsx";
import { useTheme } from "../contexts/ThemeContext.jsx";
import { FONT_SCALES, getFontScale, setFontScale } from "../utils/fontScale.js";
import {
  LayoutDashboard,
  Table,
  Building2,
  CreditCard,
  Users,
  PieChart,
  ShieldCheck,
  LogOut,
  ChevronLeft,
  Landmark,
  Building,
  Sun,
  Moon,
  KeyRound,
  UserMinus,
  UserCog,
  History,
  Bell,
  MessageCircle,
  MessageSquareWarning,
} from "lucide-react";

const SidebarContent = ({
  isCollapsed,
  setIsMobileMenuOpen,
  compactMode = false,
  workloadAlarmActive = false,
  pendingWorkloadCount = 0,
  workloadThreshold = 12,
  onRequestReplacementHelp = () => {},
  replacementRequestState = {},
}) => {
  const { currentUser, logout } = useContext(AuthContext);
  const { theme, toggleTheme } = useTheme();
  const [fontScale, setFontScaleState] = React.useState(getFontScale);
  const navigate = useNavigate();
  const location = useLocation();

  const isAdmin = currentUser?.user_rol === "admin";
  const isFinanceOrAdmin = currentUser?.user_rol === "finanzas" || currentUser?.user_rol === "admin";

  // "Sucursales" se deja fuera del grupo Administrador a proposito: la vista
  // ya tiene su propio gating interno (botones de editar/desactivar/eliminar
  // visibles solo para currentUser.user_rol === "admin", ver SucursalesView),
  // y finanzas la usa como referencia (actividad de sucursales, personal) en
  // su flujo normal. El resto de los "masters" (usuarios, empresas, bancos,
  // cuentas bancarias) no tienen ese gating interno ni un uso conocido desde
  // finanzas, asi que pasan a vivir solo dentro de la categoria admin.
  // Colores suaves por ícono -- nada saturado, solo lo justo para que cada
  // sección se distinga de un vistazo en la barra lateral. Se aplican solo
  // al ícono (no al texto) y se apagan automáticamente en el item activo,
  // que ya usa fondo azul sólido + ícono blanco.
  // Agrupado como en la maqueta (Operación / Análisis / Configuración /
  // Cuenta). Mismos ítems y mismos permisos que antes; solo cambia el orden.
  const menuSections = [
    {
      key: "main",
      title: "Operación",
      items: [
        { view: "kanban", icon: LayoutDashboard, label: "Kanban", iconColor: "text-blue-500 dark:text-blue-400" },
        { view: "table", icon: Table, label: "Depósitos", iconColor: "text-indigo-500 dark:text-indigo-400" },
        // "Vista Previa Vouchers" oculto del menú (la ruta /vouchers-preview sigue existiendo).
        // "Regularizar Depósitos" oculto del menú (la ruta /regularizar-depositos sigue existiendo).
        ...(isFinanceOrAdmin
          ? [{ view: "regularizaciones-historial", icon: History, label: "Historial Regularizaciones", iconColor: "text-slate-500 dark:text-slate-400" }]
          : []),
      ],
    },
    {
      key: "analisis",
      title: "Análisis",
      items: [
        { view: "reportes", icon: PieChart, label: "Reportes", iconColor: "text-purple-500 dark:text-purple-400" },
        // "Confirmados" oculto del menú (la ruta /confirmados sigue existiendo).
      ],
    },
    {
      key: "admin",
      title: "Configuración",
      // Sucursales la sigue viendo cualquier rol (finanzas la usa como
      // referencia y la vista ya restringe la edición a admin); el resto de
      // Configuración sigue siendo solo para admin.
      items: [
        { view: "sucursales", icon: Building2, label: "Sucursales", iconColor: "text-amber-500 dark:text-amber-400" },
        ...(isAdmin ? [
        { view: "usuarios", icon: Users, label: "Usuarios", iconColor: "text-sky-500 dark:text-sky-400" },
        { view: "trabajadores", icon: UserCog, label: "Trabajadores", iconColor: "text-cyan-500 dark:text-cyan-400" },
        { view: "avisos", icon: Bell, label: "Avisos", iconColor: "text-rose-500 dark:text-rose-400" },
        { view: "mensajes", icon: MessageCircle, label: "Mensajes WhatsApp", iconColor: "text-green-600 dark:text-green-400" },
        { view: "motivos-rechazo", icon: MessageSquareWarning, label: "Motivos de rechazo", iconColor: "text-red-500 dark:text-red-400" },
        { view: "gestion-empresas", icon: Building, label: "Empresas", iconColor: "text-orange-500 dark:text-orange-400" },
        { view: "gestion-bancos", icon: Landmark, label: "Bancos", iconColor: "text-emerald-500 dark:text-emerald-400" },
        { view: "bancos", icon: CreditCard, label: "Cuentas Bancarias", iconColor: "text-teal-500 dark:text-teal-400" },
        ] : []),
      ],
    },
    {
      key: "cuenta",
      title: "Cuenta",
      items: [
        { view: "cambiar-contrasena", icon: KeyRound, label: "Cambiar Contraseña", iconColor: "text-fuchsia-500 dark:text-fuchsia-400" },
      ],
    },
  ];

  const visibleMenuSections = menuSections.filter(
    (section) => (!section.adminOnly || isAdmin) && section.items.length > 0
  );

  const handleItemClick = (view) => {
    navigate(`/${view}`);
    if (setIsMobileMenuOpen) {
      setIsMobileMenuOpen(false);
    }
  };

  const handleRequestReplacement = async () => {
    const reason = window.prompt(
      "Indica el motivo de la ausencia o el tipo de apoyo que necesitas:",
      "Necesito Apoyo!!"
    );

    if (reason === null) {
      return;
    }

    try {
      await onRequestReplacementHelp({ reason });
    } catch (error) {
      window.alert(error.message || "No se pudo solicitar el reemplazo.");
    }
  };

  return (
    <div
      className={`flex flex-col h-full w-full min-w-0 overflow-hidden bg-white border-r border-gray-200 dark:bg-gray-900 dark:border-gray-800 ${
        compactMode ? "text-[0.95rem]" : ""
      }`}
    >
      {/* Header */}
      <div
        className={`flex items-center px-5 pb-3 pt-5 ${
          isCollapsed ? "justify-center px-2" : "justify-between"
        }`}
      >
        <div className="flex items-center space-x-2.5">
          <div className="bg-blue-600 p-1.5 rounded-lg flex-shrink-0">
            <ShieldCheck className="text-white" size={16} />
          </div>
          {!isCollapsed && (
            <div className="overflow-hidden leading-tight">
              <h1 className="text-[15px] font-bold text-gray-900 dark:text-gray-100 whitespace-nowrap">
                Control Depósitos
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                GRUPO JCH
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Navegación */}
      <nav className="flex-1 overflow-y-auto px-3 py-2">
        {visibleMenuSections.map((section) => (
          <div key={section.key} className="mb-3">
            {section.title && (
              <div
                className={`flex items-center px-3 pt-2 pb-1 ${
                  isCollapsed ? "justify-center" : ""
                }`}
              >
                {!isCollapsed ? (
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                    {section.title}
                  </span>
                ) : (
                  <div className="w-6 border-t border-gray-200 dark:border-gray-700" />
                )}
              </div>
            )}
            <ul>
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = location.pathname === `/${item.view}` || (item.view === "kanban" && location.pathname === "/");

                return (
                  <li key={item.view}>
                    <button
                      onClick={() => handleItemClick(item.view)}
                      className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors duration-150 flex items-center space-x-3 ${
                        isCollapsed ? "justify-center" : ""
                      } ${
                        isActive
                          ? "relative bg-blue-50 text-blue-700 before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-blue-600 dark:bg-blue-900/30 dark:text-blue-300"
                          : "hover:bg-gray-100 text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                      }`}
                      title={isCollapsed ? item.label : undefined}
                    >
                      <Icon size={15} className={isActive ? "text-blue-600 dark:text-blue-300" : item.iconColor} />
                      {!isCollapsed && (
                        <span
                          className={isActive ? "font-semibold" : "font-normal"}
                        >
                          {item.label}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div
        className={`p-4 border-t border-gray-200 dark:border-gray-800 ${
          isCollapsed ? "p-2" : "p-4"
        }`}
      >
        <button
          onClick={handleRequestReplacement}
          disabled={replacementRequestState?.isSending}
          className={`mb-3 w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200 dark:hover:bg-red-950/50 ${isCollapsed ? "justify-center" : ""}`}
          title="Pedir apoyo"
        >
          <span className={`flex items-center ${isCollapsed ? "justify-center" : "gap-2"}`}>
            <UserMinus size={14} />
            {!isCollapsed && (
              <span>{replacementRequestState?.isSending ? "Enviando..." : "Necesito Apoyo!!"}</span>
            )}
          </span>
        </button>

        <div className={`p-2 ${isCollapsed ? "mb-2" : ""}`}>
          <button
            onClick={toggleTheme}
            className={`w-full flex items-center p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 ${
              isCollapsed ? "justify-center" : ""
            }`}
            title={
              isCollapsed
                ? theme === "light"
                  ? "Modo Oscuro"
                  : "Modo Claro"
                : ""
            }
          >
            {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
            {!isCollapsed && (
              <span className="ml-3 text-sm font-medium">
                {theme === "light" ? "Modo Oscuro" : "Modo Claro"}
              </span>
            )}
          </button>
          {/* Tamaño de letra: preferencia de cada usuario (este navegador). */}
          <div
            className={`mt-1 flex items-center gap-2 px-2 text-gray-500 dark:text-gray-400 ${isCollapsed ? "flex-col" : ""}`}
          >
            {!isCollapsed && <span className="text-sm font-medium">Letra</span>}
            <div className={`flex items-center gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800 ${isCollapsed ? "flex-col" : "ml-auto"}`}>
              {FONT_SCALES.map((s, i) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => setFontScaleState(setFontScale(s.value))}
                  title={s.title}
                  aria-label={s.title}
                  aria-pressed={fontScale === s.value}
                  className={`flex h-7 w-7 items-center justify-center rounded-md font-semibold transition-colors ${
                    fontScale === s.value
                      ? "bg-white text-blue-700 shadow-sm dark:bg-gray-700 dark:text-blue-300"
                      : "hover:text-gray-800 dark:hover:text-gray-200"
                  }`}
                  style={{ fontSize: `${11 + i * 3}px` }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div
          className={`flex items-center rounded-lg bg-gray-50 dark:bg-gray-800/50 ${
            isCollapsed ? "justify-center p-2" : "justify-between p-2"
          }`}
        >
          {!isCollapsed && (
            <div className="flex min-w-0 items-center space-x-3 overflow-hidden">
              <div className="h-10 w-10 rounded-full bg-blue-200 dark:bg-blue-900/50 flex items-center justify-center text-blue-700 dark:text-blue-300 font-bold flex-shrink-0">
                {String(currentUser?.nombre || "UD")
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </div>
              <div className="min-w-0 overflow-hidden">
                <p className="truncate font-semibold text-sm text-gray-800 dark:text-gray-200" title={currentUser?.nombre || ""}>
                  {currentUser?.nombre || "Usuario"}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap capitalize">
                  {currentUser?.user_rol}
                </p>
              </div>
            </div>
          )}
          {isCollapsed && (
            <div className="flex flex-col items-center space-y-2">
              <div className="h-10 w-10 rounded-full bg-blue-200 dark:bg-blue-900/50 flex items-center justify-center text-blue-700 dark:text-blue-300 font-bold">
                {String(currentUser?.nombre || "UD")
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </div>
              <button
                onClick={() => {
                  console.log("🔄 Botón logout (colapsado) clickeado");
                  if (logout && typeof logout === "function") {
                    logout();
                  } else {
                    console.error("❌ Función logout no disponible");
                  }
                }}
                className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/50 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
              >
                <LogOut
                  size={10}
                  className="text-gray-600 dark:text-gray-400"
                />
              </button>
            </div>
          )}
          {!isCollapsed && (
            <button
              onClick={() => {
                console.log("🔄 Botón logout clickeado");
                if (logout && typeof logout === "function") {
                  logout();
                } else {
                  console.error("❌ Función logout no disponible");
                }
              }}
              className="p-2 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 hover:text-red-600 dark:hover:text-red-400 flex-shrink-0 transition-colors"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut size={12} className="text-gray-600 dark:text-gray-400" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const Sidebar = ({
  isSidebarCollapsed,
  setIsSidebarCollapsed,
  isMobileMenuOpen,
  setIsMobileMenuOpen,
  compactMode = false,
  workloadAlarmActive = false,
  pendingWorkloadCount = 0,
  workloadThreshold = 12,
  onRequestReplacementHelp = () => {},
  replacementRequestState = {},
}) => {
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [isMobileMenuOpen]);

  return (
    <>
      {/* Desktop Sidebar */}
      <div
        className={`hidden lg:flex lg:flex-shrink-0 relative transition-all duration-300 ease-in-out ${
          isSidebarCollapsed ? "w-20" : "w-72"
        }`}
      >
        <SidebarContent
          isCollapsed={isSidebarCollapsed}
          compactMode={compactMode}
          workloadAlarmActive={workloadAlarmActive}
          pendingWorkloadCount={pendingWorkloadCount}
          workloadThreshold={workloadThreshold}
          onRequestReplacementHelp={onRequestReplacementHelp}
          replacementRequestState={replacementRequestState}
        />
        <button
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="hidden lg:block absolute top-1/2 -right-3 transform -translate-y-1/2 bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700 rounded-full p-1.5 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-800 dark:hover:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 z-10"
          aria-label={isSidebarCollapsed ? "Expandir menú" : "Colapsar menú"}
        >
          <ChevronLeft
            size={12}
            className={`transition-transform duration-300 ${
              isSidebarCollapsed ? "rotate-180" : "rotate-0"
            }`}
          />
        </button>
      </div>

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="fixed inset-0 bg-black/50 z-30 lg:hidden"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="fixed top-0 left-0 bottom-0 w-72 z-40 lg:hidden"
            >
              <SidebarContent
                isCollapsed={false}
                setIsMobileMenuOpen={setIsMobileMenuOpen}
                compactMode={compactMode}
                workloadAlarmActive={workloadAlarmActive}
                pendingWorkloadCount={pendingWorkloadCount}
                workloadThreshold={workloadThreshold}
                onRequestReplacementHelp={onRequestReplacementHelp}
                replacementRequestState={replacementRequestState}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

export default Sidebar;
