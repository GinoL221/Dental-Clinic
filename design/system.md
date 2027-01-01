# Sistema de Diseño — Dental Clinic (`design/system.md`)

Documento sincronizado desde los archivos fuente vigentes en `frontend/static/css/**`, `frontend/static/fonts/Gabarito-latin.woff2`, `frontend/src/app.css`, `frontend/src/app.html`, `frontend/src/routes/+layout.svelte`, `frontend/src/lib/utils/adminDashboard.js`, `frontend/package.json` y `frontend/src/lib/components/{BrandLogo,ConfirmDialog,EmptyState,FormCard,ListPageHeader}.svelte`.
Registra exclusivamente los valores observados en el código fuente actual (**Etapa 1 — Base común**, **Etapa 2 — Portada y acceso**, **Etapa 3 — Recorrido del paciente**, **Etapa 4 — Odontólogo** y **Etapa 5 — Administración** de la identidad «Afiche de escuela» / modo Operate calmo implementadas).

---

## 1. Fuentes auditadas y dependencias

### 1.1 Dependencias de UI y fuentes empaquetadas localmente

- **Tipografía Gabarito (variable `400..900`, SIL OFL 1.1):** autoalojada en `frontend/static/fonts/Gabarito-latin.woff2`, precargada en `frontend/src/app.html` y declarada con `@font-face` en `frontend/static/css/base/typography.css`. Sin CDNs externos.
- **Marca vectorial (`BrandLogo.svelte`):** redibujo vectorial de `Logo.webp` con variantes `variant="full" | "mark"` y tonos `brand | ink | inverse`, usada en el encabezado y pie de `frontend/src/routes/+layout.svelte`. La misma silueta de muela se reutiliza en `EmptyState.svelte` (`variant="empty" | "error"`).
- **Bootstrap `5.3.3` y Bootstrap Icons `1.11.3`** (`frontend/package.json`): importados vía Vite en `frontend/src/routes/+layout.svelte` (sin CDN externo).
- **Gráficos del dashboard:** barras horizontales nativas HTML/CSS con tokens de `base/tokens.css` y tablas equivalentes `.visually-hidden` (sin dependencia de `uPlot` ni canvas).
- **Regla de artboards (`design/**/*.html`):** todo artboard es HTML autocontenido (CSS, JS, fuente y SVGs embebidos), sin URLs externas ni CDNs.

### 1.2 Hojas de estilo propias (`frontend/src/app.css`)

Importadas en este orden exacto en `frontend/src/app.css`:

1. **Base:** `base/tokens.css`, `base/typography.css`, `base/layout.css`
2. **Componentes:** `components/buttons.css`, `components/cards.css`, `components/forms.css`, `components/alerts.css`, `components/tables.css`
3. **Layout:** `layout/header.css`, `layout/footer.css`
4. **Utilidades (movimiento):** `utilities/animations.css`
5. **Vistas:** `views/landing.css`, `views/auth.css`, `views/error.css`, `views/patient.css`, `views/dentist.css`, `views/admin.css`
6. **Responsive:** `utilities/responsive.css` (cargado después de `views/*` sin `!important`).

---

## 2. Tokens oficiales (`frontend/static/css/base/tokens.css`)

### 2.1 Paleta de marca, tinta y superficies sólidas

