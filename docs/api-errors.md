# Contrato de errores de la API

Todas las respuestas de error del backend (Spring Boot, bajo `/api`) comparten un único cuerpo JSON: `ErrorResponse` (`backend/src/main/java/com/dh/dentalClinicMVC/exception/ErrorResponse.java`). La misma forma se aplica desde cinco capas: `GlobalExceptionHandler` (excepciones de la capa MVC, incluye `@PreAuthorize` denegado a nivel método), `RestAccessDeniedHandler` (denegación a nivel regla de URL en `SecurityConfiguration`), `StalePrincipalEntryPoint` (401 para rutas protegidas sin sesión válida) `AuthRateLimitFilter` (429 por exceso de intentos en auth) y `ReceptionPatientRateLimitInterceptor` (429 en la búsqueda e identificación de recepción).

## Forma del cuerpo

```json
{
  "error": "Recurso duplicado",
  "message": "El email ya está registrado",
  "path": "/api/patients",
  "status": 409,
  "timestamp": "2026-11-12T15:30:00.123456"
}
```

| Campo         | Tipo                | Siempre presente | Descripción                                                                             |
| ------------- | ------------------- | ---------------- | --------------------------------------------------------------------------------------- |
| `error`       | string              | sí               | Categoría del error (ej. `Datos inválidos`, `Acceso denegado`).                         |
| `message`     | string              | sí               | Mensaje legible; `apiFetch` (`frontend/src/lib/api.js`) lo extrae en respuestas JSON.   |
| `path`        | string              | sí               | Ruta solicitada.                                                                        |
| `status`      | int                 | sí               | Código HTTP, redundante con el status de la respuesta.                                  |
| `timestamp`   | string (date-time)  | sí               | Momento del error.                                                                      |
| `fieldErrors` | map campo → mensaje | no               | Validación (`400`) o aviso pendiente en recepción (`409`, `lateNoticeGiven`). |

Reglas de compatibilidad: el frontend consume `message` (para mensajes de dominio `4xx` tras sanitizar errores de transporte/5xx) y `fieldErrors` (para errores de validación `400` y el aviso de última hora `409` en recepción); agregar campos nuevos es seguro, mientras que cambiar `error`/`message` exige revisar los textos esperados en `+page.server.js` y tests.

## Códigos HTTP y cuándo se usan

| Código | Cuándo                                                                                                                                                                     | Ejemplos de `error`                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `400`  | Validación `@Valid` fallida, JSON malformado, tipo de path variable incorrecto, argumentos inválidos, violación de integridad **no** de unicidad.                          | `Datos inválidos`, `Cuerpo de solicitud inválido`, `Error de integridad de datos`                   |
| `401`  | Sin token, token inválido/expirado, principal sin fila de respaldo (stale principal), credenciales incorrectas (login).                                                    | `No autenticado`, `Credenciales inválidas`                                                          |
| `403`  | Rol insuficiente (URL o `@PreAuthorize`) o intento de acceso a un recurso ajeno (IDOR bloqueado).                                                                          | `Acceso denegado`                                                                                   |
| `404`  | Ruta inexistente o recurso no encontrado.                                                                                                                                  | `Recurso no encontrado`                                                                             |
| `409`  | **Todo recurso duplicado** (email, DNI, matrícula, especialidad, asignación), recurso en uso al borrar (`ResourceInUseException`), cuentas demo protegidas y conflictos de negocio (turno superpuesto, transición de estado inválida). | `Recurso duplicado`, `Recurso en uso`, `Cuenta demo protegida`, `Transición de estado inválida`     |
| `429`  | Rate limit excedido por IP en `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/register/demo` o `POST /api/auth/change-password`; por cuenta en `POST /api/reception/patients/search` e `identify` (incluye header `Retry-After`). | `Demasiadas solicitudes`                                                                            |
| `500`  | Error no manejado; el cuerpo no incluye stacktrace ni detalles internos.                                                                                                   | `Error interno del servidor`                                                                        |

### Edición de turnos

