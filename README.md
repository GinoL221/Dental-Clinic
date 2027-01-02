# Clínica Dental — Sistema de gestión

Aplicación full-stack para la gestión de una clínica dental. Incluye autenticación con roles (ADMIN / DENTIST / PATIENT), CRUD de dentistas y pacientes, gestión de citas con estados, y seguridad endurecida (XSS, IDOR, JWT en cookie httpOnly). El frontend es una SvelteKit app desacoplada que consume la API REST de Spring Boot.

## Demo en vivo

Disponible en **[dental-clinic.ginolencina.com.ar](https://dental-clinic.ginolencina.com.ar)** (desplegada con Docker Compose y Caddy sobre HTTPS; ver [`deploy/vps/README.md`](deploy/vps/README.md)).

| Rol       | Email                             | Contraseña | Alcance principal                        |
| --------- | --------------------------------- | ---------- | ---------------------------------------- |
| `ADMIN`   | `admin@dentalclinic.com`          | `admin123` | Operación completa y dashboard analítico |
| `DENTIST` | `maria.gonzalez@dentalclinic.com` | `maria123` | Agenda propia, turnos y perfil propio    |
| `PATIENT` | `juan.perez@email.com`            | `juan123`  | Reserva y consulta de sus propios turnos |

> En modo demo (`APP_DEMO_ENABLED=true`), `DemoModePolicy` protege estas tres cuentas compartidas contra cambio de contraseña, eliminación y revocación compartida de sesión al cerrar sesión. Con `APP_DEMO_RESET_ENABLED=true`, `DemoResetService`/`DemoResetScheduler` restablecen el dataset de demostración automáticamente cada día.

## Stack

| Capa          | Tecnologías                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend       | Java 21, Spring Boot 4.1, Spring Security (JWT), Spring Data JPA (Hibernate)                                                                                                            |
| Frontend      | SvelteKit 3 + Svelte 5 + Vite 8 (`adapter-node`), JSDoc + `checkJs`                                                                                                                     |
| Base de datos | MySQL + Flyway (`V1`–`V5` en producción), H2 en memoria (dev, tests, e2e)                                                                                                               |
| Build & test  | Maven + JUnit 5 + MockMvc + Error Prone/NullAway/Checkstyle/JaCoCo (backend), Vitest + Playwright (frontend)                                                                            |
| Despliegue    | Docker Compose + Caddy (HTTPS) en VPS, backups diarios `.sql.gz` (`0600`) en VPS (copias offsite gestionadas externamente)                                                              |
| CI            | GitHub Actions — Spotless + `mvnw verify`, `npm audit --audit-level=high`, Prettier/ESLint/checks/Vitest, Docker builds, E2E full-stack (Chromium, Firefox, Mobile WebKit) y Gitleaks   |

## Quick path

1. Configurar variables de entorno del backend y arrancarlo.
2. Instalar dependencias del frontend y levantar el servidor de desarrollo.
3. Verificar que ambos servicios responden.

```bash
# 1. Backend (http://localhost:8080)
cp backend/.env.example backend/.env
# Editar backend/.env con tus credenciales de DB y JWT_SECRET
cd backend
./mvnw spring-boot:run

# 2. Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

El frontend llama al backend server-side (`apiFetch` en `src/lib/api.js`) usando la variable `BACKEND_URL` (por defecto `http://localhost:8080`) — no hay proxy de Vite configurado.

**Documentación de la API:** en desarrollo, springdoc expone Swagger UI en `http://localhost:8080/api/swagger-ui/index.html` y el documento OpenAPI en `http://localhost:8080/api/v3/api-docs` (deshabilitados en `prod`). El contrato versionado está en [`docs/openapi.json`](docs/openapi.json). Las respuestas de error comparten el contrato `ErrorResponse` — ver [`docs/api-errors.md`](docs/api-errors.md).

El CORS del backend (`CorsConfig.java`) es configurable vía la variable de entorno opcional `CORS_ALLOWED_ORIGINS` (orígenes separados por coma), con default `http://localhost:5173`. En la práctica no es una ruta de ataque real hoy: el browser nunca llama al backend directamente (ver `CONEXION.md`), pero queda listo para el día que haya un consumidor browser directo o un dominio de despliegue distinto.

## Tests, type-check y build

| Comando                                     | Qué hace                                                                                                                                                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cd backend && ./mvnw test`                 | Tests backend — JUnit + MockMvc (H2 en memoria, no requiere DB)                                                                                                                                                                        |
| `cd frontend && npm run test`               | Tests unitarios/componentes frontend (Vitest)                                                                                                                                                                                          |
| `cd frontend && npm run test:watch`         | Vitest en modo watch                                                                                                                                                                                                                   |
| `cd frontend && npm run test:e2e`           | Tests E2E contra un backend **mockeado** (`tests/mock-backend.js`) — feedback rápido, no prueba el backend real                                                                                                                        |
| `cd frontend && npm run test:e2e:process`   | Tests unitarios (`node:test`) del runner de orquestación full-stack — no levanta servicios reales                                                                                                                                      |
| `cd frontend && npm run test:e2e:fullstack` | E2E full-stack real: levanta Spring Boot (perfil `e2e`, H2 descartable) + SvelteKit preview + Chromium. Requiere `JWT_SECRET`, `E2E_ADMIN_EMAIL`/`PASSWORD`, `E2E_NON_ADMIN_EMAIL`/`PASSWORD` en el entorno (ver `frontend/README.md`) |
| `cd frontend && npm run check`              | Type-check de Svelte + JSDoc (`svelte-check`)                                                                                                                                                                                          |
| `cd frontend && npm run typecheck`          | Type-check JS vía `tsc -p jsconfig.json --noEmit`                                                                                                                                                                                      |
| `cd frontend && npm run build`              | Build de producción del frontend vía Vite                                                                                                                                                                                              |

## Endpoints principales

### Autenticación

| Método | Endpoint                    | Descripción                                                                                               |
| ------ | --------------------------- | --------------------------------------------------------------------------------------------------------- |
| POST   | `/api/auth/register`        | Registrar paciente en modo normal (solo rol `PATIENT`)                                                      |
| GET    | `/api/auth/demo-config`     | Consultar modo de demostración, reset efectivo y opciones de motivo                                         |
| POST   | `/api/auth/register/demo`   | Crear un paciente ficticio en demo, sin cuerpo ni parámetros; devuelve sesión y credenciales una sola vez |
| POST   | `/api/auth/login`           | Login — devuelve `{ token, role, ... }` en JSON; el servidor SvelteKit guarda el JWT en cookie `httpOnly` |
| GET    | `/api/auth/me`              | Devuelve el perfil de la sesión autenticada (`SessionProfileResponse`)                                    |
| POST   | `/api/auth/change-password` | Cambia la contraseña del usuario autenticado e incrementa `tokenVersion`                                  |
| POST   | `/api/auth/logout`          | Revoca los JWT previos incrementando `tokenVersion` (omitido para cuentas demo compartidas)               |
| GET    | `/api/auth/check-email`     | Verifica disponibilidad de email (`ADMIN`, con rate limiting)                                             |

El cierre de sesión del frontend (`POST /users/logout` en `frontend/src/routes/users/logout/+page.server.js`) llama a `POST /api/auth/logout` en el backend (salvo cuentas demo protegidas por `DemoModePolicy`, donde se evita invalidar la sesión de otros evaluadores) y limpia las cookies `authToken`, `userRole` y `userEmail` antes de redirigir a `/`.

### Pacientes

| Método | Endpoint             |
| ------ | -------------------- |
| GET    | `/api/patients`      |
| GET    | `/api/patients/{id}` |
| POST   | `/api/patients`      |
| PUT    | `/api/patients/{id}` |
| DELETE | `/api/patients/{id}` |

### Dentistas

| Método | Endpoint             |
| ------ | -------------------- |
| GET    | `/api/dentists`      |
| GET    | `/api/dentists/{id}` |
| POST   | `/api/dentists`      |
| PUT    | `/api/dentists/{id}` |
| DELETE | `/api/dentists/{id}` |

### Citas

| Método | Endpoint                        | Descripción                                                     |
| ------ | ------------------------------- | --------------------------------------------------------------- |
| GET    | `/api/appointments`             | Lista turnos (acotados al rol autenticado)                      |
| GET    | `/api/appointments/search`      | Búsqueda paginada (`size` acotado a `1..100`) con filtros       |
| GET    | `/api/appointments/{id}`        | Obtiene un turno por ID                                         |
| POST   | `/api/appointments`             | Crea un nuevo turno con validación de horario y colisión        |
| PUT    | `/api/appointments/{id}`        | Actualiza un turno existente                                    |
| PATCH  | `/api/appointments/{id}/status` | Transición validada de estado del turno                         |
| DELETE | `/api/appointments/{id}`        | Elimina un turno (`ADMIN`)                                      |

### Especialidades, Dashboard y Salud

| Método | Endpoint                                                          | Descripción                                               |
| ------ | ----------------------------------------------------------------- | --------------------------------------------------------- |
| GET    | `/api/specialties` / `/api/specialties/{id}`                      | Consulta especialidades (`ADMIN`, `DENTIST`)              |
| POST   | `/api/specialties`                                                | Crea una especialidad (`ADMIN`)                           |
| PUT    | `/api/specialties/{id}` / DELETE `/api/specialties/{id}`          | Actualiza o elimina una especialidad (`ADMIN`)            |
| GET    | `/api/specialties/dentists/{dentistId}/specialties`               | Lista las especialidades asignadas a un odontólogo        |
| POST   | `/api/specialties/dentists/{dentistId}/specialties/{specialtyId}` | Asigna una especialidad a un odontólogo (`ADMIN`)         |
| DELETE | `/api/specialties/dentists/{dentistId}/specialties/{specialtyId}` | Quita una especialidad de un odontólogo (`ADMIN`)         |
| GET    | `/api/dashboard/snapshot`                                         | Snapshot agregado de métricas y gráficos (`ADMIN`)        |
| GET    | `/api/actuator/health`                                            | Healthcheck del backend (público)                         |

Para detalles de payloads y respuestas, ver Swagger UI en dev (`/api/swagger-ui/index.html`), los controladores en `backend/src/main/java/com/dh/dentalClinicMVC/controller`, y el contrato de errores en [`docs/api-errors.md`](docs/api-errors.md).

## Arquitectura

- **Backend:** controllers → services → repositories. Validaciones y lógica de negocio centralizadas en servicios. Manejo de excepciones con `GlobalExceptionHandler`, `RestAccessDeniedHandler`, `StalePrincipalEntryPoint` y `AuthRateLimitFilter` — todas las respuestas de error usan el mismo cuerpo `ErrorResponse` (contrato documentado en [`docs/api-errors.md`](docs/api-errors.md)).
- **Frontend:** SvelteKit app desacoplada — rutas en `src/routes`, carga de datos server-side en `+page.server.js` (loaders/actions), sesión resuelta en `hooks.server.js` vía `GET /api/auth/me` hacia `event.locals.user` (perfil público) y `event.locals.authToken` (JWT, server-only), con timeouts acotados y degradación recuperable `503` (preservando cookies ante caídas del backend) en `src/lib/api.js` y `src/lib/sessionGuard.js`.
- **Autenticación:** el backend devuelve `{ token, role, ... }` (`AuthenticationResponse`) en `POST /api/auth/login`; el servidor BFF de SvelteKit guarda `authToken`, `userRole` y `userEmail` en cookies `httpOnly` (`sameSite: 'lax'`, `secure` bajo HTTPS, `maxAge: 36000` / 10 h), leídas server-side en `hooks.server.js`. Sin tokens en `localStorage`.

## Seguridad

- En los endpoints cubiertos de pacientes, dentistas (incluyendo búsqueda por ID y por matrícula) y citas, el backend aplica controles de rol y pertenencia basados en el principal autenticado (no en campos del body); esta cobertura no implica que todos los posibles casos de IDOR o escalación de privilegios estén cerrados.
- `AuthRateLimitFilter` aplica rate limiting por IP (o por IP de cliente autenticada vía `X-BFF-Auth`/`X-Client-IP`) sobre rutas normalizadas de `/auth/login`, `/auth/register`, `/auth/register/demo`, `/auth/change-password` y `/auth/check-email`.
- La búsqueda e identificación de pacientes desde recepción tienen un límite por cuenta (100 por hora; `app.rate-limit.reception-patients.*` en `application.properties`).
- Renderizado seguro en Svelte (escape por defecto sin `{@html}` sobre datos de usuario) y cabeceras de seguridad HTTP aplicadas desde `hooks.server.js` (incluyendo CSP, `X-Frame-Options` y `X-Content-Type-Options`).
- JWT fuera de `localStorage` — viaja en cookie `httpOnly` emitida por el servidor SvelteKit tras `POST /api/auth/login`, nunca serializado en `event.locals.user`/PageData, y solo reenviado server-side vía `event.locals.authToken` tras `GET /api/auth/me` en `hooks.server.js` (que además impone el flujo `mustChangePassword` y sanitiza `redirectTo`).
- El `DataInitializer` solo está disponible en el perfil local `dev`; no se ejecuta con `prod`. En producción (`SPRING_PROFILES_ACTIVE=prod`), la carga inicial de datos de demostración es opt-in mediante `DemoModeInitializer` cuando `APP_DEMO_ENABLED=true` (deshabilitada por defecto, con las cuentas demo protegidas por `DemoModePolicy` y reset diario opt-in mediante `DemoResetService`/`DemoResetScheduler` cuando `APP_DEMO_RESET_ENABLED=true`); la provisión de cuentas administrativas reales está fuera de este flujo.

## Capturas

| Vista                                | Captura                                                         |
| ------------------------------------ | --------------------------------------------------------------- |
| Landing compacta y credenciales demo | ![Landing page](tools/screenshots/01_landing_page.png)          |
| Dashboard operativo (`ADMIN`)        | ![Dashboard](tools/screenshots/04_dashboard.png)                |
| Listado de pacientes                 | ![Listado de pacientes](tools/screenshots/06_patients_list.png) |
| Vista móvil                          | ![Vista móvil](tools/screenshots/08_mobile_home.png)            |

## Hook pre-commit (opt-in)

Para instalar el hook localmente, desde la raíz del repositorio ejecutá `npm --prefix tools run install-pre-commit`. La instalación no reemplaza hooks existentes ni cambia `core.hooksPath`; si encuentra un conflicto, aborta. El hook corre `npm test`, `npm run check` y `npm run typecheck` en `frontend/`, en ese orden y frenando ante el primer error. Para no instalarlo, no ejecutes el comando.

## Contribuir

1. Crear una rama con prefijo `feat/`, `fix/`, `refactor/`, etc.
2. Correr `npm run check`, `npm run typecheck` y `npm run build` en `frontend/`, y los tests locales de ambos módulos antes de abrir PR.
3. Abrir PR hacia `main` con descripción clara.

## Licencia

Distribuido bajo la licencia [MIT](LICENSE).

## Contacto

Gino Lencina — [GinoL221/Dental-Clinic](https://github.com/GinoL221/Dental-Clinic)