| Token CSS        | Valor     | Uso observado                                                                   |
| :--------------- | :-------- | :------------------------------------------------------------------------------ |
| `--blue`         | `#4a90e2` | Trazo decorativo de marca (`3.29:1` sobre blanco; nunca texto chico).           |
| `--blue-dark`    | `#2b6cb0` | Relleno primario, enlaces, estado `in-progress`, nav/filtros activos, icono informativo (`5.42:1` AA con blanco). |
| `--mint`         | `#a4e2c2` | Bandas de la portada («Afiche de escuela»), estado `completed`, acento de marca (`8.10:1` con `--ink`). |
| `--sky`          | `#b3ddf2` | Banda de odontólogos en portada, estado `scheduled` (`8.28:1` con `--ink`), campo secundario. |
| `--logo-blue`    | `#55a0d4` | Trazo azul propio del logo (`BrandLogo.svelte`); nunca texto.                   |
| `--logo-mint`    | `#80cdc0` | Curva menta propia del logo y de la muela vacía (`BrandLogo`, `EmptyState`).    |
| `--canvas`       | `#f4f7fa` | Fondo base neutro de vistas operativas (`11.12:1` con `--ink`, `6.97:1` con `--ink-2`). |
| `--ink`          | `#12385f` | Tinta de texto, títulos, foco, hover primario y banda `#proyecto` en portada (`11.95:1` AAA). |
| `--ink-2`        | `#475569` | Texto secundario en slate neutro, etiquetas de tabla móvil, pie (`7.58:1` AAA sobre blanco). |
| `--white`        | `#ffffff` | Superficie sólida de tarjetas, inputs, encabezado, pie y avisos de nivel 1/2.   |
| `--mint-pale`    | `#e4f5ec` | Bandas y campos suaves de la portada (`10.57:1` con `--ink`); ya no se usa como lienzo operativo. |
| `--sky-pale`     | `#e8f4fb` | Cabecera ligera de tabla, hover sólido de filas/enlaces/botones secundarios y menús (`10.68:1`). |
| `--track`        | `#e9eef4` | Pista neutra de barras horizontales y gráficos operativos.                      |
| `--line`         | `#d0d9e4` | Divisores decorativos, bordes de tarjeta, encabezado, pie y avisos nivel 1.     |
| `--control-line` | `#5b7590` | Bordes de controles interactivos (`4.78:1` sobre blanco, WCAG 1.4.11 AA).       |
| `--disabled-bg`  | `#e6ebf0` | Fondo de controles deshabilitados.                                              |
| `--disabled-ink` | `#52667c` | Texto deshabilitado sobre `--disabled-bg` (`4.93:1` AA).                        |

### 2.2 Tokens semánticos de estado y avisos

| Token CSS       | Valor     | Uso observado y contraste                                                        |
| :-------------- | :-------- | :------------------------------------------------------------------------------- |
| `--danger`      | `#b4232f` | Botón destructivo, borde de error, fondo de `.alert-danger` (`6.52:1` con blanco). |
| `--danger-dark` | `#8a1a24` | Hover destructivo, texto de error sobre blanco/rosa (`9.27:1` sobre blanco).     |
| `--danger-pale` | `#fdecee` | Hover suave de botón destructivo outline y acción dentro de `.alert-danger`.     |
| `--warn`        | `#6e4500` | Título de advertencia (`8.39:1` AAA sobre blanco).                               |
| `--warn-line`   | `#c77c00` | Borde de `2px` de `.alert-warning` (`3.31:1` WCAG 1.4.11 sobre blanco).          |
| `--warn-accent` | `#ffda6a` | Sello circular del icono en `.alert-warning` con icono en `--ink` (`10.6:1`).    |
| `--warn-pale`   | `#fff2d1` | Tinte cálido auxiliar reservado.                                                 |
| `--ok`          | `#1b5e41` | Icono de confirmación (`7.94:1` AAA sobre blanco).                               |

### 2.3 Escalas cerradas de tipografía, espacio, radio, borde y elevación

- **Tipografía:** `--font: "Gabarito", system-ui, -apple-system, "Segoe UI", sans-serif` con `font-size-adjust: from-font` (estabilidad de métricas durante swap) y `color-scheme: light` en `:root`; `--fs-1: 0.875rem` a `--fs-7: 3rem` (bajan a `1.75rem` / `2.25rem` en `<= 40rem`), `--fs-display: clamp(4.75rem, 1.5rem + 9vw, 11.5rem)` (`rem + vw` con relación `<= 2.5x`, WCAG 1.4.4).
- **Espacio:** `--s-1` (`4px`) a `--s-9` (`96px`).
- **Radios diferenciados por rol:**
  - `--r-1` (`8px`): chips de estado (etiquetas no clicables) y esquinas de `thead`.
  - `--r-2` (`12px`): campos de formulario, avisos, dropdowns y tarjetas móviles de tabla.
  - `--r-3` (`20px`): tarjetas/paneles principales y diálogos.
  - `--r-pill` (`999px`): botones de acción y riel de filtros; `50%` para botones de icono circulares.