| Solicitud | Resultado |
| --- | --- |
| `POST /api/appointments` o `PUT /api/appointments/{id}` con un inicio nuevo fuera de la grilla de 15 minutos | `400`: `Los turnos empiezan cada 15 minutos, por ejemplo 10:00 o 10:15`. |
| `PUT` que cambia odontólogo o paciente conservando un inicio histórico fuera de la grilla | `400`. |
| `PUT` sobre un turno completado o cancelado, aunque no cambie nada | `409`. |
| `PUT` que cambia fecha, hora, odontólogo o paciente de un turno en curso | `409`. |
| `PUT` que solo cambia el motivo de un turno programado con fecha pasada o en fin de semana | `200`. |

Al crear es obligatorio `treatmentId`; si la prestación tiene una sola duración, `durationMinutes` puede omitirse. Un turno sin prestación solo permite editar el motivo hasta elegir una. Al mover se conservan nombre y duración registrados, salvo que se elija otra prestación o duración. El odontólogo reasignado debe estar habilitado. Ningún rechazo modifica el turno.

### Registro y motivos de turno en demo

`GET /api/auth/demo-config` es público. Devuelve `demoMode`, `demoResetEnabled` y `appointmentReasons`. En modo normal ambos indicadores son falsos y la lista está vacía. El reset exige el programador activo, no solo el indicador de demo.

| Solicitud | Resultado |
| --- | --- |
| `POST /api/auth/register/demo` sin cuerpo ni parámetros, en demo | `200`, `Cache-Control: no-store`. Devuelve `token`, `role` (`PATIENT`), `email` y `password` generados al crear la cuenta. El BFF guarda el JWT en cookie httpOnly; no debe incluirlo en los datos de la página. |
| Misma ruta en modo normal | `404`. No se crea la cuenta. |
| Misma ruta con datos en demo (incluso `{}`) | `400`. Enviar una solicitud sin cuerpo. |
| `POST /api/auth/register` en demo | `400`. El alta pública con datos del visitante solo está disponible en modo normal. |
| Límite de solicitudes de registro excedido | `429` y `Retry-After`. No reintentar automáticamente. |
| `POST /api/appointments` o `PUT /api/appointments/{id}` con motivo nuevo fuera del catálogo en demo | `400`. Se admite vacío, una opción exacta de `appointmentReasons` o, solo al editar, el motivo anterior sin cambios. |

El alta administrativa no usa este registro público. Ante un resultado incierto no se puede recuperar la contraseña desde el perfil ni asegurar que la cuenta no se haya creado.

### Caso especial: duplicados y `DataIntegrityViolationException`

El check de duplicado ocurre primero en la capa de servicio (`DuplicateResourceException` → 409). Si la solicitud se cuela hasta la constraint de base de datos, `GlobalExceptionHandler` clasifica el mensaje de la DB: violaciones de unicidad (`uk_appointment_active_dentist_slot`, `uk_user_email`, `uk_patient_card_identity`, `uk_dentist_registration_number` o palabras clave `unique`/`duplicate`) también devuelven **409** con el mismo texto que la capa de servicio; el resto de las violaciones de integridad devuelven **400**, salvo la carrera entre una prestación y el borrado de su especialidad, que devuelve **409** (ver catálogo de prestaciones).

### Caso especial: teléfono del paciente

`patients.phone` admite dígitos, espacios, `+`, `-`, `(` y `)`, con 8 a 15 dígitos y hasta 30 caracteres; se guarda como se escribió, sin espacios al inicio ni al final. Un rechazo responde **400** (`Datos inválidos`) con `fieldErrors.phone: "Ingresá un teléfono válido, con código de área"` y no guarda nada.

| Solicitud | `phone` |
| --- | --- |
| `POST /api/patients` y `POST /api/auth/register` | Obligatorio. Ausente, vacío o mal formado responde `400`. |
| `PUT /api/patients/{id}` (`ADMIN` o el propio paciente) | Ausente o vacío conserva el guardado; si viene, se valida. |
| `POST /api/auth/register/demo` | No recibe datos; el servidor guarda un teléfono ficticio. |

Las respuestas de paciente incluyen `phone` solo si está cargado (las fichas anteriores pueden no tenerlo) y solo para `ADMIN` y el propio paciente. `DENTIST` no lo recibe.

### Caso especial: pacientes desde recepción

Tres `POST` bajo `/api/reception/patients`, solo para `RECEPTIONIST` y `ADMIN`. Los datos viajan en el cuerpo, nunca en la URL, y las respuestas exitosas llevan `Cache-Control: no-store`. Los espacios sobrantes de nombres y correo se descartan.

