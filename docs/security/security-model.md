# Modelo de seguridad de Dental Clinic

[Arquitectura](../architecture/overview.md) · [Matriz vigente](../product.md#3-roles-y-matriz-de-permisos) · [Decisiones de negocio](../business-rules.md)

**Alcance:** revisión estática de `76785b4`. No certifica la configuración del VPS ni habilita el uso de datos clínicos reales. La demo es compartida: una cuenta de prueba no identifica de forma inequívoca a un visitante.

## Fronteras de confianza actuales

1. **Navegador → BFF.** El JWT viaja en una cookie `httpOnly`. [hooks.server.js](../../frontend/src/hooks.server.js) resuelve la sesión con el backend y usa `locals.user`. Las cookies auxiliares y los campos del formulario no prueban identidad. El retorno tras login debe pasar por [redirectTo](../../frontend/src/lib/validation/redirectTo.js).
2. **BFF → API.** Spring autentica el token del encabezado, no la cookie del navegador. [JwtService](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/JwtService.java) comprueba identidad, vencimiento y versión del token. [ApplicationConfig](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/ApplicationConfig.java) configura BCrypt. El cambio de contraseña temporal es obligatorio.
3. **API → recurso.** [SecurityConfiguration](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/SecurityConfiguration.java) define reglas HTTP y habilita seguridad de métodos. El rol habilita una operación general; la relación con el recurso determina su alcance. Por ejemplo, el paciente no elige la identidad para la que reserva.
4. **Errores.** Una sesión inválida y una interrupción del backend son distintas. Ante indisponibilidad transitoria se conservan las cookies válidas y las operaciones protegidas fallan de forma recuperable. Los loaders protegidos usan [requireSession](../../frontend/src/lib/sessionGuard.js). Ver [ErrorResponse](../api-errors.md).

La API es stateless y tiene desactivado CSRF en Spring. Esa decisión depende de no autenticar la API con credenciales adjuntadas automáticamente por el navegador. No constituye una garantía para las acciones del BFF: verificar por separado el control de origen y los atributos de cookies en el entorno correspondiente.

## Acceso actual y cambios aprobados

| Actor | Hoy | Cambio aprobado, no implementado |
| --- | --- | --- |
| Visitante | Registro e ingreso; sin consulta anónima de horarios. | Selección pública sin reserva ni datos de terceros (DEC-08). |
| Paciente | Listado y cancelación propios; sin edición general. | Detalle y reprogramación propios con plazo (TUR-07 a TUR-10). |
| Odontólogo | Agenda propia y directorio general de pacientes. | Directorio vinculado y búsqueda mínima (DEC-11). |
| Administración | Gestión general, incluido cambio de estado y borrado de turnos. | Correcciones justificadas y conservación del historial (ADM-03, DEC-07a). |
| Recepción | Cuenta individual; sesión, cambio de contraseña, salida e inicio propio. Busca, identifica y registra pacientes, sin modificarlos. Consulta la agenda y los próximos turnos de un paciente identificado, y reserva a su pedido. Administración crea, lista y regenera la clave temporal. | Reprogramar y cancelar en el resto de la etapa 2; llegada informativa y cuenta demo en etapa 3. REC-05 no concede excepciones. |

[V6](../../backend/src/main/resources/db/migration/V6__add_receptionist_role.sql) amplía la restricción de V4 sin modificarla. El registro público no crea recepción. Al regenerar la clave, la anterior y las sesiones previas dejan de servir; la nueva es temporal y se muestra una sola vez. Una respuesta perdida no confirma el resultado: consultar el listado y generar otra si es necesario, sin registrar claves ni tokens y entregando la clave por un canal seguro.

Para pacientes, `POST /api/patients/{id}/temporary-password` está reservado a `ADMIN`, devuelve la clave temporal con `no-store` y rechaza las cuentas demo protegidas. El log registra el identificador del paciente cuando el cambio queda guardado o se rechaza por una modificación simultánea, nunca la clave ni el correo. La operación incrementa la versión de sesión y exige el cambio al ingresar. Los PUT de pacientes coordinan con la rotación y rechazan una sesión o una lectura de credenciales obsoleta; no se concede acceso a recepción ni odontología. Las pruebas de concurrencia se ejecutaron en MySQL aislado; no acreditan un despliegue.

Los endpoints de `/reception/patients` admiten solo `RECEPTIONIST` y `ADMIN`, por regla de URL y `@PreAuthorize`; `/patients` sigue cerrado para recepción (REC-12). La búsqueda no devuelve correo ni turnos y oculta el DNI; una identificación fallida no indica qué dato falló, y un alta rechazada no dice si chocó el DNI o el correo (ver [contrato](../api-errors.md)). La identificación es un control básico (REC-09).

El catálogo administrativo de prestaciones (implementado localmente, sin desplegar) es solo de `ADMIN`, por regla de URL y `@PreAuthorize`: `GET` y `POST /api/treatments`, `PUT /api/treatments/{id}`, y `PUT` y `DELETE /api/treatments/{id}/dentists/{dentistId}`. `RECEPTIONIST`, `DENTIST` y `PATIENT` reciben `403`; sin sesión, `401`. De cada odontólogo habilitado expone solo identificador, nombre y apellido.

`GET /api/treatments/bookable` es una excepción explícita a esa regla, con control de método: `ADMIN`, `DENTIST` y `PATIENT` ven únicamente prestaciones activas que pueden reservar y tienen profesionales habilitados. El odontólogo solo se ve a sí mismo; no se exponen correo ni matrícula. `RECEPTIONIST` queda excluido. En `GET /api/appointments/availability`, el paciente usa su propia identidad y no puede excluir turnos; un odontólogo solo puede excluir un turno propio, y administración puede excluir cualquiera. Se valida la propiedad antes de consultar la prestación de reemplazo. La disponibilidad no revela detalles de los turnos ocupados y debe volver a validarse al reservar. Son cambios locales, no evidencia de despliegue.

**Identificación con vencimiento (implementada localmente).** [V12](../../backend/src/main/resources/db/migration/V12__add_reception_identifications.sql) guarda en el servidor qué cuenta confirmó la identidad de qué paciente y hasta cuándo: 30 minutos. Sin una identificación vigente de esa misma cuenta, `GET /api/reception/patients/{id}/appointments` responde `403`, igual que para un paciente inexistente. La misma condición vale para buscar horarios y reservar en su nombre (`/slots` y `POST /appointments` del mismo paciente), y se comprueba otra vez al confirmar. `GET /api/reception/agenda` no la exige: muestra los nombres de los pacientes del día a recepción y administración. Ninguno devuelve motivo de consulta, DNI completo, correo ni teléfono. La pantalla deja de mostrar los turnos al vencer el plazo.

**Límite de intentos:** búsqueda e identificación comparten 100 solicitudes por hora y por cuenta autenticada (también `ADMIN`), sea cual sea el resultado; después, `429` con `Retry-After` antes de consultar pacientes. El registro en el log lleva la cuenta y el total, nunca lo buscado. Se configura con `app.rate-limit.reception-patients.*`. El alta no está limitada. **No impide** reconstruir un DNI oculto probando números junto a una búsqueda por nombre: lo hace más lento. Tampoco frena a quien use varias cuentas, y el contador vive en memoria: se reinicia con el backend y no se comparte entre instancias.

El manejador general de errores de integridad registra la restricción, el estado SQL y el código del motor cuando están disponibles, sin el valor duplicado. En cambio, el servicio de recepción convierte el conflicto entre altas simultáneas en un `409` genérico antes de llegar a ese manejador, sin registrar esos detalles. El registro de errores SQL de Hibernate, que citaba el valor, está desactivado (`logging.level.org.hibernate.orm.jdbc.error=OFF`).

## Criterios de exposición para nuevas funciones

| Información | Límite recomendado |
| --- | --- |
| Oferta pública | Solo identidad profesional publicable, especialidades y horarios libres. No exponer reservas ocupadas ni motivos de ausencia. |
| Operación y datos personales | Devolver los campos necesarios para cada acción. No convertir una búsqueda de recepción en acceso irrestricto al perfil. |
| Documentación clínica | Fuera del alcance actual. Un rol operativo o administrativo no autoriza por sí solo su lectura. |
| Secretos y credenciales | Mantenerlos fuera del repositorio, URLs, logs y errores. No devolver hashes ni registrar tokens. |
| Auditoría futura | Distinguir autor, acción, recurso y resultado del contenido privado. No copiar el cuerpo completo de la solicitud. |

## Demo: controles vigentes y aceptación de E1

[DemoModePolicy](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoModePolicy.java) protege las cuentas compartidas frente al borrado y cambio de contraseña. El cierre de una sesión compartida no revoca las demás. El [reset](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoResetService.java) requiere el perfil aplicable y habilitar tanto demo como reset. También elimina las cuentas creadas durante la demostración, incluidas las de recepción: borra todas las filas de `users` y vuelve a sembrar. No existe una cuenta demo de recepción en esta etapa. En E1 el [layout](../../frontend/src/routes/+layout.server.js) consulta `GET /api/auth/demo-config`. Solo anuncia el reset con el programador activo y cron habilitado. Eso no garantiza el éxito de una ejecución. Si la configuración no responde, el registro público se detiene sin enviar datos al backend.

El alta ficticia devuelve credenciales una sola vez con `Cache-Control: no-store`. El BFF guarda el JWT en una cookie httpOnly y no lo devuelve en los datos de la página. Si se pierde la respuesta, no hay recuperación de contraseña. Sin reset, las cuentas se acumulan. El aviso no impide introducir datos reales al editar perfiles.

Controles de regresión:

- Que el backend determine el modo efectivo y que la interfaz no prometa atención médica ni un reset que no pueda confirmar.
- Que la generación ficticia solo esté habilitada en demo, produzca pacientes y no acepte elevar privilegios. Conservar límites de solicitudes, unicidad y atomicidad.
- Que la API controle el motivo en alta y edición, incluso sin interfaz. Un rechazo no debe modificar la reserva.
- Que el registro normal conserve sus requisitos, que se mantengan las protecciones de las cuentas compartidas y que la respuesta no exponga datos de otros usuarios.

Las pruebas locales no certifican la configuración desplegada ni sustituyen una auditoría de seguridad.