- **Trazos, elevación y medidas:** `--b-1` (`1px`), `--b-2` (`2px`), `--b-3` (`3px`); `--e-0: none`, `--e-1`, `--e-2`; `--h-control: 2.75rem` (`44px`), `--h-control-lg: 3.5rem` (`56px`).

### 2.4 Alias heredados compatibles (`--color-*`, `--shadow-*`, `--gradient-*`)

`tokens.css` mantiene alias `--color-*`, `--shadow-*`, `--ring-*`, `--surface-tint-*` y `--gradient-*` mapeados directamente a los tokens sólidos nuevos para que las vistas que migran en etapas posteriores (`landing`, `auth`, `dashboard`, `error`) conserven integridad visual y contraste WCAG AA sin degradados ni rupturas.

### 2.5 Limpieza de literales

- **CSS propio:** `0` declaraciones `!important` y `0` valores hexadecimales fuera de `tokens.css`.

---

## 3. Componentes compartidos (Base común implementada)

### 3.1 Botones y filtros (`components/buttons.css`, `components/tables.css`)

- **Primarios (`.btn-primary`, `.btn-add-primary`, `.auth-btn-primary`, `.error-btn-primary`):** píldora completa (`--r-pill`), `--blue-dark` sólido con texto `--white` (`5.42:1`), borde `1px`, hover `--ink` (`11.95:1`), `font-weight: 700`, `min-height: 44px`, sin gradientes ni sombras flotantes.
- **Secundarios (`.btn-outline-primary`, `.btn-outline-dark`, `.auth-btn-secondary`, `.error-btn-secondary`):** píldora `--white` con borde `1px solid var(--control-line)` y texto `--ink` (`font-weight: 600`); hover rellena en `--sky-pale` con borde `--ink` (`10.68:1` AAA).
- **Silenciosos (`.btn-ghost`, `.btn-ghost-danger`):** acciones sin borde para filas operativas densas (`--ink-2` → hover `--sky-pale`/`--ink`; `--danger-dark` → hover `--danger-pale`), manteniendo `min-height: 44px`.
- **Destructivos (`.btn-danger`, `.btn-danger-outline`):** píldora `--danger` sólido (`1px`, hover `--danger-dark`) y variante outline blanca (`1px`) con texto `--danger-dark` y hover `--danger-pale`.
- **Botones de icono (`.btn-icon`, acciones de fila en tabla, `.list-clear-btn`, `.navbar-toggler`):** círculos perfectos (`border-radius: 50%`, `44×44px`).
- **Filtros de estado (`.status-filter-chips`):** riel píldora sobre `--white` con borde `1px solid var(--line)`, píldoras sin borde (`font-weight: 600`) y estado activo `[aria-pressed="true"]` en `--blue-dark` sólido con texto `--white`; en `<= 767.98px` pasa a grilla compacta de 2 columnas con `Todos` en fila superior completa.

### 3.2 Avisos minimalistas de 3 niveles (`components/alerts.css`)

- **Nivel 1 (`.alert`, `.alert-info`, `.alert-success`):** tarjeta `--white`, borde `1px solid var(--line)`, radio `--r-2`, icono en `--blue-dark` / `--ok` y texto en `--ink`.
- **Nivel 2 (`.alert-warning`):** tarjeta `--white`, borde `2px solid var(--warn-line)`, icono dentro de sello circular `--warn-accent` (`32×32px`) en `--ink`, título en `--warn` y texto en `--ink`.
- **Nivel 3 (`.alert-danger`):** bloque sólido `--danger` con texto, iconos y `.form-field-errors` en `--white` (`6.52:1`) y botones internos en píldora blanca (`--danger-dark`).