| Solicitud | Cuerpo | Éxito |
| --- | --- | --- |
| `POST /api/reception/patients/search` | `{"cardIdentity"}` **o** `{"firstName","lastName"}` (2 caracteres o más cada uno) | `200` `{"results":[{"id","firstName","lastName","maskedCardIdentity","phoneMissing"}],"hasMore"}` |
| `POST /api/reception/patients/identify` | `{"firstName","lastName","cardIdentity","email"}` | `200` `{"id","firstName","lastName","maskedCardIdentity","phone"}` (`phone` puede ser `null`) |
| `POST /api/reception/patients` | `{"firstName","lastName","cardIdentity","email","phone","address"?}` (nombre y apellido con 2 letras o más; el correo se guarda en minúsculas) | `201` `{"id","firstName","lastName","email","maskedCardIdentity","temporaryPassword"}` |

- **Búsqueda:** el nombre y el apellido coinciden por prefijo, sin distinguir mayúsculas; `%` y `_` son texto literal. En MySQL tampoco distingue acentos (por la collation); en H2, sí. Hasta 10 resultados ordenados por apellido, nombre e id; `hasMore` indica que hay más.
- **DNI oculto:** `maskedCardIdentity` muestra los últimos 4 dígitos (`****5678`). Un DNI de 4 dígitos o menos se oculta completo.
- **Identificación:** el DNI y el correo (sin distinguir mayúsculas) deben ser del mismo paciente; nombre y apellido se comparan sin mayúsculas, acentos ni espacios sobrantes. Puede omitirse un segundo nombre, no el primero ni parte del apellido.
- **Alta:** `address` es `{"street","number","location","province"}`. El servidor fija rol, fecha de ingreso (reloj de la clínica) y contraseña temporal con cambio obligatorio; `id`, `role`, `password` o `admissionDate` enviados por el cliente se ignoran. La contraseña se devuelve una sola vez.

| Código | Cuándo |
| ------ | ------ |
| `400` | Búsqueda sin DNI ni nombre y apellido completos, o que mezcla ambos modos (`Argumento inválido`); datos inválidos (`Datos inválidos`, con `fieldErrors`). |
| `401` / `403` | Sin sesión / otro rol o cambio de contraseña pendiente. |
| `404` | Solo en `identify`: cualquier dato que no coincida, incluido un DNI inexistente, con el mismo cuerpo (`No pudimos confirmar la identidad con esos datos`). |
| `429` | `search` e `identify` comparten 100 solicitudes por hora y por cuenta, sea cual sea el resultado. `Retry-After` indica los segundos; no reintentar antes. |
| `409` | Solo en el alta: DNI o correo ya usados por cualquier cuenta, también en solicitudes simultáneas. `No se puede completar el alta con estos datos. Derivá a administración`, sin decir cuál. No se guarda nada. |

En cualquier ruta, ante un cuerpo ilegible se registra la ruta y el tipo de error, no el valor rechazado.

**Clave temporal perdida** (por ejemplo, se cortó la respuesta del alta):

1. Recepción busca el DNI para confirmar que la ficha existe. No repetir el alta: respondería `409`.
2. Administración solicita `POST /api/patients/{id}/temporary-password`, sin cuerpo. Responde `200` y `Cache-Control: no-store` con `id`, `firstName`, `lastName`, `email` y `temporaryPassword`. La clave se muestra una sola vez, exige cambio y revoca la anterior y las sesiones previas. No registrar ni compartir la respuesta fuera de un canal seguro.

Solo `ADMIN` puede hacerlo: sin sesión `401`, rol insuficiente o cuenta demo protegida `403`, paciente inexistente o cuenta de otro tipo `404`, y escritura concurrente obsoleta `409`. Ante respuesta perdida no se conoce el resultado: generar otra clave, sin reintentar automáticamente. El `PUT` administrativo sigue admitiendo una contraseña elegida y conserva `mustChangePassword`; el autorreseteo sigue pasando por `/auth/change-password`.

Un `PUT` de paciente que leyó una versión anterior a la rotación responde `409`; un paciente cuya sesión quedó obsoleta durante su propio `PUT` responde `401`. Ninguno debe restaurar credenciales anteriores.

