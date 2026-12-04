import React, { useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, CopyCheck, Eye, EyeOff, Loader2, Lock, RefreshCw, ScanText, ShieldCheck, User } from "lucide-react";
import { AuthContext } from "../context/AuthContext.jsx";

// Ilustración del panel de marca (maqueta 01B): un mini tablero del Kanban
// con un voucher y una tarjeta confirmada encima. Hecha solo con HTML/
// Tailwind -- sin imágenes externas -- para que cargue al instante y se vea
// nítida en cualquier pantalla. Los datos son de ejemplo.
function LoginIllustration() {
  const columns = [
    { label: "Pendiente", count: 2, dot: "bg-orange-500", bar: "border-l-orange-500", rows: 2 },
    { label: "En validación", count: 1, dot: "bg-blue-500", bar: "border-l-blue-500", rows: 2 },
    { label: "Confirmado", count: 505, dot: "bg-green-500", bar: "border-l-green-500", rows: 3 },
  ];
  return (
    <div
      aria-hidden="true"
      className="relative h-[330px] w-full overflow-hidden rounded-2xl bg-gradient-to-br from-blue-50 to-slate-50 dark:from-blue-950/40 dark:to-gray-900"
    >
      <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-blue-600/10" />
      <div className="absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-green-500/10" />

      {/* Mini tablero */}
      <div className="absolute left-6 right-6 top-6 grid grid-cols-3 gap-3">
        {columns.map((col) => (
          <div key={col.label} className="rounded-lg bg-white/80 p-2 dark:bg-gray-800/70">
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-gray-700 dark:text-gray-200">
              <span className={`h-1.5 w-1.5 rounded-full ${col.dot}`} />
              {col.label}
              <span className="font-medium text-gray-400">{col.count}</span>
            </div>
            <div className="space-y-1.5">
              {Array.from({ length: col.rows }).map((_, i) => (
                <div key={i} className={`h-5 rounded border-l-[3px] bg-white dark:bg-gray-700 ${col.bar}`} />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Voucher */}
      <div className="absolute left-10 top-[140px] w-48 -rotate-3 rounded-xl bg-white p-4 shadow-xl shadow-blue-900/10 dark:bg-gray-800">
        <p className="text-sm font-bold text-blue-900 dark:text-blue-300">BCP</p>
        <p className="mt-1.5 text-xs font-semibold text-gray-900 dark:text-gray-100">¡Pago exitoso!</p>
        <p className="mt-1 text-xl font-bold tabular-nums text-blue-900 dark:text-blue-300">S/ 1,851.10</p>
        <div className="my-2 h-px bg-gray-200 dark:bg-gray-700" />
        {[
          ["Fecha", "03/12/2026"],
          ["Operación", "03339031"],
          ["Cuenta", "**** 6062"],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between text-[10px] leading-5">
            <span className="text-gray-500">{k}</span>
            <span className="font-semibold text-gray-900 dark:text-gray-100">{v}</span>
          </div>
        ))}
      </div>

      {/* Tarjeta confirmada */}
      <div className="absolute right-8 top-[175px] w-56 rounded-lg border border-gray-200 border-l-4 border-l-green-500 bg-gradient-to-br from-green-50 to-white p-3 shadow-lg shadow-green-900/10 dark:border-gray-700 dark:from-green-950/40 dark:to-gray-800">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] text-gray-500">
            <span className="h-3.5 w-3.5 rounded-full bg-blue-900" />
            JCH COMERCIAL SA
          </span>
          <span className="rounded border border-orange-200 bg-orange-100 px-1.5 text-[9px] font-semibold text-orange-700">BCP</span>
        </div>
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="text-base font-bold tabular-nums text-gray-900 dark:text-gray-100">1.851,10</span>
          <span className="rounded border border-blue-300 bg-blue-100 px-1 text-[9px] font-bold text-blue-700">S/</span>
        </div>
        <p className="text-[10px] text-gray-500">Op. 03339031 · 03/12/2026</p>
        <div className="mt-1.5 flex items-center justify-between border-t border-gray-200 pt-1.5 dark:border-gray-700">
          <span className="text-[10px] text-gray-600 dark:text-gray-300">Arequipa · Sucursal</span>
          <span className="rounded-full bg-green-100 px-1.5 text-[9px] font-semibold text-green-700">Confirmado</span>
        </div>
      </div>

      {/* Check de validado */}
      <div className="absolute right-5 top-[148px] flex h-12 w-12 items-center justify-center rounded-full bg-green-600 shadow-lg shadow-green-900/25">
        <Check className="text-white" size={24} strokeWidth={3} />
      </div>
    </div>
  );
}

// Recuerda el último DNI usado en ESTE navegador (no la contraseña) para que
// el usuario no tenga que reescribirlo cada vez -- conveniencia pura, no es
// dato sensible. Clave separada de SESSION_KEY/CURRENT_USER_KEY
// (AuthContext.jsx) porque esto sobrevive al logout a propósito.
const LAST_DNI_KEY = "control-depositos-last-dni";

function AuthPage() {
  const { login, sessionNotice } = useContext(AuthContext);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // El campo se llama "email" por compatibilidad con AuthContext.login
  // (phoneNumber, password), aunque en la práctica acá se ingresa el DNI --
  // ver comentario del label más abajo.
  const [loginData, setLoginData] = useState({ email: "", password: "" });
  const dniInputRef = useRef(null);

  // Precarga el último DNI usado y pone el foco donde corresponde: en DNI si
  // está vacío, o directo en Contraseña si ya viene precargado (así no hay
  // que hacer doble clic para escribir la contraseña de una).
  useEffect(() => {
    let lastDni = "";
    try {
      lastDni = localStorage.getItem(LAST_DNI_KEY) || "";
    } catch {
      lastDni = "";
    }
    if (lastDni) {
      setLoginData((prev) => ({ ...prev, email: lastDni }));
    }
    dniInputRef.current?.focus();
  }, []);

  const handleLoginChange = (event) =>
    setLoginData({ ...loginData, [event.target.name]: event.target.value });

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    const { error: loginError } = await login(loginData.email, loginData.password);
    if (loginError) {
      setError(loginError.message);
    } else {
      try {
        localStorage.setItem(LAST_DNI_KEY, loginData.email);
      } catch {
        // localStorage no disponible (modo privado, etc.) -- no es crítico.
      }
    }
    setIsLoading(false);
  };

  const canSubmit = loginData.email.trim() !== "" && loginData.password.trim() !== "";

  const formVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
    exit: { opacity: 0, y: -20, transition: { duration: 0.2 } },
  };

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-gray-950">
      {/* Panel de marca (solo pantallas anchas) */}
      <aside className="hidden w-[42%] max-w-[620px] flex-col justify-between border-r border-gray-200 bg-white px-16 py-14 lg:flex dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-blue-600 p-2">
            <ShieldCheck className="text-white" size={20} />
          </div>
          <div className="leading-tight">
            <p className="text-base font-bold text-gray-900 dark:text-gray-100">Control Depósitos</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">GRUPO JCH</p>
          </div>
        </div>

        <div className="w-full">
          <LoginIllustration />

          <h1 className="mt-10 text-3xl font-semibold tracking-tight text-gray-900 dark:text-gray-100">
            Validación de depósitos
          </h1>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-gray-500 dark:text-gray-400">
            Confirma, rechaza y regulariza los depósitos de las sucursales en un solo lugar, con
            trazabilidad completa de cada acción.
          </p>
          <ul className="mt-5 space-y-2.5">
            {[
              [ScanText, "Lectura automática del voucher"],
              [CopyCheck, "Detección de duplicados"],
              [RefreshCw, "Actualización en tiempo real"],
            ].map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-2.5 text-sm text-gray-700 dark:text-gray-300">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300">
                  <Icon size={13} />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">Grupo JCH · Finanzas</p>
      </aside>

      <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-[420px]">
        {/* Marca compacta para pantallas angostas */}
        <div className="mb-6 flex items-center justify-center gap-3 lg:hidden">
          <div className="rounded-lg bg-blue-600 p-2">
            <ShieldCheck className="text-white" size={20} />
          </div>
          <p className="text-lg font-bold text-gray-900 dark:text-gray-100">Control Depósitos</p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-10 dark:border-gray-700 dark:bg-gray-800">
          <motion.form
            variants={formVariants}
            initial="hidden"
            animate="visible"
            onSubmit={handleLoginSubmit}
            className="space-y-5"
          >
            <div className="mb-2">
              <h2 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Iniciar sesión</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Ingresa con tu DNI y contraseña.
              </p>
            </div>

            {/* Esta pantalla la usa solo el personal de Finanzas/Admin, y sus
                cuentas se crean con su DNI (no con un número de teléfono real
                -- ver createUserProfile en AuthContext.jsx). El campo técnico
                que manda el backend sigue llamándose "phoneNumber", pero acá
                se etiqueta como DNI para que coincida con lo que el usuario
                realmente tiene que escribir. */}
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">DNI</label>
              <div className="relative mt-1">
                <User className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input
                  ref={dniInputRef}
                  name="email"
                  type="text"
                  inputMode="numeric"
                  autoComplete="username"
                  value={loginData.email}
                  onChange={handleLoginChange}
                  placeholder="12345678"
                  className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-10 pr-4 text-gray-900 transition-shadow focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:focus:border-blue-400 dark:focus:ring-blue-400"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Contraseña</label>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={loginData.password}
                  onChange={handleLoginChange}
                  placeholder="********"
                  className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-10 pr-10 text-gray-900 transition-shadow focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:focus:border-blue-400 dark:focus:ring-blue-400"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !canSubmit}
              className="mt-2 flex w-full items-center justify-center space-x-2 rounded-lg bg-blue-600 py-2.5 font-semibold text-white transition-colors hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed"
            >
              {isLoading && <Loader2 className="animate-spin" />}
              <span>{isLoading ? "Ingresando..." : "Ingresar"}</span>
            </button>
          </motion.form>

          {/* Antes había acá "¿Olvidaste tu contraseña?" y "¿No tienes una
              cuenta? Regístrate aquí" -- se quitaron: ninguno de los dos
              llamaba a un endpoint real (registro pegaba a /auth/register,
              que no existe en api-bridge; "olvidaste tu contraseña" ni
              siquiera llegaba al backend). Solo confundían al usuario. Las
              cuentas de Finanzas/Admin las crea otro admin desde el panel de
              usuarios, y el cambio de contraseña lo hace un admin desde ahí
              también (resetUserPassword en AuthContext.jsx). En su lugar,
              como ya no queda ningún camino de autoservicio si alguien se
              traba, se deja un aviso simple para que sepa a quién recurrir. */}
          <p className="mt-4 text-center text-xs text-gray-400 dark:text-gray-500">
            ¿Problemas para ingresar? Contacta al administrador del sistema.
          </p>

          {/* Aviso de cierre automático (sesión vencida / 401 / otra
              pestaña). Se oculta apenas aparece un error de login. */}
          {sessionNotice && !error && (
            <p className="mt-4 rounded-lg bg-amber-50 p-3 text-center text-sm text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
              {sessionNotice}
            </p>
          )}

          <AnimatePresence>
            {error && (
              <motion.p
                variants={formVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mt-4 rounded-lg bg-red-50 p-3 text-center text-sm text-red-600 dark:bg-red-900/30 dark:text-red-400"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
      </main>
    </div>
  );
}

export default AuthPage;