### 3.3 Tablas y chips de estado (`components/tables.css`)

- **Cabecera `thead th`:** `--sky-pale` con texto `--ink` (`10.68:1`) y borde inferior `1px solid var(--line)`, radio `--r-1` en extremos; hover de fila sólido en `--sky-pale`.
- **Chips de estado (`.badge.status-*`):** etiquetas rectangulares `--r-1` (`8px`, nunca píldora): `scheduled` (`--sky` + `--ink`, `8.28:1`), `in-progress` (`--blue-dark` + `--white`, `5.42:1`), `completed` (`--mint` + `--ink`, `8.10:1`), `cancelled` (`--white` + borde `--danger` + `--danger-dark`, `9.27:1`) y `neutral` (`--ink-2` + `--white`, `7.58:1`).
- **Responsive móvil (`<= 767.98px` y `<= 24rem`):** tarjetas blancas con borde `--line`, pie de acciones sobre `--sky-pale` con botones circulares de `44×44px`, y apilamiento vertical bajo `24rem` (`384px`) para evitar cualquier colisión a `320px`.

- **Prestación y horario de un turno (`lib/utils/booking.js`, `AppointmentSlot.svelte`):** toda vista o diálogo que muestra un turno indica su prestación y su rango (`10:00–10:45`) con `appointmentTreatment` y `appointmentRange`; un turno anterior dice «Sin prestación registrada» y dura 30 minutos. En las tablas, la celda «Hora» apila `.appointment-range` (sin corte) y `.appointment-treatment` sin agregar columnas.

### 3.4 Encabezado, pie, diálogo y estado vacío

- **Encabezado (`layout/header.css`, `+layout.svelte`):** barra sticky blanca opaca con borde inferior `1px solid var(--line)` (sin `backdrop-filter` ni filete degradado), contenedor interior `.navbar-inner` acotado a `min(100% - 2 * var(--gutter), var(--page-max))` (alineado con `.poster-wrap`, `.dentist-wrap` y `.admin-wrap`), `<BrandLogo variant="full" decorative={true} />`, estado activo píldora en `--blue-dark` + `--white` (hover `--ink`) y dropdown de usuario en píldora con borde `1px solid var(--control-line)`.
- **Pie (`layout/footer.css`, `+layout.svelte`):** barra sólida `--white` con borde superior `1px solid var(--line)`, contenedor interior `.footer-inner` acotado a `min(100% - 2 * var(--gutter), var(--page-max))`, `<BrandLogo variant="full" />` y texto `--ink-2`.
- **`EmptyState.svelte`:** usa la silueta vectorial unificada de la muela del logo (`variant="empty"` con sonrisa `--logo-mint`, `variant="error"` con curva neutra y sello `--danger`).
- **`ConfirmDialog.svelte`:** elemento `<dialog>` nativo (`showModal()`, `closedby="any"` / `"none"` en `busy` con fallback de puntero fuera del cuadro para Safari, `::backdrop` con `--backdrop-ink` y `overscroll-behavior: contain`), superficie `--white` con radio `--r-3`, borde `--line`, sombra `--e-2` y botones píldora de `44px`, conservando foco inicial en «Cancelar», cierre por `Escape` y restauración nativa de foco.

### 3.5 Portada y acceso (`+page.svelte`, `views/landing.css`, `views/auth.css`)

