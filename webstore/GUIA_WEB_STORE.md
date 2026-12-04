# Publicar las extensiones en la Chrome Web Store

Cuenta de desarrollador: **personal** → publicar como **No listada** (no aparece en búsquedas; solo se instala con el enlace).

## Archivos de esta carpeta

| Archivo | Para qué |
|---|---|
| `voucher-side-panel-1.3.0.zip` | Paquete a subir de **Voucher Side Panel** |
| `confirmo-control-depositos-1.0.1.zip` | Paquete a subir de **Confirmo - Control de Depósitos** |
| `voucher-side-panel_promo_440x280.png` / `confirmo_promo_440x280.png` | Banner pequeño (obligatorio) |
| `*/icons/icon128.png` | Ícono de la tienda (128×128) |
| `politica-privacidad.html` | Política de privacidad: hay que publicarla en una URL pública |
| carpetas `voucher-side-panel/` y `confirmo-control-depositos/` | Lo mismo que los zip, descomprimido, para probar antes de subir |

Diferencias con las carpetas de trabajo (`AppExtension`, `ExtensionPanelPrueba`), que **no se tocaron**:
- Voucher Side Panel: sin el campo `key` ni `key.pem`, sin permisos de `localhost`/`127.0.0.1`, con íconos.
- Confirmo: `<all_urls>` reemplazado por `*.tyresperu.com` + los dominios de banca (BCP, BBVA, Interbank, Scotiabank); solo los archivos del último build (se quitaron los de builds viejos); con íconos.

## Paso 0 — Probar antes de subir (5 min)

1. `chrome://extensions` → desactiva tus versiones actuales de ambas extensiones.
2. "Cargar descomprimida" → elige `webstore\voucher-side-panel` y luego `webstore\confirmo-control-depositos`.
3. Prueba: iniciar sesión en Confirmo, abrir un depósito, "Panel Lateral", buscar importe/operación en la banca, confirmar uno de prueba.
4. Si algo no funciona (sobre todo en Confirmo por los permisos acotados), avísame antes de subir.
5. Al terminar, quita estas copias y reactiva las tuyas.

> Nota: cuando instalen la versión de la tienda tendrá **otro ID**. Ninguna de las dos extensiones depende de su ID, así que no se rompe nada.

## Paso 1 — Publicar la política de privacidad

Necesitas una URL pública. Opciones:
- **Más simple:** crear una página en Google Sites y pegar el texto de `politica-privacidad.html`.
- O subir el archivo al portal (ej. `https://portal.tyresperu.com/privacidad.html`, dentro de `public/` del fronted).

Revisa el correo de contacto del final de la política antes de publicarla.

## Paso 2 — Crear cada ítem en el Developer Dashboard

https://chrome.google.com/webstore/devconsole → **Nuevo elemento** → sube el `.zip`.

### Ficha de Play Store (Store listing)

**Voucher Side Panel**
- **Descripción breve** (ya va en el manifest): Panel lateral para ver el voucher y validar los datos del depósito junto a la banca por internet. Uso interno de JCH.
- **Descripción larga:**
  > Herramienta interna del área de Finanzas de JCH. Abre en el panel lateral de Chrome el voucher del depósito que se está validando en Confirmo, junto con sus datos (empresa, banco, anexo, fecha, número de operación e importe), para revisarlo al lado de la banca por internet de la empresa. Permite buscar el importe o el número de operación en la página del banco abierta, verificar la cuenta del anexo y confirmar el depósito sin cambiar de ventana. Requiere una cuenta autorizada en Confirmo.
- **Categoría:** Herramientas / Productividad (Workflow & Planning) · **Idioma:** Español

**Confirmo - Control de Depósitos**
- **Descripción breve:** Panel de Confirmo para revisar, confirmar y rechazar depósitos desde el panel lateral de Chrome. Uso interno de JCH.
- **Descripción larga:**
  > Versión de panel lateral del sistema Confirmo de JCH. Muestra el tablero de depósitos y la ventana de validación para que el personal de Finanzas confirme o rechace depósitos mientras tiene abierta la banca por internet. Incluye búsqueda del importe o número de operación en la pestaña del banco y verificación de duplicados. Requiere una cuenta autorizada en Confirmo.