### Caso especial: agenda desde recepción

Dos `GET` de solo lectura para `RECEPTIONIST` y `ADMIN`, con `Cache-Control: no-store`.

| Endpoint | Éxito | Rechazos propios |
| --- | --- | --- |
| `GET /api/reception/agenda?date=AAAA-MM-DD` (sin fecha, hoy) | `200` `{"date","appointments":[{"id","time","durationMinutes","treatmentName","status","dentistFirstName","dentistLastName","patientFirstName","patientLastName"}]}`, sin turnos cancelados | `400` si la fecha es inválida o anterior a hoy |
| `GET /api/reception/patients/{id}/appointments` | `200` `{"firstName","lastName","maskedCardIdentity","identifiedUntil","secondsLeft","appointments":[{"id","date","time","durationMinutes","treatmentName","dentistFirstName","dentistLastName"}]}` | `403` `Identidad sin confirmar` si esa cuenta no identificó al paciente en los últimos 30 minutos, o si no existe |

Para reservar, los mismos roles usan estas rutas. Las dos de un paciente responden el mismo `403` sin identidad vigente.

| Endpoint | Éxito | Rechazos propios |
| --- | --- | --- |
| `GET /api/reception/treatments` | `200` `[{"id","name","specialty":{"id","name"},"durationMinutes","dentists":[{"id","firstName","lastName"}]}]`: activas, de reserva directa, con una sola duración y algún profesional | — |
| `GET /api/reception/patients/{id}/slots?treatmentId=&dentistId=&from=&after=&afterDate=&period=` (solo `treatmentId` es obligatorio; `period` es `MORNING` o `AFTERNOON`; `after=HH:mm` omite los inicios hasta esa hora de `afterDate` (por defecto `from`); al continuar se conserva `from` y el límite inclusivo de 30 días. `afterDate` requiere `after` y una fecha dentro de ese período) | `200` `{"durationMinutes","searchedUntil","options":[{"date","time","lateNotice","dentists"}]}`, hasta tres inicios | `400` sin prestación, fecha pasada o valor inválido; `409` si recepción no puede reservar la prestación |
| `POST /api/reception/patients/{id}/appointments` con `{"treatmentId","dentistId","date","time","channel","lateNoticeGiven"?}` (`channel` es `PHONE` o `COUNTER`) | `201` `{"id"}` | `400` datos inválidos, prestación con varias duraciones (`Elegí una duración para la prestación.`; recepción no puede elegirla) o inicio ya pasado al confirmar (`La hora seleccionada ya pasó`); `404` profesional o prestación inexistente; `409` horario ocupado o prestación no disponible; `409` con `fieldErrors.lateNoticeGiven` si faltan menos de 60 minutos y no se confirmó el aviso |

### Caso especial: turnos superpuestos

Implementado localmente, sin desplegar: `POST /api/appointments` y `PUT /api/appointments/{id}` responden **409** (`Recurso duplicado`) cuando el intervalo solicitado se superpone con otro turno no cancelado. El mensaje indica solo el participante, nunca datos del turno en conflicto: `El odontólogo ya tiene un turno en esa fecha y hora` o `El paciente ya tiene un turno en ese horario`. El turno completo debe caber entre las 08:00 y las 18:00.

Las escrituras simultáneas se serializan con bloqueos de fila, porque la constraint única solo cubre inicios idénticos.

### Caso especial: catálogo de prestaciones

Implementado localmente, sin desplegar. `GET` y `POST /api/treatments`, `PUT /api/treatments/{id}`, y `PUT` y `DELETE /api/treatments/{id}/dentists/{dentistId}` son solo de `ADMIN` (`401` sin sesión, `403` otro rol). El alta responde `201`; habilitar y deshabilitar responden `204` aunque no cambien nada. No hay borrado de prestaciones.