- **Portada («Afiche de escuela», `+page.svelte` + `views/landing.css`):** conserva intactas sus bandas sólidas a ancho completo (`--mint` hero «Decí aaa.» con la muela vectorial del logo + selector rápido de solo día en radios nativos `:has(:checked)` y campo de fecha condicional, con el horario de lunes a viernes de `08:00` a `18:00`, inicios cada 15 minutos y duración según la prestación, propagando `fromCover=1` mediante `redirectTo` hacia login/registro y sin la frase anterior de contacto para reprogramar o cancelar; pasos en `--white` + horarios en `--mint-pale`; odontólogos en `--sky` con espejo dental geométrico; cierre en `--mint`; bloque técnico/demo separado `#proyecto` en `--ink` con tarjetas blancas y botones de copia `.btn-copy-cred`). Mientras tanto, las vistas operativas (`Paciente`, `Odontólogo`, `Administración`, listados y formularios) usan el sistema calmo `--canvas` + `--blue-dark` con `--ink` reservado a lectura/títulos/foco. Para invitados, el botón «Pedir turno» abre `<dialog>` nativo (`showModal()`, con `overscroll-behavior: contain` en `dialog:modal` y `dialog::backdrop` sin mutar `body`).
- **Acceso (`/login`, `/users/register`, `/users/change-password`, `views/auth.css`):** tarjetas `.auth-card` sólidas `--white` con borde `1px solid var(--line)`, `--r-3`, inputs `12px` con `:is(:user-invalid, .is-invalid)`, atributos estándar de autofill (`autocomplete="username" / "current-password" / "new-password"`, `enterkeyhint`, `spellcheck="false"`) y aviso obligatorio de cambio de clave en nivel 2 (`.alert-warning`).

### 3.6 Recorrido del paciente (`views/patient.css`, `PatientPosterDate`, `PatientCancelDialog`, `clinicClock.js`)

- **Navegación plana de paciente (`+layout.svelte`, `layout/header.css`):** para `role === "PATIENT"`, la barra superior reemplaza el desplegable por cuatro enlaces planos (`Inicio`, `Mis turnos`, `Odontólogos` y `Pedir turno` con estilo destacado `.nav-link.nav-book`), manteniendo el menú de usuario con `Mi perfil`, `Cambiar contraseña` y `Cerrar Sesión`.
- **Formularios de turno y prestación:** una respuesta perdida o inesperada nunca se anuncia como guardada o rechazada; lo escrito mientras se espera se conserva y una respuesta que llega al salir de la pantalla se ignora (`keepingEnhance.js`). La edición muestra la prestación guardada o «Sin prestación registrada» (30 minutos); sin prestación no ofrece horarios hasta elegir una, y muestra arriba el rango reservado. Si falta la duración, dice «Elegí la duración.» y enfoca las opciones. Un pedido del paciente enviado desde un formulario que se abandonó (`pendingBooking.js`) mantiene bloqueado el siguiente mientras no responde y, salvo rechazo claro, muestra «No sabemos si el turno se guardó».
- **Reloj y utilidades de agenda (`frontend/src/lib/utils/clinicClock.js`):** todas las vistas de paciente operan sobre la zona `America/Argentina/Buenos_Aires` (espejando `ClinicClock` del backend) para calcular hoy, días hábiles próximos, orden determinista, etiquetas largas en español y si un turno es programado y futuro.
- **Componentes compartidos de paciente:**
  - `PatientPosterDate.svelte`: afiche tipográfico con número de día tabular, día de la semana/mes y círculo `--sky` con la hora y muela vectorial del logo (reutilizado en inicio y confirmación).
  - `PatientCancelDialog.svelte`: `<dialog>` nativo (`showModal()`) con foco inicial en «Mantener turno», cierre seguro en `Escape`, bloqueo de doble envío (`busy`) y acción `PATCH /api/appointments/{id}/cancel` vía form action `?/cancel`.
