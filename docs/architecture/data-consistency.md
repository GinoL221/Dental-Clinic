# Consistencia de reservas y datos

[Arquitectura](overview.md) · [Reglas de negocio](../business-rules.md) · [Errores HTTP](../api-errors.md)

**Un horario ofrecido no está reservado.** Confirmar exige volver a comprobar el estado vigente. Una escritura rechazada no debe deshacer otra operación válida. Una respuesta perdida no prueba que hubo rollback.

## Garantías observadas en `76785b4`

| Regla | Mecanismo | Límite |
| --- | --- | --- |
| TUR-01 y TUR-02 | [ClinicClock](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/ClinicClock.java) y [validador](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentScheduleValidator.java). Hora local de Buenos Aires, lunes a viernes; duración de 30, 45, 60 o 90 minutos y final hasta las 18:00 (implementado localmente, sin desplegar). | Consulta y validación comparten la grilla de 15 minutos (DEC-09). La base no la impone: hay turnos históricos fuera de ella. |
| TUR-03 | La clave única de [V1](../../backend/src/main/resources/db/migration/V1__create_initial_schema.sql) protege inicios activos idénticos por profesional. El servicio controla superposición por profesional y paciente comparando intervalos con la duración guardada de cada turno (`inicio1 < fin2 && inicio2 < fin1`; los contiguos no se superponen). | La clave sola no detecta que un turno de 10:15 a 10:45 impide otro a las 10:30. |
| TUR-04 | Se bloquea la fila del odontólogo al garantizar un solo turno en curso. | La edición comprueba el estado con el turno ya bloqueado: rechaza los terminales y, en curso, todo cambio de reserva. |
| AUD-01, AUD-02 y AUD-05 (turnos) | [AppointmentEventRecorder](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentEventRecorder.java) exige la transacción del turno (`MANDATORY`). Si falla el evento, tampoco se confirma el cambio. | [V11](../../backend/src/main/resources/db/migration/V11__add_appointment_events.sql) crea `appointment_events` sin claves foráneas para conservar el historial tras un borrado. El reinicio de demo elimina primero los turnos y después los eventos, en el mismo orden que usan las escrituras. |
| REC-09 (vigencia) | La identificación agrega una fila con su vencimiento y borra las vencidas de la misma cuenta, en `READ_COMMITTED`. No hay clave única, así que dos envíos simultáneos no chocan. | [V12](../../backend/src/main/resources/db/migration/V12__add_reception_identifications.sql) no tiene claves foráneas: una fila sobrante no habilita nada si el paciente ya no existe. El reinicio de demo también la vacía. |
| TUR-05 | La cancelación propia bloquea el turno y verifica titularidad, estado programado y que falten al menos 60 minutos para el inicio (TUR-09, implementado localmente). | El plazo se comprueba con el turno ya bloqueado, no cuando se abrió la pantalla. No limita al personal. |

### Orden de escritura

[AppointmentServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentServiceImpl.java) usa `READ_COMMITTED` para alta, edición, transición, cancelación propia y borrado administrativo. [AppointmentScheduleGuard](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentScheduleGuard.java) requiere una transacción activa. Cuando existe una reserva a modificar, primero se bloquea el turno. Para reservar, se bloquean las filas `users` de los participantes por ID ascendente; si se elige una prestación o se cambia de profesional se bloquea después la prestación y se vuelve a leer el catálogo. Con esos bloqueos se comprueban las superposiciones usando la duración elegida o registrada. No todos los caminos necesitan los mismos bloqueos.

### Catálogo de prestaciones

Implementado localmente, sin desplegar. [V9](../../backend/src/main/resources/db/migration/V9__add_treatment_catalogue.sql) crea `treatments` (nombre de hasta 100 caracteres, especialidad, reserva directa, activa; nombre único por especialidad, sin distinguir mayúsculas ni acentos con la intercalación de MySQL), `treatment_durations` (30, 45, 60 o 90, con CHECK; el servicio exige al menos una) y `dentist_treatment` (odontólogos habilitados). Las prestaciones se desactivan, no se borran, y no cambian de especialidad. [V10](../../backend/src/main/resources/db/migration/V10__add_appointment_treatment.sql) agrega al turno la referencia nullable y una copia nullable del nombre; la duración queda guardada en el turno. Las filas anteriores conservan ambos campos nulos y duran 30 minutos.

[TreatmentServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/TreatmentServiceImpl.java) y la quita de especialidades usan `READ_COMMITTED` y bloquean las filas antes de leer lo que van a comprobar. Crear y editar bloquean primero la fila de la especialidad, así los nombres se comprueban de a uno; editar bloquea después la fila de la prestación. Sin ese bloqueo, dos cambios de nombre simultáneos terminaban en un interbloqueo del índice único y un `500`. Habilitar y deshabilitar bloquean primero la fila `users` del odontólogo y después la prestación; quitar una especialidad bloquea esa misma fila `users`, así no queda una prestación habilitada sin su especialidad. El orden con las reservas es turno, participantes por ID ascendente y prestación. Las escrituras del catálogo van de especialidad a prestación y no piden filas `users` después.

El listado del catálogo carga duraciones y odontólogos por lotes: tres consultas hasta 100 prestaciones.

En modo demo (y en `dev`), [DemoTreatmentCatalogue](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoTreatmentCatalogue.java) siembra las prestaciones solo si el catálogo está vacío: completa una base demo anterior y no vuelve a tocar lo que administración haya cambiado. El reinicio de la demo restaura el catálogo original. Antes de crear prestaciones, la semilla bloquea las filas `users` de los odontólogos demo por ID ascendente y vuelve a leer sus especialidades mediante lectura actual bloqueante; omite odontólogos borrados mientras esperaba. Así no usa una colección obsoleta ni enlaza una especialidad que ya se quitó. El reset usa una transacción `REPEATABLE_READ`: lista los IDs de turnos en una transacción aparte y bloquea cada clave primaria en orden ascendente; después barre usuarios y especialidades con bloqueo, incluidos sus huecos en MySQL. La lista se lee aparte porque una lectura común dentro del reset fijaba la vista de los datos antes de esperar los bloqueos: si otra transacción borraba el catálogo mientras tanto, la semilla lo seguía viendo y no lo recreaba (reproducido en MySQL). Así las nuevas parejas usuario/paciente y especialidad/prestación esperan hasta después del reset. El barrido bloqueante de turnos, en cambio, causaba un interbloqueo con una reserva que retenía participantes y necesitaba insertar. La prueba controlada usa SQL y semilla simulada, no una petición HTTP; otras prueban la espera ante edición y semilla. Una prueba MySQL comprueba la resiembra real y H2 el rollback conjunto. No se descartan interbloqueos en otras operaciones; el listado inicial no bloquea turnos insertados después, y bloquear un turno borrado después de listarlo puede bloquear su hueco. Fuera de la demo no se siembra nada.

Las creaciones y los cambios de nombre simultáneos responden `409` en el segundo; `uk_treatment_specialty_name` queda como respaldo. Crear una prestación mientras se borra su especialidad responde `404`; borrar la especialidad mientras se crea una prestación lo impide `fk_treatment_specialty` y responde `409`. El borrado de un odontólogo sin turnos quita sus habilitaciones y bloquea primero la misma fila `users`: una habilitación simultánea se completa antes del borrado o responde `404`.

No extrapolar ese protocolo al borrado administrativo ni al reset. En edición y estado, verificar con una prueba concurrente la titularidad si administración reasigna mientras el odontólogo espera: la comprobación del controlador es anterior al bloqueo. Es un escenario a comprobar, no un fallo reproducido.

### Credenciales de pacientes (T6)

El reset administrativo compara `token_version` y actualiza la fila `users` de forma condicional, activando el cambio obligatorio y revocando sesiones. Los `PUT` de paciente toman primero un bloqueo de esa misma fila y rechazan una versión de credenciales que cambió desde su lectura; después vuelven a cargar el estado bajo bloqueo antes de escribir. El auto-`PUT` compara también la identidad y versión del principal autenticado. Una edición solo de perfil no incrementa la versión, pero no puede restaurar un hash anterior. Los cambios de contraseña y logout usan su propio CAS sobre la misma fila. Una respuesta de reset perdida no permite saber si confirmó.

