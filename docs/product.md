# Producto — Dental Clinic

Documento vivo de producto. Define el **propósito del proyecto**, la experiencia de evaluación objetivo y las **capacidades implementadas hoy** verificadas contra el código (referencias `archivo:línea` entre paréntesis). Lo que todavía no existe o está pendiente figura como límite explícito o en [Brechas conocidas](#brechas-conocidas), nunca como funcionalidad terminada.

Para revisar quién puede actuar, qué ocurre ante un conflicto y qué cambios todavía requieren aprobación, consultá las [reglas de negocio](business-rules.md).

El [modelo de clínica](clinic-model.md) describe el escenario objetivo, la capacidad física y las fuentes consultadas. No representa el inventario actual de la demo.

Referencias técnicas: [arquitectura](architecture/overview.md), [responsabilidades del backend](architecture/module-boundaries.md), [consistencia de datos](architecture/data-consistency.md) y [modelo de seguridad](security/security-model.md).

## 1. Propósito, usuarios y posicionamiento

### Propósito del producto

**Dental Clinic** es un proyecto de portafolio/CV que implementa un sistema de gestión odontológica full-stack (Spring Boot 4 / Java 21 + SvelteKit 3): alta y mantenimiento de pacientes y odontólogos, agenda de turnos con validación de horarios y colisiones, autenticación JWT en cookies `httpOnly`, control de acceso por rol y propiedad (anti-IDOR), y un panel analítico para administración.

Su objetivo es demostrar criterio de ingeniería y diseño mediante un producto funcional cuyas entrañas resisten inspección técnica, más allá de una maqueta visual. Las capacidades documentadas abajo reflejan el comportamiento implementado en el repositorio; la disponibilidad de un despliegue público (VPS propia, ver `deploy/vps/README.md`) y el aislamiento entre visitantes concurrentes son objetivos de entrega separados y no se dan por probados solo por existir el código o las credenciales de prueba en la landing.

### Audiencias

- **Usuario primario — Evaluador técnico (reclutador, líder técnico o ingeniero):** llega desde el CV, GitHub o el portafolio personal para evaluar cómo se construye y asegura el software. Recorre los flujos de los cuatro roles, inspecciona bordes (permisos, validación, manejo de errores, pruebas) y contrasta la interfaz con el código.
- **Usuarios secundarios — Roles operativos del dominio clínico:** las personas que el sistema modela en operación real (`ADMIN`, `DENTIST`, `PATIENT`, `RECEPTIONIST` y visitante). Cada flujo de negocio se diseña de forma honesta para estos roles y es juzgado por el evaluador primario.

| Rol / Actor       | Trabajo principal                                                                      | Condición de éxito                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Evaluador técnico | Probar recorridos por rol (`ADMIN`, `DENTIST`, `PATIENT`) e inspeccionar arquitectura. | Comprobar límites de permisos reales en backend/UI, datos sembrados coherentes y cero errores 500. |
| `ADMIN`           | Operar la clínica: pacientes, odontólogos, turnos y métricas del dashboard.            | Gestionar agenda y catálogo completo y analizar el estado operativo sin fricción.                  |
| `DENTIST`         | Consultar y atender sus propios turnos; actualizar su perfil profesional.              | Cambiar el estado de un turno propio o editar sus datos sin acceder a agendas ajenas.              |
| `PATIENT`         | Registrarse, reservar turno y consultar su agenda.                                     | Reservar un turno válido sin ayuda de la clínica y sin ver datos de otros pacientes.               |
| `RECEPTIONIST`    | Buscar, identificar y registrar pacientes; gestionar su contraseña. | Atender a quien llama revelando solo lo necesario, sin modificar fichas. |
| Visitante         | Conocer el sistema, registrarse como paciente o iniciar sesión.                        | Llegar a `/login` o `/users/register` y comprender el alcance de la demo sin fricción.             |

### Posicionamiento técnico

Lo que distingue a este proyecto de un CRUD de plantilla es la consistencia entre su superficie y su implementación:

- **Seguridad aplicada en el backend:** autenticación JWT stateless servida mediante cookies `httpOnly` en SvelteKit (`hooks.server.js`), reglas `@PreAuthorize` por rol, guardas explícitas contra IDOR en turnos, pacientes y odontólogos, rate limiting por IP/BFF en endpoints de autenticación (`AuthRateLimitFilter`), límite de intentos por cuenta en la búsqueda e identificación de recepción (`ReceptionPatientRateLimitInterceptor`), y contraseñas temporales aleatorias de 14 caracteres con cambio obligatorio en el primer inicio de sesión (`mustChangePassword`).
- **Demo con datos compartidos (opt-in en `prod`):** cuando `APP_DEMO_ENABLED=true`, `DemoModeInitializer` siembra los datos iniciales, `DemoModePolicy` protege las cuentas demo compartidas contra borrado, rotación de contraseña y revocación compartida de sesión, y `DemoResetService`/`DemoResetScheduler` permiten restablecer el dataset de forma diaria opt-in (`APP_DEMO_RESET_ENABLED=true`).
- **Esquema e integridad de datos:** migraciones versionadas con Flyway (`V1` a `V10`, incluyendo consistencia `user_type`↔`role`, `token_version` para revocación server-side de JWT y, en `V8` a `V10`, duración del turno, catálogo de prestaciones y prestación reservada; estas tres, sin desplegar), guarda `409 ResourceInUseException` al intentar eliminar pacientes u odontólogos con turnos asociados, restricción única de turnos activos por odontólogo, fecha y hora exacta, y control transaccional de superposición de intervalos (con la duración guardada) por odontólogo y paciente.
- **Resiliencia BFF y calidad verificable:** timeouts acotados (`apiFetch`), degradación recuperable `503` sin destruir cookies válidas ante caídas del backend (`hooks.server.js` + `sessionGuard.js`), suites automatizadas en backend (JUnit 5 + MockMvc + Error Prone/NullAway + Checkstyle + JaCoCo), frontend (Vitest + `svelte-check` + `tsc`) y runner E2E full-stack con manejo limpio de procesos.

## 2. Alcance

**Dentro del producto actual**

- Registro público de pacientes e inicio de sesión.
- CRUD de pacientes, odontólogos y turnos con permisos por rol.
- Estados de turno con máquina de transiciones.
- Dashboard de administración con métricas, filtros y gráficos.
- Recepción: búsqueda, identificación y alta de pacientes (etapa 2A) y consulta de la agenda y de los próximos turnos de un paciente identificado (2D, solo lectura), y alta de reservas a su pedido. Local, sin reprogramar ni cancelar.
- Catálogo de prestaciones para administración (etapa 2B, local, sin desplegar): duraciones, reserva directa, activación y odontólogos habilitados.
- Reservas con prestación y duraciones variables (etapa 2B, local, sin desplegar): se elige prestación, profesional, día y horario cada 15 minutos; al mover un turno se conservan prestación y duración, y las listas muestran el rango («10:00–10:45»).
- Especialidades de odontólogos (API y gestión/visualización en `/dentists` y `/dentists/edit/[id]`).

**Fuera de alcance (no implementado)**

- Historia clínica, odontograma, registro clínico de tratamientos y facturación.
- Notificaciones por email o SMS y recordatorios.
- Disponibilidad horaria configurable por odontólogo (el horario es fijo, ver §5).
- Recuperación autónoma de contraseña; administración puede generar otra clave temporal para recepción y pacientes.

## 3. Roles y matriz de permisos

Roles definidos en `Role.java:3-7`. La autorización real vive en el backend (`@PreAuthorize`); el frontend solo redirige y oculta controles.

| Recurso                   | `ADMIN` | `DENTIST`                               | `PATIENT`                            | `RECEPTIONIST` |
| ------------------------- | ------- | --------------------------------------- | ------------------------------------ | -------------- |
| Dashboard (snapshot)      | Ver     | —                                       | —                                    | —              |
| Pacientes: listar         | Sí      | Sí                                      | —                                    | —              |
| Pacientes: ver por id     | Sí      | Sí                                      | Solo el propio                       | —              |
| Pacientes: crear / borrar | Sí      | —                                       | —                                    | —              |
| Pacientes: generar clave temporal | Sí | — | — | — |
| Pacientes: editar         | Sí      | —                                       | Solo el propio (sin email, DNI ni fecha de admisión) | —              |
| Recepción: buscar, identificar y registrar pacientes | Sí | — | — | Sí |
| Recepción: ver la agenda y los próximos turnos de un paciente identificado | Sí | — | — | Sí |
| Recepción: reservar a pedido de un paciente identificado | Sí | — | — | Sí |
| Odontólogos: listar           | Sí      | Sí                                      | Sí                                   | —              |
| Odontólogos: ver por id       | Sí      | Solo el propio                          | —                                    | —              |
| Odontólogos: ver por matrícula| Sí      | Solo el propio                          | —                                    | —              |
| Odontólogos: crear/borrar     | Sí      | —                                       | —                                    | —              |
| Odontólogos: editar           | Sí      | Solo el propio (sin email ni matrícula) | —                                    | —              |
| Turnos: listar / buscar   | Todos   | Solo los suyos                          | Solo los suyos                       | —              |
| Turnos: horarios libres   | Sí (por odontólogo y paciente opcional) | Sí (solo su agenda y paciente opcional) | Sí (para sí mismo)                   | —              |
| Turnos: ver por id        | Sí      | Solo los suyos                          | —                                    | —              |
| Turnos: crear             | Sí (solo reserva directa) | Sí (se fuerza su propio `dentistId`; cualquier prestación activa habilitada) | Sí (se fuerza su propio `patientId`; solo reserva directa) | — |
| Turnos: editar            | Sí      | Solo los suyos, sin reasignar dentista  | —                                    | —              |
| Turnos: cambiar estado    | Sí      | Solo los suyos                          | —                                    | —              |
| Turnos: cancelar propio   | —       | —                                       | Sí (propios, programados y con 60 min)   | —              |
| Turnos: borrar            | Sí      | —                                       | —                                    | —              |
| Especialidades: leer      | Sí      | Sí                                      | —                                    | —              |
| Especialidades: escribir  | Sí      | —                                       | —                                    | —              |
| Prestaciones: leer y escribir | Sí  | —                                       | —                                    | —              |
| Prestaciones: listar las reservables | Sí (reserva directa) | Sí (las que realiza) | Sí (reserva directa) | — |

`RECEPTIONIST` no accede a `/patients` ni a ningún otro recurso de la matriz: además de iniciar sesión, consultar su sesión, cambiar contraseña y salir, solo usa `/reception`, con respuestas mínimas y sin modificar fichas. El teléfono de una ficha lo leen `ADMIN` y el propio paciente (`DENTIST` no); recepción lo ve solo tras confirmar la identidad. Administración conserva sus permisos y es la única que lista, crea y regenera credenciales de recepción (`ReceptionistController.java`). El registro público no crea ese rol ni la edición de paciente u odontólogo puede asignarlo.

Fuentes: `PatientController.java`, `DentistController.java`, `AppointmentController.java`, `SpecialtyController.java`, `DashboardController.java`, `ReceptionPatientController.java`, `ReceptionAgendaController.java`, `ReceptionBookingController.java`, `TreatmentController.java`, `BookableTreatmentController.java`.

**Rutas públicas de la API:** `GET /api/auth/demo-config`, `POST /api/auth/register` (normal), `POST /api/auth/register/demo` (solo demo, sin datos de entrada) y `POST /api/auth/login` (`SecurityConfiguration.java`), más `GET /api/actuator/health` para healthchecks. `GET /api/auth/check-email` requiere rol `ADMIN` (`@PreAuthorize("hasRole('ADMIN')")` en `AuthenticationController.java`), mientras que `GET /api/auth/me`, `POST /api/auth/change-password` y `POST /api/auth/logout` exigen sesión autenticada. `AuthRateLimitFilter` limita `POST /auth/login`, `POST /auth/register`, `POST /auth/register/demo`, `POST /auth/change-password` y `GET`/`HEAD /auth/check-email` con soporte de ruta decodificada y verificación opcional `X-BFF-Auth`/`X-Client-IP`. Aparte, `POST /reception/patients/search` e `identify` comparten 100 solicitudes por hora y por cuenta (también `ADMIN`); al superarlas responden `429` con `Retry-After`.

**Guards del frontend** (`hooks.server.js` y `sessionGuard.js`): `/dashboard`, `/patients`, `/dentists`, `/appointments`, `/reception`, `/receptionists`, `/treatments` y `/users/change-password` exigen la cookie `authToken`; la sesión se resuelve contra `GET /api/auth/me`. Si el backend rechaza el token (`401`/`403`) o devuelve un perfil inválido, se borran las cookies y se redirige con `303` a `/login?redirectTo=...` (con `redirectTo` sanitizado y filtrado por rol en `redirectTo.js`). Si en cambio el backend no responde (`5xx`, timeout o caída de red), se **preservan las cookies** y se falla cerrado con `503` recuperable (pantalla de error con botón «Reintentar» en loaders protegidos y JSON `503` con headers de seguridad en mutaciones protegidas). Si `event.locals.user.mustChangePassword` es `true`, cualquier petición que no sea `/users/change-password` ni `/users/logout` redirige con `303` a `/users/change-password` hasta que el usuario actualice su clave. `/dashboard` además devuelve `403` si el rol no es `ADMIN` (`dashboard/+page.server.js`). `/reception` es solo para `RECEPTIONIST`; las pantallas de `/reception/patients` admiten `RECEPTIONIST` y `ADMIN` (`requireFrontDesk`). `/treatments` es solo para `ADMIN`.

## 4. Modelo de dominio

```text
User (id, firstName, lastName, email único, password solo escritura, role, mustChangePassword)
 ├─ Patient  (cardIdentity único, admissionDate, address 1:1, phone opcional en fichas previas)
 └─ Dentist  (registrationNumber único, specialties N:M)
Address      (street, number, location, province)
Specialty    (name único, description)
Treatment    (name único por especialidad, specialty, durations 30|45|60|90, directBooking, active, dentists N:M)
Appointment  (patient, dentist, date, time, durationMinutes, treatment y treatmentName opcionales, description ≤ 500, status)
```

Fuentes: `User.java:28-54`, `Patient.java:23-38`, `Dentist.java:23-35`, `Address.java:16-30`, `Specialty.java:17-26`, `Treatment.java`, `Appointment.java`.

Reglas de integridad relevantes:

- Un odontólogo no puede tener dos turnos **activos** en la misma fecha y hora: restricción única `uk_appointment_active_dentist_slot` sobre `(dentist_id, date, time, active_slot)`; `active_slot` es nulo cuando el turno está cancelado, así un horario cancelado queda libre. Es un respaldo para inicios idénticos; la superposición entre intervalos la controla el servicio.
- El turno copia el nombre y la duración de la prestación al confirmar y no sigue los cambios del catálogo. Los turnos anteriores a `V10` no tienen prestación («Sin prestación registrada») y duran 30 minutos.
- DNI (`cardIdentity`), matrícula y email son únicos.
- Si un `ADMIN` da de alta un paciente u odontólogo sin especificar contraseña, `UserPasswordPolicy.resolveForCreate(...)` genera una contraseña temporal aleatoria de 14 caracteres con `SecureRandom`, el servicio persiste `mustChangePassword = true` en el usuario y el servicio completa el DTO de respuesta con `temporaryPassword` para que el `POST` la devuelva por única vez (`UserPasswordPolicy.java:50-57`, `PatientServiceImpl.java:50-87`, `DentistServiceImpl.java:47-84`). En `/patients/add` y `/dentists/add`, el frontend muestra esa clave generada por única vez con botón de copia antes de volver al listado. En `/patients`, administración también puede generar una clave nueva para un paciente: invalida la anterior y sus sesiones y exige cambiarla. Las cuentas demo protegidas se rechazan; si se pierde la respuesta, puede generar otra y solo vale la última.

## 5. Turnos

### Estados y transiciones

| Estado        | Etiqueta en UI sugerida | Transiciones permitidas                              |
| ------------- | ----------------------- | ---------------------------------------------------- |
| `SCHEDULED`   | Programado              | `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `IN_PROGRESS` | En curso                | `COMPLETED`, `CANCELLED`                             |
| `COMPLETED`   | Completado              | Ninguna (terminal)                                   |
| `CANCELLED`   | Cancelado               | Ninguna (terminal)                                   |

Una transición inválida lanza `InvalidStatusTransitionException` (`AppointmentStatus.java:9-20`, `AppointmentServiceImpl.java:200`).

Además, un odontólogo puede tener **a lo sumo un turno `IN_PROGRESS` a la vez**: pasar un segundo turno a `IN_PROGRESS` (mientras otro del mismo odontólogo sigue en curso) se valida bajo bloqueo de fila del odontólogo (`AppointmentScheduleGuard.ensureSingleInProgress`) y responde `409` hasta que el turno activo pase a `COMPLETED` o `CANCELLED`.

### Reglas de agenda

(`AppointmentScheduleValidator.java`, `AppointmentScheduleGuard.java`)

- Fecha `yyyy-MM-dd`, hora `HH:mm`.
- No se admiten fechas pasadas; el mismo día, tampoco horas anteriores a la actual.
- «Hoy» y «ahora» se toman de la hora de Buenos Aires (`America/Argentina/Buenos_Aires`, `ClinicClock.java`), aunque el servidor esté en otra zona, tanto al crear y editar turnos como al consultar horarios libres. Las fechas y horas guardadas ya son hora local de la clínica y no se convierten. La agenda del frontend usa la misma zona (`clinicClock.js`). El dashboard y los datos demo mantienen su propia referencia de «hoy».
- Solo lunes a viernes.
- Implementado localmente (DEC-09): inicios cada 15 minutos desde las `08:00`, para todos los perfiles, y duración de 30, 45, 60 o 90 minutos según la prestación. El turno completo termina a las `18:00` como máximo. Un turno histórico fuera de la grilla conserva su hora mientras no cambie la reserva.
- Sin superposición: los intervalos de dos turnos no cancelados del mismo odontólogo **o** del mismo paciente no pueden cruzarse, aunque empiecen a horas distintas (un turno de `09:00` a `09:45` bloquea uno de 45 minutos a las `08:30` y permite otro a las `09:45`). Responde `409`.
- Toda reserva nueva lleva prestación. `PATIENT` y `ADMIN` reservan solo las activas de reserva directa; `DENTIST` también las que requieren indicación, en su agenda y eligiendo la duración si hay varias. El odontólogo debe estar habilitado ([reglas](business-rules.md#tur-02--crear-o-modificar-una-reserva)).
- Al editar, mover un turno conserva prestación y duración; cambiar de odontólogo exige que esté habilitado. Un turno sin prestación solo permite cambiar el motivo hasta elegir una.
- Con el catálogo vacío no se puede reservar y la pantalla explica qué falta; los turnos existentes siguen vigentes.
- Se valida al crear y al editar (el turno editado no choca consigo mismo), también ante solicitudes simultáneas. Cancelar libera el horario.
- En un turno programado con fecha pasada, en fin de semana o con un horario anterior a estas reglas se puede editar el motivo sin cambiar la fecha, la hora, el odontólogo ni el paciente. No se modifican los datos existentes.
- En un turno en curso solo se puede editar el motivo; mover o reasignar responde `409`. Un turno completado o cancelado no se puede editar (`409`) y su pantalla lo muestra en modo lectura.
- `PATIENT`, `DENTIST` y `ADMIN` pueden consultar los inicios libres de un odontólogo en una fecha (`GET /api/appointments/availability`), indicando la prestación (y la duración si hay varias) o, `ADMIN` y el odontólogo titular, el turno que se quiere mover: grilla de 15 minutos en la que cabe todo el intervalo hasta las `18:00`, sin horarios pasados y descontando los turnos no cancelados del odontólogo y del paciente (el turno que se mueve no cuenta). `PATIENT` queda acotado a su propia agenda (ignora cualquier `patientId`), `DENTIST` queda acotado a su propia matrícula y puede indicar `patientId`, y `ADMIN` puede indicar `dentistId` y opcionalmente `patientId`. No informa motivos ni datos de otras personas. Es informativa y no reserva: la creación del turno vuelve a validar. En `/appointments/add` se elige prestación, profesional, día y horario: el paciente solo entre horarios libres, y `DENTIST`/`ADMIN` ven chips de horarios libres junto al selector manual de hora.
- Un `PATIENT` puede cancelar sus propios turnos (`PATCH /api/appointments/{id}/cancel`) cuando pertenecen al paciente autenticado, están en estado `SCHEDULED` y faltan al menos 60 minutos para su inicio en hora de Buenos Aires (`ClinicClock.now()`). La operación corre bajo bloqueo de fila y `READ_COMMITTED`, pasa el turno a `CANCELLED`, libera de inmediato la disponibilidad del horario para nuevas reservas y evicta el caché del dashboard (`dashboardSnapshot`).
- La portada pide solo el día y lo conserva durante el acceso o registro. El último inicio depende de la duración: `17:30` para 30 minutos y `16:30` para 90. Desde Inicio y «Mis turnos», el paciente puede confirmar la cancelación de un turno propio programado cuando falta al menos una hora. Si falta menos, el turno sigue entre los próximos y la pantalla indica que se comunique con la clínica.
- **Resultado incierto al reservar (`PATIENT`):** si no se sabe si el turno se guardó (error `5xx`, timeout, respuesta perdida o respuesta exitosa sin el comprobante del turno: cuerpo vacío, HTML o sin `id`, fecha, hora, prestación o duración), «Pedir turno» avisa, bloquea «Confirmar turno» —también por teclado o al cambiar de horario— y ofrece «Revisar Mis turnos». No recarga la página ni reintenta solo.
  - El bloqueo dura mientras la pantalla siga abierta, incluso al volver a pulsar «Pedir turno». Al salir, la reserva empieza de cero.
  - Límite: no se conserva tras recargar o cerrar la pestaña, ni comprueba que el paciente haya visto su lista. La API no tiene clave de idempotencia; la regla de superposición (`409`) solo impide repetir el mismo horario o uno cercano.

## 6. Validación de entradas

| Entrada    | Reglas                                                                                  |
| ---------- | --------------------------------------------------------------------------------------- |
| Registro normal | nombre, apellido, email, contraseña ≥ 6, DNI positivo y teléfono (`RegisterRequest.java`). |
| Registro demo | El servidor genera el paciente completo; no se admite cuerpo ni parámetros. |
| Paciente   | nombre y apellido ≥ 2, email válido, DNI positivo, fecha de admisión, dirección válida. Teléfono obligatorio al crear; al editar, vacío conserva el guardado. |
| Teléfono   | dígitos, espacios, `+ - ( )`, de 8 a 15 dígitos y hasta 30 caracteres (`PhoneValidator.java`). |
| Odontólogo | nombre y apellido ≥ 2, email válido, matrícula positiva.                                |
| Dirección  | calle, localidad y provincia no vacías; número positivo.                                |
| Turno      | odontólogo y paciente obligatorios, fecha, hora, prestación al crear, duración (obligatoria si la prestación admite varias) y descripción ≤ 500 caracteres. |

Fuentes: `PatientRequestDTO.java`, `PhoneValidator.java`, `DentistRequestDTO.java:14-29`, `AddressRequestDTO.java:12-25`, `AppointmentRequestDTO.java:13-28`.

## 7. Mapa de pantallas

El idioma de toda la interfaz es **español**.

| Ruta                      | Rol que accede     | Propósito                                                                  |
| ------------------------- | ------------------ | -------------------------------------------------------------------------- |
| `/`                       | Todos              | Landing: presentación, características, accesos de demo.                   |
| `/login`                  | Visitante          | Ingreso con email y contraseña.                                            |
| `/users/register`         | Visitante          | Alta de paciente con teléfono, dirección y confirmación de contraseña.               |
| `/users/change-password`  | Autenticado        | Cambio de contraseña actual o temporal obligatoria (`mustChangePassword`). |
| `/users/logout`           | Autenticado        | Acción POST que borra las cookies y vuelve a `/`.                          |
| `/reception`              | `RECEPTIONIST`, `ADMIN` | Agenda de hoy o de un día futuro, en solo lectura. Inicio de recepción. |
| `/reception/patients`     | `RECEPTIONIST`, `ADMIN` | Buscar por DNI o por nombre y apellido; DNI parcialmente oculto. |
| `/reception/patients/identify` | `RECEPTIONIST`, `ADMIN` | Confirmar identidad con nombre, DNI y correo. |
| `/reception/patients/[id]` | `RECEPTIONIST`, `ADMIN` | Próximos turnos de un paciente identificado en los últimos 30 minutos. |
| `/reception/patients/[id]/book` | `RECEPTIONIST`, `ADMIN` | Reservar para ese paciente entre los tres primeros horarios libres. |
| `/reception/patients/add` | `RECEPTIONIST`, `ADMIN` | Alta con clave temporal mostrada una sola vez. |
| `/receptionists` y `/receptionists/add` | `ADMIN` | Listar, crear cuentas individuales y generar otra clave temporal. |
| `/treatments`             | `ADMIN`            | Prestaciones agrupadas por especialidad (etapa 2B, local). Se llega desde el menú de usuario. |
| `/treatments/add` y `/treatments/edit/[id]` | `ADMIN` | Crear, editar, desactivar y habilitar odontólogos. |
| `/dashboard`              | `ADMIN`            | Métricas, filtros por fecha y odontólogo, 3 gráficos, próximos turnos.     |
| `/patients`               | `ADMIN`, `DENTIST` | Tabla con búsqueda en vivo, alta, edición y borrado.                       |
| `/patients/add`           | `ADMIN`            | Alta de paciente.                                                          |
| `/patients/edit/[id]`     | `ADMIN`, `PATIENT` | Edición con datos precargados.                                             |
| `/dentists`               | `ADMIN`, `DENTIST`, `PATIENT`       | Tabla con filtro, alta, edición y borrado.                                 |
| `/dentists/add`           | `ADMIN`            | Alta de odontólogo.                                                        |
| `/dentists/edit/[id]`     | `ADMIN`, `DENTIST` | Edición con datos precargados.                                             |
| `/appointments`           | `ADMIN`, `DENTIST`, `PATIENT`       | Turnos con prestación, rango horario, estado, búsqueda y acciones. |
| `/appointments/add`       | `ADMIN`, `DENTIST`, `PATIENT`       | Prestación → profesional → día → horario libre para esa duración. |
| `/appointments/edit/[id]` | `ADMIN`, `DENTIST` | Mover, reasignar o cambiar la prestación de un turno existente. |

Navegación: la barra superior cambia según el rol; «Dashboard» solo aparece para `ADMIN` (`+layout.svelte:30-170`).

## 8. Métricas del dashboard

Tarjetas: turnos de hoy (con desglose de activos y cancelados), turnos totales, odontólogos y pacientes. Gráficos (barras horizontales HTML/CSS accesibles con tablas semánticas ocultas, sin `uPlot`): carga de los próximos 7 días hábiles, desglose por odontólogo y desglose por estado. Filtros: rango de fechas y odontólogo. Lista de próximos turnos con cambio rápido de estado y alertas de conflicto cuando un odontólogo ya tiene un turno `En curso` (`dashboard/+page.svelte`, datos desde `GET /api/dashboard/snapshot`).

## Brechas conocidas

Hallazgos verificados y estado de remediación en el plan de evolución:

| #   | Brecha                                                                                                                                                                                                                                        | Estado                | Evidencia / Solución                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| G1  | La landing muestra credenciales de demo que no funcionan: admin con `Admin123!` (el seed usa `admin123`) y usuarios dentista y paciente que el seed no crea.                                                                                  | **Resuelta** (Fase 3) | Alineadas con `DataInitializer.java`: `admin@dentalclinic.com`, `maria.gonzalez@dentalclinic.com`, `juan.perez@email.com`. |
| G2  | Un `PATIENT` que abre `/appointments/add` provoca un error 500: la página llama a `GET /api/patients`, reservado a `ADMIN` y `DENTIST`. El backend sí permite a un paciente crear turnos.                                                     | **Resuelta** (Fase 3) | El loader omite llamar a `/api/patients` para `PATIENT` y la vista auto-asigna su ID.                                      |
| G3  | Los listados no condicionan por rol los botones «Agregar Paciente», «Agregar Odontólogo» ni «Eliminar»: quien no tiene el permiso (por ejemplo `DENTIST` en pacientes, o `DENTIST` y `PATIENT` al eliminar turnos) los ve y termina en `403`. | **Resuelta** (Fase 3) | Botones condicionados por `data.user?.role === 'ADMIN'` en `/patients`, `/dentists` y `/appointments`.                     |
| G4  | Un `PATIENT` no puede ver el detalle de un turno ni editarlo (`GET`/`PUT` por id son solo `ADMIN` y `DENTIST`), pero la navegación le ofrece «Listar citas» con enlaces de edición.                                                           | **Resuelta** (Fase 3) | Ocultos botones de edición y eliminación para pacientes en `/appointments`.                                                |
| G5  | Las especialidades existen en la API y el modelo, pero ninguna pantalla las gestiona ni las muestra.                                                                                                                                          | **Resuelta**          | Listadas en `/dentists` y gestionadas por `ADMIN` en `/dentists/edit/[id]` vía `SpecialtyController`.                      |
| G6  | La API usa `camelCase` al recibir turnos (`patientId`) y `snake_case` al responder (`patient_id`).                                                                                                                                            | **Resuelta** (Fase 4) | `AppointmentDTO` expone únicamente `patientId` y `dentistId` en `camelCase`.                                               |
| G7  | Enlace de edición solo con ícono, sin nombre accesible, en próximos turnos del dashboard.                                                                                                                                                     | **Resuelta** (Fase 3) | Añadido `aria-label="Editar turno de {appointment.patientName}"`, logrando 0 warnings en `svelte-check`.                   |

## Decisiones de producto

- [Paciente: decisiones aprobadas, todavía no implementadas](business-rules.md#paciente--decisiones-aprobadas-pendientes-de-implementación): consulta pública con selección sin reserva, detalle propio, y reprogramación con el mismo profesional hasta una hora antes. El plazo de una hora ya se aplica a la cancelación. Se admitirá reservar dentro de la última hora con aviso previo.
- [Odontólogo: decisiones aprobadas, todavía no implementadas](business-rules.md#odontólogo--decisiones-aprobadas-pendientes-de-implementación): jornada propia, ausencias con intervención administrativa, correcciones justificadas y directorio acotado.
- [Administración y reglas compartidas](business-rules.md#administración-y-reglas-compartidas--aprobadas-pendientes-de-implementación): excepciones de última hora, reasignación aceptada, cierres y límites de atención. Aprobadas, no implementadas.
- [Demo](business-rules.md#demo--implementación-local-de-e1): cuenta ficticia completa y motivos de ejemplo sin texto libre. Implementación local de E1, sin despliegue confirmado. El registro normal conserva sus requisitos.
- [Recepción y llegada del paciente](business-rules.md#recepción-y-llegada-del-paciente) — etapas 1 y 2A implementadas localmente: cuentas individuales y búsqueda, identificación y alta de pacientes. También la agenda y el alta de reservas (2D). Reprogramar y cancelar corresponden al resto de la etapa 2; llegadas y cuenta demo, a la etapa 3. No hay despliegue confirmado.
- [Prestaciones y duraciones](business-rules.md#prestaciones-y-duraciones--implementado-localmente-etapa-2b) — etapa 2B implementada localmente (catálogo, reservas y agenda), sin despliegue confirmado. [Indicaciones](business-rules.md#indicaciones--decisiones-aprobadas-pendientes-de-implementación) y [avisos](business-rules.md#avisos-al-paciente--aprobados-pendientes-de-implementación): próximos turnos indicados y correos simulados. Aprobados, no implementados.
- [Historial de operaciones](business-rules.md#historial-de-operaciones) — registro de cambios de turnos implementado localmente (inicio de 2D), sin consulta por rol ni despliegue confirmado.
- [Imágenes de perfil](business-rules.md#imágenes-de-perfil) — aprobado, no implementado. Galería opcional para pacientes, retratos individuales para odontólogos e ilustraciones por función para recepción y administración. Sin carga de archivos en la primera versión.
- Ver también las [decisiones de producto pendientes](business-rules.md#decisiones-de-producto-pendientes).