- **Endpoint BFF de disponibilidad (`GET /api/appointments/availability`):** proxy privado (`Cache-Control: private, no-store`) para `ADMIN`, `DENTIST` y `PATIENT`. Exige odontólogo, fecha ISO y `treatmentId` o `appointmentId` (el paciente no puede usar este último), y reenvía los inicios libres cada 15 minutos que admiten la duración completa, sin exponer el token al cliente.
- **Vistas por rol:**
  - **Recepción: agenda (`/reception`, también `ADMIN`):** lista del día en solo lectura (`DeskAppointments.svelte`), con pasos entre días hábiles y selector de fecha. Solo los estados distintos de «Programado» llevan etiqueta. Una carga fallida nunca se muestra como un día libre. La navegación de `RECEPTIONIST` ofrece «Agenda» y «Pacientes». `ADMIN` dispone de `/receptionists` para cuentas individuales y claves temporales mostradas una sola vez.
  - **Recepción: pacientes (etapa 2A, `/reception/patients`, también `ADMIN`):** formularios `POST` (los datos nunca van en la URL), `autocomplete="off"` y aviso fijo sobre terceros (`FrontDeskNote`).
    - Reservar (`/reception/patients/[id]/book`): la búsqueda vive en la URL, sin datos personales. Repetir la búsqueda con los mismos filtros vuelve a consultar la disponibilidad. Cada horario lista a todos los profesionales libres. Si faltan menos de 60 minutos aparece un aviso con confirmación obligatoria. Sin JavaScript, si falta un dato se conserva lo ya elegido; el aviso de última hora tampoco reserva en el primer envío: devuelve el aviso con el horario y el canal elegidos para confirmar. Mientras se envía la reserva no se puede cambiar la búsqueda, y lo elegido durante la espera se conserva. Una respuesta perdida no se anuncia como reserva ni como rechazo: lleva a los próximos turnos.
    - Próximos turnos (`/reception/patients/[id]`): se ven mientras la identidad siga confirmada; al vencer, la página abierta los retira y pide confirmarla de nuevo (`deadline.js`).
    - Búsqueda: dos formularios separados (DNI o nombre y apellido); al usar uno se limpia el otro. Resultados con DNI oculto y aviso «Falta el teléfono».
    - Identidad y alta: tarjeta `FormCard`; la clave temporal usa `TemporaryPasswordPanel`, que avisa antes de salir sin copiarla.
    - Cada resultado se distingue: sin coincidencias, datos que no coinciden, demasiados intentos (con la espera) y respuesta perdida. Lo escrito se conserva.
    - Durante el alta, el primer intento de navegación interna muestra un `.alert-warning`. Al descargar la página se solicita confirmación nativa; el navegador decide si la muestra. Las redirecciones de sesión no se bloquean.
    - Los campos usan `value={typed.x}` sin `?? ""`: con la alternativa vacía, Svelte borra lo escrito tras el renderizado en el servidor.
  - **Inicio (`/`):** para `PATIENT` muestra el próximo turno en afiche `--mint` con banda de detalles y botón «Cancelar turno» (o estado vacío `--mint` / error recuperable); para invitados y otros roles conserva la portada/acceso habitual.
  - **Mis turnos (`/appointments`):** carga `GET /api/appointments`, separa `Próximos` (tarjetas `.patient-ticket` con cancelación propia mediante `PatientCancelDialog`) e `Historial` (lista `.patient-past` con chips de estado `Completada` / `Cancelada` / `En curso` / `Programada`).
  - **Pedir turno (`/appointments/add`):** orden prestación → profesional → día → horario. Las prestaciones salen de `GET /api/treatments/bookable`, agrupadas por especialidad y con su duración; solo se ofrecen los profesionales que la realizan y cada horario muestra su rango (`10:00–10:45`). Cambiar un paso anterior borra solo lo que deja de ser válido. Preserva `date` + `fromCover=1` (banda `.patient-from-cover`) y `dentistId`, revalida los conflictos `409` al confirmar y muestra la confirmación `.patient-done`. Sin prestaciones reservables, explica qué falta según el rol; si la carga falla, ofrece reintentar.
  - **Directorio (`/dentists`):** vista simplificada `.patient-directory` con acceso directo a `/appointments/add?dentistId={id}`.
  - **Mi perfil (`/patients/edit/[id]?saved=true`):** DNI y email de solo lectura para `PATIENT`, guardado en el mismo perfil con redirección a `?saved=true` y confirmación `.alert-success`.