- Misma categoría e idioma.

**Recursos gráficos (ambas)**
- Ícono 128×128: `icons/icon128.png` de cada carpeta.
- Banner pequeño 440×280: los `*_promo_440x280.png`.
- **Capturas 1280×800 (mínimo 1):** tómalas tú con la extensión funcionando (Windows: `Win + Shift + S`) y recórtalas a 1280×800. Oculta datos sensibles reales (montos/clientes) o usa un depósito de prueba.

### Prácticas de privacidad (Privacy practices)

**Propósito único**
- Voucher Side Panel: *Mostrar en el panel lateral el voucher y los datos del depósito que se valida en Confirmo, para compararlo con la banca por internet de la empresa.*
- Confirmo: *Permitir al personal de Finanzas validar (confirmar o rechazar) depósitos del sistema Confirmo desde el panel lateral de Chrome.*

**Justificación de permisos**

| Permiso | Justificación |
|---|---|
| `sidePanel` | La interfaz completa de la extensión vive en el panel lateral de Chrome. |
| `storage` (solo Voucher Side Panel) | Guardar localmente el depósito abierto en el panel. Confirmo ya no lo pide. |
| `windows` (solo Voucher) | Abrir el panel en la ventana correcta cuando se pulsa "Panel Lateral" desde Confirmo. |
| `tabs` | Identificar la pestaña activa del banco donde el usuario pide buscar el importe o número de operación. |
| `activeTab` | Ejecutar la búsqueda solo en la pestaña que el usuario está viendo, a pedido suyo. |
| `scripting` | Inyectar la función que busca y resalta el importe o número de operación en la página del banco. |
| Permisos de host (bancos) | Buscar en la banca por internet de la empresa (BCP, BBVA, Interbank, Scotiabank) el depósito que se valida. Solo se lee el texto visible; no se capturan credenciales. |
| Permisos de host (`tyresperu.com` / portal) | Comunicarse con el sistema Confirmo de la empresa (API y portal web). |

**¿Usas código remoto?** → **No.** (Todo el JavaScript va dentro del paquete.)

**Uso de datos — marca:**
- ☑ Información de identificación personal (nombre y teléfono de trabajadores)
- ☑ Información financiera y de pago (importes, cuentas, números de operación)
- ☑ Información de autenticación (token de sesión de Confirmo)
- ☑ Contenido del sitio web (texto de la página del banco, solo para la búsqueda)

**Y certifica las tres declaraciones:** no se venden/transfieren a terceros; no se usan para fines ajenos al propósito único; no se usan para determinar solvencia ni préstamos.

**URL de la política de privacidad:** la del Paso 1.

### Distribución
- **Visibilidad: No listada.**
- Regiones: Perú (o todas).

## Paso 3 — Enviar a revisión

"Enviar para revisión". Suele tardar de unos días a ~2 semanas; los permisos sobre sitios de bancos pueden hacer que Google pida más explicación. Responde con el propósito único y la justificación de arriba.

**Riesgo a tener presente (Confirmo):** el código del sistema incluye una librería de Google (selector de Google Drive) que menciona `apis.google.com/js/...`. Dentro de la extensión no se carga, pero algún revisor podría marcarlo como "código remoto". Si lo rechazan por eso, se arma un build de extensión sin ese selector.

## Paso 4 — Instalar y actualizar

- Cuando la aprueben, copia el enlace de cada ítem y compártelo con el equipo: "Añadir a Chrome".
- **Para actualizar:** sube la versión en el `manifest.json` (ej. 1.3.0 → 1.3.1), arma el zip nuevo (puedo hacerlo yo), súbelo en el mismo ítem y envíalo a revisión. Los usuarios reciben la actualización solos.