`MySqlPatientPasswordResetTest` ejercita estas carreras en MySQL descartable; su resultado no debe inferirse de H2.

### Una acción de pantalla puede tener dos resultados

La [edición del BFF](../../frontend/src/routes/appointments/edit/%5Bid%5D/+page.server.js) envía primero un `PUT` de datos y, si cambia el estado, un `PATCH` posterior. Si el primero confirma y el segundo falla, los datos ya cambiaron. Si se pierde la respuesta del segundo, el estado queda por comprobar. No repetir ambas escrituras a ciegas. Con un resultado incierto la pantalla no se recarga, para conservar el aviso. Al reservar, si el paciente vuelve a abrir «Pedir turno» antes de la respuesta, el formulario queda bloqueado y, salvo rechazo claro, pide revisar «Mis turnos»; ese recuerdo vive en la pestaña y no sobrevive a una recarga completa.

## Criterios para cambios futuros

- **Reprogramación (TUR-07):** una operación transaccional, sin cancelar y volver a crear. Ante destino ocupado, conservar el origen. Ante modificación concurrente, no restaurar una versión obsoleta. Diseñar la reconciliación de reintentos antes de prometer idempotencia.
- **Plazo (TUR-09 y TUR-10):** evaluar el inicio del turno de origen al confirmar, después de esperar por recursos. Para las 10:00, a las 09:00:00 se admite; a las 09:00:01 no. Un destino a menos de una hora requiere aviso previo.
- **Agenda (DEC-05 y DEC-06):** volver a evaluar el impacto al guardar. Una reducción ordinaria incompatible se rechaza. Una ausencia explícita conserva las reservas afectadas para coordinarlas. Los nuevos escritores deben compartir un protocolo de exclusión con la reserva.
- **Efectos derivados:** revisar la invalidación de `dashboardSnapshot`. No confundir la persistencia confirmada con la entrega de un aviso.

## Migraciones y recuperación

Preservar las [migraciones existentes](../../backend/src/main/resources/db/migration). Probar en MySQL 8.4 descartable tanto instalación limpia como actualización desde V5 con reservas históricas. Un esquema generado por Hibernate no demuestra que Flyway pueda actualizar datos existentes. Revertir código no revierte por sí solo una migración. V6 amplía el ENUM y el CHECK para `RECEPTIONIST`; el código anterior no debe recibir esas filas. Antes de volver atrás, planificar respaldo y tratamiento explícito de esas cuentas, y validar la compatibilidad del esquema y los datos. MySQL ejecuta este DDL sin transacción: un fallo puede dejar pasos parciales; inspeccionar las constraints y completar o deshacer los pasos antes de `flyway repair`, nunca tratar repair como rollback. V7 agrega `patients.phone`, admite nulos y no completa datos: para volver atrás no hace falta revertirla, el código anterior funciona con la columna extra (las fichas que cree quedan sin teléfono). V8 (implementada localmente, sin desplegar) agrega `appointments.duration_minutes`, con valor por defecto 30 y limitada a 30, 45, 60 o 90; los turnos existentes quedan en 30. El código anterior puede seguir insertando, pero ignora las duraciones largas: volver atrás deja de ser seguro cuando existe un turno de más de 30 minutos. V9 (implementada localmente, sin desplegar) solo crea las tres tablas del catálogo, vacías; el código anterior no las usa, pero con filas en `dentist_treatment` no puede borrar a esos odontólogos, y con prestaciones no puede borrar su especialidad. Lo mismo vale para su reinicio de demo, que no conoce las tablas nuevas y falla al borrar odontólogos y especialidades: antes de volver atrás, vaciar `dentist_treatment`, `treatment_durations` y `treatments`, en ese orden. MySQL crea las tres tablas sin transacción: si V9 se corta a mitad de camino, borrar las que hayan quedado (están vacías), ejecutar `flyway repair` y volver a migrar.