### 3.7 Recorrido del odontólogo (`views/dentist.css`, `DentistCancelDialog`, `dentistSchedule.js`)

- **Modo Operate compacto (`views/dentist.css`):** reutiliza exclusivamente tokens de `base/tokens.css` (sin hex literales ni `!important`), superficies sólidas blancas con bordes `--line`, densidad compacta para jornada clínica continua, chips rectangulares `--r-1` (`.dentist-chip-*`), botones píldora (`--r-pill`), acciones de icono circulares de `44×44px` y muela vectorial (`EmptyState`) reservada solo para estados vacíos y de error.
- **Navegación plana de odontólogo (`+layout.svelte`):** para `role === "DENTIST"`, reemplaza el desplegable de turnos y oculta `Odontólogos` (`/dentists`), dejando cuatro enlaces planos (`Hoy` → `/`, `Agenda` → `/appointments`, `Pacientes` → `/patients`, `Programar turno` → `/appointments/add` con `.nav-link.nav-book`) más el menú de usuario (`Mi perfil` → `/dentists/edit/{id}`, `Cambiar contraseña`, `Cerrar Sesión`).
- **Utilidades y acción compartida (`dentistSchedule.js`, `appointmentStatusAction.js`, `DentistCancelDialog.svelte`):**
  - `getDentistDaySnapshot` agrupa y ordena turnos de hoy en hora de Buenos Aires (`clinicClock.js`), calcula contadores inline y prioriza el spotlight (`IN_PROGRESS` antes que `SCHEDULED`).
  - `findInProgressAppointment` y `getDentistQuickActions` reflejan la regla del backend de un único turno `IN_PROGRESS` por odontólogo: mientras haya otro turno en curso, el botón `Iniciar` pasa a contorno secundario (`btn-outline-primary`) dejando `Completar` del turno activo como única acción primaria.
  - `executeAppointmentStatusUpdate` centraliza `PATCH /api/appointments/{id}/status` con validación de rol/estado y manejo explícito de conflictos `409` (nivel 2 `.alert-warning`) y respuestas inciertas `503`.
  - `DentistCancelDialog.svelte` usa `<dialog>` nativo (`showModal()`, `overflow: hidden` y `overscroll-behavior: contain` en `dialog::backdrop`, `returnValue = ""` en `close`) con foco inicial en «Mantener turno» y confirmación destructiva.
- **Vistas del rol `DENTIST`:**
  - **Hoy (`/`):** encabezado con fecha local, resumen en línea con espacios literales, spotlight del turno en curso o próximo, resto de la jornada con transiciones de 1 clic (`Iniciar`, `Completar`, `Cancelar` vía diálogo, `Editar`) y estados vacíos/error.
  - **Agenda (`/appointments`):** carga la lista completa (`GET /api/appointments`, no el buscador paginado), ofrece búsqueda por paciente/DNI/fecha/motivo y riel de filtros sobre superficie blanca, tabla de 6 columnas (sin `Odontólogo` ni `Eliminar`) con `@container (width < 52rem)` para tarjetas sin anidación.
  - **Pacientes (`/patients`):** directorio de solo lectura de 4 columnas (`DNI`, `Nombre completo`, `Email`, `Admisión`) sin columna vacía de `Acciones`, con `@container (width < 52rem)` y `@container (width < 24rem)` para evitar desborde en `768px` y `320px`.
  - **Programar turno (`/appointments/add`):** precarga y bloquea `#dentistId` al odontólogo autenticado (`disabled` + hidden mirror + `#dentistId-role-note`), consistente con `/appointments/edit/[id]` y el backend.
  - **Mi perfil (`/dentists/edit/[id]?saved=true`):** título y retorno a `/` («Volver a hoy»), matrícula y email de solo lectura, especialidades de solo lectura y confirmación `.alert-success` al guardar.

### 3.8 Recorrido de administración (`views/admin.css`, `adminDashboard.js`)