| Estado | Situación y mensaje |
| --- | --- |
| `400` | `El nombre de la prestación no puede estar vacío`, `El nombre de la prestación admite hasta 100 caracteres`, `La especialidad es obligatoria`, `Indicá al menos una duración`, `Indicá si admite reserva directa`, `Indicá si la prestación está activa`, `La especialidad de una prestación no se puede cambiar` (al editar, si se envía `specialtyId`, incluso `null`; no se guarda ningún cambio) (con el prefijo `campo: ` y `fieldErrors`); `Las duraciones permitidas son 30, 45, 60 y 90 minutos`, `No repitas duraciones`, `Una prestación con reserva directa admite una sola duración`. |
| `404` | `Prestación no encontrada con id: {id}`, `Dentista no encontrado con id: {id}`, `Especialidad no encontrada con id: {id}`. |
| `409` | Nombre repetido en la especialidad, sin distinguir mayúsculas, acentos (en MySQL) ni espacios de más: `Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá la existente, aunque esté desactivada`. |
| `409` | Habilitar sin la especialidad: `El odontólogo no tiene la especialidad de esta prestación. Asignásela antes de habilitarlo`. |
| `409` | `DELETE /api/specialties/dentists/{dentistId}/specialties/{specialtyId}` con prestaciones habilitadas: `El odontólogo tiene prestaciones habilitadas de esta especialidad. Deshabilitalas antes de quitársela`. |
| `409` | `DELETE /api/specialties/{id}` con prestaciones: `No se puede eliminar la especialidad porque tiene prestaciones. Conservala y desactivá las prestaciones que ya no se ofrezcan`. Si además está asignada a odontólogos, se informa primero esa asignación. |
| `409` | Borrar la especialidad mientras se crea una de sus prestaciones (si el borrado termina antes, el alta responde `404`): `La especialidad y sus prestaciones cambiaron mientras se guardaba. Actualizá la pantalla y volvé a intentar`. |

### Caso especial: horarios libres

Implementado localmente, sin desplegar: `GET /api/appointments/availability?dentistId=&date=&treatmentId=[&durationMinutes=][&patientId=]` admite `ADMIN`, `DENTIST` y `PATIENT`. `ADMIN` y el odontólogo titular pueden enviar `appointmentId` en lugar de `treatmentId`, o ambos para elegir una prestación de reemplazo. El turno se excluye de los conflictos y, si no cambia la elección, se conserva su duración registrada, incluso si cambió el catálogo. En una reasignación, el nuevo odontólogo debe estar habilitado. El paciente no puede enviar `appointmentId`. `PATIENT` usa su propia identidad e ignora `patientId`; `DENTIST` consulta su propia agenda e ignora otro `dentistId`; `ADMIN` requiere `dentistId`. Responde **200** con inicios `HH:mm` cada 15 minutos en los que cabe todo el intervalo hasta las 18:00, sin solaparse con el profesional ni el paciente indicado. La lista es informativa: reservar vuelve a validar. Fechas pasadas y fines de semana devuelven `[]`.

| Código | Cuándo |
| ------ | ------ |
| `400`  | Parámetros inválidos, falta fecha, falta odontólogo para `ADMIN`/`PATIENT`, falta tanto `treatmentId` como `appointmentId` (`Elegí una prestación o un turno para consultar horarios.`), o falta/no se admite la duración de la prestación. |
| `401`  | Sin sesión válida, o la cuenta `PATIENT`/`DENTIST` ya no tiene registro asociado (`StalePrincipalException`). |
| `403`  | Cambio de contraseña pendiente, rol sin permiso, paciente que envía `appointmentId`, o turno de otro odontólogo. |
| `404`  | No existe el turno, el odontólogo o la prestación. La propiedad del turno se comprueba antes de consultar la prestación. |
| `409` | Prestación desactivada, que necesita indicación para el rol o no habilitada para el odontólogo; elegir otra o consultar a un odontólogo. |

`GET /api/treatments/bookable` responde `200` con, por ejemplo, `[{"id":1,"name":"Control","specialty":{"id":2,"name":"Clínica"},"durations":[30],"dentists":[{"id":3,"firstName":"Ana","lastName":"Paz"}]}]`. Solo incluye prestaciones activas con profesionales habilitados: `ADMIN` y `PATIENT` ven las de reserva directa; `DENTIST` ve también las que requieren indicación, solo con sus propios datos. No incluye correo ni matrícula. `RECEPTIONIST` recibe `403`, sin sesión `401`. El catálogo administrativo completo sigue siendo exclusivo de `ADMIN`.

### Caso especial: cancelación propia de turno