### Si V10 se interrumpe entre sus sentencias

V10 ejecuta tres `ALTER` separados: agrega `treatment_id`, agrega `treatment_name` y crea `fk_appointment_treatment`. MySQL confirma el DDL por separado. Detener los escritores y respaldar antes de intervenir; inspeccionar `information_schema.columns` para ambos campos y `information_schema.table_constraints` para la clave, además del historial Flyway y de los valores de esas columnas si existen. `flyway repair` solo corrige el historial: no deshace el esquema.

Si se comprueba que el arranque falló antes de admitir escrituras y que no hay datos nuevos en las columnas, un operador puede retirar únicamente los componentes parciales existentes, en orden inverso (clave foránea, nombre, id), ejecutar `flyway repair` y volver a migrar. Si hubo escrituras o no puede descartarse, no descartar columnas ni datos: reconciliar con respaldo y decidir un plan de recuperación específico antes de reparar. Estos pasos son orientación local; la recuperación parcial de V10 aún no se ensayó.

**Rollback de código:** el binario inmediatamente anterior a V10 ya conoce V9 y su reset borra primero los turnos y después el catálogo. Usa la duración almacenada para comprobar superposiciones y el cierre de la jornada, pero no escribe la referencia ni el nombre de la prestación. Por eso deja reservas nuevas sin prestación. Las versiones anteriores a la incorporación de las duraciones variables en V8 suponen turnos de 30 minutos y pueden admitir superposiciones con turnos más largos. Un binario anterior a V9, en cambio, desconoce el catálogo: su reset puede fallar por las claves foráneas del catálogo, como se explica arriba. No volver atrás sin un plan explícito para los datos y las dependencias; conservar V10 no equivale por sí solo a un rollback seguro.

### Si V8 se interrumpe entre sus dos sentencias

MySQL confirma cada `ALTER` por separado: la columna puede quedar creada sin su CHECK y el arranque siguiente falla. Comprobar si existe `appointments.duration_minutes` sin la restricción `chk_appointment_duration`:

```sql
SELECT COUNT(*) FROM information_schema.columns
 WHERE table_schema = DATABASE() AND table_name = 'appointments' AND column_name = 'duration_minutes';
SELECT COUNT(*) FROM information_schema.table_constraints
 WHERE table_schema = DATABASE() AND table_name = 'appointments' AND constraint_name = 'chk_appointment_duration';
```

Si el primero devuelve `1` y el segundo `0`, ejecutar `ALTER TABLE appointments DROP COLUMN duration_minutes;`, después `flyway repair` y volver a arrancar. Borrar la columna es seguro solo porque el arranque fallido todavía no admitió turnos largos. `repair` no deshace cambios del esquema.

El [reset de demo](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoResetService.java) borra una lista explícita de tablas y vuelve a sembrar datos dentro de una transacción. Antes de borrar bloquea turnos existentes por clave, usuarios y especialidades, en el orden de las escrituras, con `REPEATABLE_READ`. La garantía observada se limita a las carreras probadas; no se descartan otros interbloqueos. Por cada tabla nueva, revisar claves foráneas, orden de limpieza, semilla y fixtures. Verificar recuperación ante fallo y comportamiento frente a reservas simultáneas; no asumir que evitar dos resets simultáneos excluye otras escrituras.

## Evidencia y pruebas pendientes

[MySqlAppointmentConcurrencyTest](../../backend/src/test/java/com/dh/dentalClinicMVC/integration/MySqlAppointmentConcurrencyTest.java) cubre, entre otros casos, reservas en competencia, cancelaciones y doble inicio. [AuthenticationRegistrationAtomicityTest](../../backend/src/test/java/com/dh/dentalClinicMVC/authentication/AuthenticationRegistrationAtomicityTest.java) cubre atomicidad del registro.

Para reglas nuevas, sincronizar dos operaciones y comprobar las respuestas **y** el resultado final: titulares, intervalo, estado, historial y efectos secundarios. Incluir edición contra reasignación, cambio de jornada contra reserva y respuesta perdida tras confirmar. Son pruebas propuestas, no resultados de esta revisión.