- **Navegación plana de administración (`+layout.svelte`):** para `role === "ADMIN"`, reemplaza los tres desplegables por cinco enlaces planos (`Dashboard` → `/dashboard`, `Turnos` → `/appointments`, `Pacientes` → `/patients`, `Odontólogos` → `/dentists` y `Programar turno` → `/appointments/add` con `.nav-link.nav-book`), manteniendo el menú de usuario (`Cambiar contraseña`, `Cerrar Sesión`).
- **Dashboard operativo calmo (`/dashboard`, `adminDashboard.js`):**
  - Tira unificada `.admin-kpi-strip` con 4 celdas en orden operativo (`Turnos hoy` con nota `+N cancelado(s)`, `Total turnos`, `Odontólogos`, `Pacientes`).
  - Grilla unificada de 2 columnas `.admin-dash-grid` (`1.45fr` / `1fr`): `Próximos turnos` protagonista a la izquierda (rango tabular `09:30–10:15 / Hoy`, prestación junto al odontólogo, chip `En curso` solo en filas activas, aviso ámbar de conflicto por odontólogo, `Iniciar`/`Completar` en 1 clic, `Cancelar` vía `ConfirmDialog`, contador único al pie) y 3 gráficos de barras horizontales HTML/CSS a la derecha (`Próximos 7 días hábiles` sobre `--track`, `Turnos por odontólogo` y `Turnos por estado` con porcentajes), cada uno con su `<table>` accesible dentro de `.visually-hidden`.
- **Listado `/appointments` de administración:** agrega filtro por odontólogo, ordena hoy y próximos primero (pasados descendentes), marca filas de hoy y ofrece transiciones rápidas `Iniciar`/`Completar` en 1 clic con detección de conflicto por odontólogo, preservando las 8 columnas y sus `data-label` exactos.
- **Recuperación de clave de paciente (`/patients`):** solo administración puede confirmar «Generar contraseña nueva» desde la fila. Mientras se genera la clave, el primer intento de navegación interna, incluso con `goto`, muestra un aviso dentro de `ConfirmDialog`. Si se vuelve a intentar salir pero la navegación se cancela, el listado conserva la respuesta. Solo se descarta la respuesta tardía cuando se desmonta la pantalla. Al recargar o cerrar se solicita confirmación al navegador. `TemporaryPasswordPanel` muestra la clave una vez y mantiene su propio aviso antes de salir sin copiarla. Ante una respuesta incierta se puede generar otra y solo vale la última.
- **Resguardo de clave temporal (`/patients/add`, `/dentists/add`):** `beforeNavigate` avisa una vez con `.alert-warning` si se intenta salir o registrar otro antes de copiar la clave temporal; el segundo clic permite salir sin atrapar la navegación.
- **Catálogo de prestaciones (`/treatments`, etapa 2B, local):** enlace «Prestaciones» en el menú de usuario de `ADMIN` (la barra ya está completa a `992px`). Listado `.admin-page` con un `h2` y una tabla por especialidad, columnas alineadas (`.admin-catalogue-table`) y tarjetas en móvil; solo la excepción lleva etiqueta («Desactivada») o aviso («Sin odontólogos habilitados»). Alta y edición en `FormCard`.
  - **Grupo de casillas (`.admin-choice-group`, `.admin-duration-options`, `.admin-choice`):** `fieldset` con `legend`, opciones con área de `44px`, en cuatro columnas o dos por dos.
  - **Filas con acción (`.admin-dentist-list`):** nombre, estado en texto y un botón por fila, separadas por líneas; bajo `22.5rem` se apilan todas.
  - **Guardado que conserva lo escrito (`lib/utils/keepingEnhance.js`):** no vacía el formulario, no recarga datos tras un rechazo ante una respuesta perdida avisa sin cambiar de pantalla y descarta los avisos anteriores; si se salió de la pantalla, ignora la respuesta. El botón de habilitar o deshabilitar recupera el foco.