`PATCH /api/appointments/{id}/cancel` es exclusivo de `PATIENT`, no lleva cuerpo y valida bajo bloqueo de fila (`READ_COMMITTED`) propiedad, estado `SCHEDULED` y que falten al menos 60 minutos para el inicio en hora de Buenos Aires (`ClinicClock`).

| Código | Cuándo |
| ------ | ------ |
| `200`  | Turno propio programado cancelado con al menos 60 minutos de anticipación (`status: "CANCELLED"`), devolviendo el `AppointmentDTO` actualizado. |
| `400`  | El parámetro de ruta `{id}` no es numérico (`MethodArgumentTypeMismatchException`). |
| `401`  | Sin sesión válida, o la cuenta `PATIENT` ya no tiene un paciente asociado (`StalePrincipalException`). |
| `403`  | Rol distinto de `PATIENT`, cambio de contraseña obligatorio pendiente (`mustChangePassword`), o el turno pertenece a otro paciente (sin filtrar estado ni fecha ajenos). |
| `404`  | El turno no existe. |
| `409`  | El turno no está en estado `SCHEDULED` (`IN_PROGRESS`, `COMPLETED`, `CANCELLED`) o faltan menos de 60 minutos para su inicio. Con exactamente 60 minutos se admite. Dentro de la última hora, el mensaje indica que se comunique con la clínica. |

### Conflictos de sesión concurrentes

`POST /api/auth/logout` y `POST /api/auth/change-password` responden **409** (`Recurso en uso`) si la versión de la sesión autenticada fue modificada antes de completar la escritura. No se aplica la operación vencida; el usuario debe iniciar sesión nuevamente. Una sesión ya revocada al llegar a la API responde **401**. Si el reset ocurre después de autenticar pero antes de que el servicio lea la cuenta, el cambio de contraseña también puede responder **400** por contraseña actual incorrecta, antes de comprobar la versión. El **409** corresponde al conflicto detectado después de esa validación; ninguna operación vencida debe sobrescribir el reset. Las excepciones de cuentas demo compartidas se mantienen.

### Caso especial: cambio de contraseña en la auto-actualización

`PUT /api/patients/{id}` o `PUT /api/dentists/{id}` invocados por el propio paciente u odontólogo (rol no ADMIN): si el cuerpo incluye una `password` no vacía, el endpoint responde **400** con `error: "Cambio de contraseña no permitido"` y `message: "Password changes must go through /auth/change-password"`, sin persistir ningún campo del registro (la rotación de contraseña va por `POST /api/auth/change-password`; handler `PasswordChangeNotAllowedException` en `GlobalExceptionHandler`). Un `password` nulo o vacío sigue aceptándose y las actualizaciones ADMIN no están afectadas.

## Documentación viva (OpenAPI)

En desarrollo, springdoc expone la API documentada (deshabilitado en `prod`):

- Swagger UI: `http://localhost:8080/api/swagger-ui/index.html`
- Documento OpenAPI: `http://localhost:8080/api/v3/api-docs`

El esquema `ErrorResponse` está registrado globalmente por `ErrorResponseCustomiser` y cada operación declara sus 404/409 específicos vía `@ApiResponse`. `OpenApiDocsSmokeTest` comprueba que todo error documentado use ese esquema.

### Contrato versionado

[`openapi.json`](openapi.json) es el documento que genera la API. `OpenApiContractTest` corre con la suite de backend, también en CI, y falla si:

- una ruta, un parámetro, un campo o un código documentado cambia y el archivo no se actualizó;
- una operación no tiene descripción o no declara su respuesta exitosa.

Después de un cambio intencional, desde `backend/`:

```bash
./mvnw test -Dtest=OpenApiContractTest -Dopenapi.update=true
```

Revisá la diferencia antes de commitearla: es lo que van a notar quienes usan la API. La prueba compara la documentación, no cada respuesta en ejecución: un código que la API devuelve y nadie anotó no se detecta.

El backend simulado de Playwright (`frontend/tests/mock-backend.js`) también se compara con este archivo. Cada respuesta que da durante `npm run test:e2e` tiene que existir en el contrato: ruta, código, campos y tipos. Si alguna difiere, la corrida termina con error y las enumera. No controla lo que ninguna prueba pide, ni los cuerpos que envía el frontend, ni si un campo admite `null`, porque el contrato no lo indica.
