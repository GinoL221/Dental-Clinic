# Reglas de negocio de Dental Clinic

El paciente gestiona sus reservas, el odontólogo atiende su agenda y administración coordina la clínica. **Consultar un horario libre no lo reserva.** El turno se confirma cuando el sistema valida y guarda la operación.

Referencia de la revisión: `main@76785b4`. Este documento distingue lo que el sistema hace de lo que se quiere cambiar. No acredita la configuración de una instancia desplegada. La etapa 2B (prestaciones y duraciones variables) está **implementada localmente, sin despliegue confirmado**: las reglas de abajo ya la describen, mientras que `main@76785b4` conserva turnos de 30 minutos cada media hora.

| Estado | Cómo interpretarlo |
| --- | --- |
| Vigente | Comportamiento identificado en la implementación de referencia. No implica que se quiera conservar para siempre. |
| Implementada localmente | Comportamiento verificado en el repositorio, sin despliegue confirmado. |
| Propuesta | Alternativa para discutir. No habilita cambios de código ni nuevos permisos. |
| Aprobada, pendiente de implementación | Decisión explícita de producto que todavía no está disponible. Registrar fecha y referencia al aprobarla. |

Las reglas actuales se leen junto con la [matriz de permisos y el modelo de producto](product.md) y el [contrato de errores](api-errors.md). Las decisiones aprobadas y las preguntas abiertas se registran por separado al final.

## Quién puede hacer qué — vigente

| ID | Actor | Responsabilidad y límite |
| --- | --- | --- |
| ROL-01 | Visitante | Puede elegir un día, registrarse como paciente o ingresar. El día puede conservarse durante el acceso. Necesita autenticarse para consultar profesionales y horarios libres. |
| ROL-02 | Paciente | Puede reservar para sí, listar sus turnos y cancelar los que cumplan TUR-05 y TUR-09. No puede editar la reserva, consultar el detalle por ID ni operar sobre turnos ajenos. El sistema toma su identidad de la sesión, no del paciente indicado en el formulario. |
| ROL-03 | Odontólogo | Consulta, crea y edita turnos de su agenda. Puede cambiar su estado, pero no reasignarlos a otro profesional. Puede consultar el directorio de pacientes, no administrarlo. |
| ROL-04 | Administración | Gestiona pacientes, odontólogos, especialidades, asignaciones y turnos de toda la clínica. Puede reasignar, cambiar estados, borrar turnos y consultar el dashboard. No puede ignorar los conflictos de horario ni el límite de atenciones en curso. |
| ROL-05 | Paciente y odontólogo | Pueden editar su propio perfil. El paciente no cambia email, DNI ni admisión; el odontólogo no cambia email ni matrícula. La contraseña se cambia por separado. |
| ROL-06 | Administración | Email, DNI de paciente y matrícula profesional deben ser únicos en sus respectivos ámbitos. Si el alta administrativa no incluye contraseña, se entrega una temporal por única vez y se exige cambiarla al ingresar. No se puede borrar un paciente u odontólogo con turnos asociados. |

**Cancelar no es borrar.** Una cancelación conserva el turno en el historial y libera el horario. El borrado administrativo elimina el registro. No se debe confundir esa facultad actual con una política futura de conservación del historial.

## De la consulta a la atención — vigente

### TUR-01 · Consultar disponibilidad

La clínica usa `America/Argentina/Buenos_Aires`. Implementado localmente (DEC-09): se ofrecen inicios de lunes a viernes cada 15 minutos desde las 08:00, sin incluir inicios pasados. La duración es la de la prestación (30, 45, 60 o 90 minutos) y el turno completo tiene que terminar a las 18:00 como máximo: el último inicio es 17:30, 17:15, 17:00 o 16:30, respectivamente. La consulta necesita la prestación, o el turno que se quiere mover. Sábados y jornadas extendidas quedan para la etapa 2C.

Se descuentan los intervalos completos de los turnos no cancelados del profesional y, cuando se conoce, del paciente. Al mover un turno, ese turno no cuenta como ocupado. Para el paciente autenticado siempre se considera su propia agenda. El personal puede indicar un paciente; sin él, un horario libre para el profesional todavía podría resultar incompatible al reservar. La consulta no muestra quién ocupa los demás horarios.

### TUR-02 · Crear o modificar una reserva

El sistema vuelve a validar al guardar. No acepta fechas pasadas, fines de semana ni nuevos inicios anteriores a la hora actual de la clínica. Implementado localmente (DEC-09): todo inicio nuevo, lo cargue quien lo cargue, debe caer en la grilla de 15 minutos (10:00 o 10:15; las 10:10 se rechazan con `400`) y el intervalo completo debe terminar a las 18:00 como máximo.

**Quién reserva qué.** Toda reserva nueva lleva una prestación. El odontólogo del turno tiene que estar habilitado para ella.

| Quién | Qué puede elegir |
| --- | --- |
| Paciente y administración | Solo prestaciones activas de reserva directa, que tienen una única duración. |
| Odontólogo | En su propia agenda, cualquier prestación activa para la que esté habilitado, incluidas las que requieren indicación. Si admite varias duraciones, elige una. |
| Recepción | Todavía no reserva (etapa 2D). |

Una prestación desactivada, que requiere indicación para ese rol o que el odontólogo no realiza se rechaza con `409` y un mensaje que dice qué hacer. Administración puede mover un turno que requiere indicación, pero no crearlo.

**Catálogo vacío.** Fuera de demo no se siembra ninguna prestación: hasta que administración las cargue y habilite profesionales no se puede reservar, y la pantalla explica qué falta. Los turnos existentes siguen vigentes.

Lo que se puede editar depende del turno. Conservar la reserva significa no cambiar fecha, hora, odontólogo, paciente, prestación ni duración.

- **Mover** un turno conserva el nombre de la prestación y la duración guardados, aunque el catálogo haya cambiado o la prestación esté desactivada. El catálogo solo se consulta si cambia algo de la elección.
- **Cambiar de odontólogo** exige que el nuevo esté habilitado para la prestación guardada.
- **Elegir otra prestación o duración** sigue las reglas de una reserva nueva.
- **Turnos anteriores a las prestaciones:** se muestran como «Sin prestación registrada» y duran 30 minutos. El motivo se edita igual; para cambiar horario, odontólogo o paciente hay que elegir una prestación (`400`).

| Turno | Qué se puede editar |
| --- | --- |
| Programado, dentro de las reglas actuales | Todo, según el rol. |
| Programado, con fecha pasada, en fin de semana o con un inicio histórico como las 10:10 | El motivo, conservando la reserva. Cualquier otro cambio exige una fecha y un inicio válidos: el horario excepcional no se traslada a otro odontólogo ni a otro paciente. |
| En curso | Solo el motivo. Mover o reasignar devuelve `409`. Se puede completar o cancelar. |
| Completado o cancelado | Nada: devuelve `409`. Corregir el motivo se habilitará con ADM-03, cuando quede registrado quién lo hizo y por qué. |

Una diferencia vigente: un turno programado de hoy cuya hora ya pasó todavía admite cambiar el odontólogo o el paciente conservando esa hora. ADM-01 lo limitará.

**DEC-02 · Grilla de media hora (reemplazada).** Aprobada el 2026-12-29: consulta, alta y cambio usaban la misma grilla de media hora para todos los perfiles, de forma provisoria hasta implementar DEC-09. La reemplaza [DEC-09](#prestaciones-y-duraciones--implementado-localmente-etapa-2b), implementada localmente. Los turnos históricos no se redondean y siguen bloqueando los inicios con los que se superponen.

### TUR-03 · Evitar superposiciones

Ni el profesional ni el paciente pueden tener dos turnos no cancelados que se superpongan. El turno que se edita no compite consigo mismo. Si dos solicitudes incompatibles intentan ocupar el mismo intervalo libre, como máximo una se confirma; la otra debe recibir un conflicto (`409`).

| Reserva existente | Solicitud | Resultado si no hay otros impedimentos |
| --- | --- | --- |
| 10:15–10:45 | Mismo odontólogo, otro paciente, 10:00 | Conflicto: se superponen 15 minutos. |
| 10:15–10:45 | Otro odontólogo, mismo paciente, 10:30 | Conflicto: el paciente sigue ocupado. |
| 10:15–10:45 | Mismo odontólogo, 11:00 | Permitida. |
| 09:00–09:45 | Mismo odontólogo, 45 minutos a las 08:30 | Conflicto: aunque empieza antes, termina 09:15. |
| 09:00–09:45 | Mismo odontólogo, 45 minutos a las 09:45 | Permitida. |
| 10:00–10:30 | Mismo odontólogo, 10:30 | Permitida: terminar e iniciar a la misma hora no es superposición. |

### TUR-04 · Cambiar el estado de atención

Administración y el odontólogo titular pueden solicitar estos cambios. El paciente tiene únicamente la cancelación específica de TUR-05.

| Estado de origen | Destinos admitidos por la transición de estado |
| --- | --- |
| Programado (`SCHEDULED`) | Programado, en curso, completado o cancelado |
| En curso (`IN_PROGRESS`) | Completado o cancelado |
| Completado (`COMPLETED`) | Ninguno |
| Cancelado (`CANCELLED`) | Ninguno |

Solo puede haber **un turno en curso por odontólogo**, aun entre fechas distintas. Iniciar un segundo devuelve `409` y no termina el primero. Un estado terminal impide otra transición y también la edición general (TUR-02).

### TUR-05 · Cancelar un turno propio

El paciente debe ser titular, el turno debe estar programado y deben faltar **al menos 60 minutos** para su inicio (TUR-09, implementado localmente, sin despliegue confirmado). Para un turno de las 10:00, a las 09:00:00 se admite cancelar; a las 09:00:01 ya no, y la respuesta indica que se comunique con la clínica. La restricción temporal específica del paciente no se extiende por analogía al personal.

Un turno ajeno se rechaza sin revelar su estado (`403`); uno inexistente devuelve `404`; estado o momento incompatibles devuelven `409`. Ante rechazo no se cancela ni se libera el horario. Una cancelación confirmada libera ese intervalo, sujeto a las demás reservas.

### TUR-06 · Distinguir rechazo de resultado incierto

Si el paciente pierde la respuesta al reservar, recibe un error de servidor o no obtiene un comprobante válido (con fecha, hora, prestación y duración), no sabe si la reserva se guardó. La pantalla impide confirmar de nuevo y ofrece revisar «Mis turnos». No reintenta sola. Esa protección no persiste al cerrar o recargar la pantalla; no equivale a deduplicar operaciones en el servidor.

## Demostración compartida — vigente

- **DEM-01 · Alcance.** El modo demo es opcional. Los visitantes comparten datos; no hay aislamiento por visitante. No es un servicio de atención médica. El restablecimiento periódico requiere activación adicional: no se debe prometer una frecuencia sin verificar la configuración efectiva.
- **DEM-02 · Cuentas compartidas.** En demo, las tres cuentas protegidas no se pueden borrar ni cambiar de contraseña. Cerrar sesión no revoca las sesiones de los demás visitantes que usan esa cuenta. Esto no vuelve inmutables los turnos de esas cuentas.
- **DEM-03 · Registro.** En modo normal se mantiene el formulario. En demo, el alta pública no pide datos y el servidor genera el paciente. El aviso de datos compartidos precede a los formularios.

## Paciente — decisiones aprobadas, pendientes de implementación

Referencia: revisión de producto del 2026-12-28, perfil paciente. Salvo el plazo de TUR-09 para cancelar, que ya está implementado localmente, estas decisiones no modifican aún ROL-01, ROL-02 ni TUR-05.

- **DEC-08 · Consulta pública.** El visitante podrá consultar especialidades, profesionales y horarios libres. La selección se conserva durante el ingreso o registro, sin retener el horario. Al volver se revalida también la agenda del paciente. Si el horario se ocupó, se ofrecen alternativas sin confirmar una reserva.
- **TUR-08 · Mis turnos.** Además del historial, el paciente podrá consultar el detalle de cada turno propio: profesional, fecha, hora, estado y, cuando corresponda, tratamiento y duración. No verá notas internas ni información de otros pacientes.
- **TUR-09 · Plazo de autoservicio.** Para cancelar o reprogramar, el turno propio debe estar programado y faltar **al menos 60 minutos** para su inicio al confirmar, según el reloj de Buenos Aires. Para las 10:00, a las 09:00:00 se admite; a las 09:00:01 se rechaza aunque el formulario se haya abierto antes. El rechazo no modifica el turno y se indica que contacte a la clínica. Esta regla no define los permisos del personal. Implementada localmente para cancelar; la reprogramación sigue pendiente.
- **TUR-10 · Reserva de última hora.** Se podrá reservar o elegir como destino de una reprogramación un horario futuro libre a menos de 60 minutos. Antes de confirmar, advertir que luego no podrá cancelarlo ni reprogramarlo por su cuenta. Ejemplo: a las 09:30 se puede mover un turno de las 12:00 a las 10:00, pero no a la inversa. El plazo de TUR-09 se comprueba sobre el turno de origen.

### TUR-07 · Reprogramar sin perder la reserva

**DEC-07 · Alcance.** El paciente titular podrá cambiar fecha y hora con el mismo odontólogo, según TUR-09 y TUR-10. Antes de confirmar vería la reserva anterior y la nueva. No se cancelaría el turno para crear otro.

| Situación | Resultado esperado |
| --- | --- |
| El nuevo horario sigue libre | Se actualiza el mismo turno y queda registro del cambio. Solo entonces se libera el horario anterior. |
| Otro paciente ocupó el destino | Se rechaza el cambio con `409`. La operación no altera la reserva original. |
| Otra sesión ya canceló o cambió el turno | Se informa el conflicto y se vuelve a consultar el estado vigente. No se restaura una versión anterior por encima del cambio ajeno. |
| Se perdió la respuesta | Se comprueba el resultado de la misma operación antes de intentar otra. No se promete que el turno quedó igual. |
| El turno es ajeno, está en curso, completado o cancelado | No se modifica. La pertenencia se verifica antes de comunicar detalles del turno. |

## Odontólogo — decisiones aprobadas, pendientes de implementación

Referencia: revisión de producto del 2026-12-28, perfil odontólogo. Los permisos vigentes se describen en ROL-03, ROL-04 y TUR-04.

| ID | Regla aprobada | Ejemplo verificable |
| --- | --- | --- |
| DEC-04 | Cada profesional edita solo su jornada semanal. Administración puede editar cualquiera. | Un profesional no puede cambiar el lunes de otro, aunque conozca su identificador. |
| DEC-05 | Si una reducción habitual deja reservas fuera de la jornada, no se guarda hasta resolverlas. | Si hay un turno a las 16:00, adelantar el cierre a las 15:00 deja vigente el horario anterior. |
| DEC-06 | Ante una ausencia, el titular puede cerrar su agenda a nuevas reservas y avisar a administración para que coordine las afectadas. No se divulga el motivo al paciente. | Con ocho turnos mañana, el bloqueo conserva los ocho, los señala para administración e impide nuevas reservas en ese período. No cancela ni reasigna. |
| DEC-03 | El odontólogo titular registra el inicio y el fin de la atención. Administración solo corrige excepciones con motivo y autor registrados. | Una corrección administrativa sin justificación se rechaza sin alterar el estado. Se mantiene el máximo de una atención en curso por odontólogo. |
| DEC-11 | El odontólogo consulta pacientes vinculados por turnos propios. Para una primera reserva puede buscar por un dato exacto con una respuesta mínima de identificación. | Un paciente sin vínculo no aparece en el listado. Identificarlo para reservar no concede acceso a su perfil completo ni a turnos ajenos. |

## Administración y reglas compartidas — aprobadas, pendientes de implementación

Referencia: revisión de producto del 2026-12-28, perfiles y casos cruzados. Estas decisiones cambian los permisos actuales de ROL-03 y ROL-04 y las transiciones de TUR-04.

| ID | Decisión | Ejemplo o límite |
| --- | --- | --- |
| ADM-01 | A pedido del paciente, administración puede cancelar o reprogramar un turno programado antes del inicio, incluso en la última hora. Registrar autor y motivo. | Para las 10:00, a las 09:30 el paciente ya no puede hacerlo solo, pero administración sí. No puede imponer un destino ocupado ni aplicar esta excepción a las 10:00. |
| ADM-02 | Ante una ausencia, administración solo puede reasignar a un profesional compatible y disponible después de registrar la aceptación del paciente. | Si el paciente no responde, la reserva original sigue pendiente de resolución. Si el destino se ocupa, no se pierde el turno original por ese intento. |
| DEC-07a | Retirar el borrado administrativo habitual. Cancelar las altas erróneas con motivo y conservar el historial. | El reset de demo es una operación separada. Conservar el historial operativo no define un plazo de retención indefinido. |
| DEC-06a | Solo administración confirma cierres generales por feriados o imprevistos. Antes de confirmar revisa qué reservas afecta. | El cierre impide nuevas reservas, pero las existentes quedan pendientes de coordinación, sin cancelaciones ni reasignaciones automáticas. |
| DEC-03a | El titular puede iniciar una atención el día del turno en Buenos Aires, incluso antes de la hora prevista. El recorrido habitual para completarla es programado → en curso → completado. | No puede iniciar hoy la atención de mañana ni completar directamente desde programado. La regla de un solo turno en curso sigue vigente. |
| ADM-03 | Administración puede registrar o rectificar un inicio o fin omitido, o corregir el motivo de consulta de un turno terminado, sin reabrir turnos terminales. Registrar autor, justificación y valores anterior y nuevo. | Un turno completado o cancelado no vuelve a programado ni a en curso mediante una corrección. |
| DEC-11a | El directorio del profesional incluye a quien tenga al menos un turno programado, en curso o completado con él. | Si solo hay cancelaciones no aparece. Si hay una cancelación y una atención completada con ese profesional, sí aparece. |
| DEC-04a | Los profesionales nuevos comienzan sin disponibilidad. Los que ya existen conservan su jornada al migrar. | Un alta nueva no ofrece turnos hasta configurar franjas. Una migración no debe interpretar la jornada anterior como una agenda vacía. |

## Demo — implementación local de E1

Referencia: revisión de producto del 2026-12-28, demo y modo normal. Complementa DEM-01 a DEM-03; no altera las protecciones de las cuentas compartidas.

- **DEC-01 · Registro ficticio.** En demo, el registro público solo admite pacientes generados por el servidor. No acepta datos personales enviados por el visitante. Se mantienen las altas administrativas y el registro normal.
- **DEC-01a · Acceso de prueba.** Iniciar sesión automáticamente. Mostrar una sola vez el correo y la contraseña ficticios con opción de copiarlos y continuar hacia la selección previa. Al cerrar sesión se puede volver a ingresar con esos datos hasta que el restablecimiento elimine la cuenta. No anunciar un reset periódico si está desactivado.
- **DEM-04 · Motivo del turno.** En demo, permitir elegir un motivo ficticio o dejarlo vacío. No aceptar texto libre al crear o editar un turno, tampoco si el pedido llega directamente al backend. Al editar otro campo se puede conservar sin cambios un texto histórico ajeno al catálogo. Si se reemplaza, solo se admite un ejemplo o el motivo vacío. La restricción no se extiende al modo normal.

## Recepción y llegada del paciente

**Implementado localmente, sin despliegue confirmado:** la etapa 1 (`RECEPTIONIST` con cuenta individual, inicio restringido y credenciales administradas por `ADMIN`, REC-01) la etapa 2A (búsqueda, identificación y alta de pacientes) la consulta de la agenda y el alta de reservas a pedido del paciente (2D). Reprogramar y cancelar desde recepción (resto de la etapa 2) y las llegadas y la cuenta demo (etapa 3) siguen pendientes. Las reglas sobre ellas expresan decisiones futuras, no permisos vigentes.

| ID | Responsabilidad | Límite |
| --- | --- | --- |
| REC-01 | Cada recepcionista opera con su propia cuenta. Administración conserva las funciones de recepción. | Recepción no administra permisos, profesionales, jornadas, tratamientos ni cierres generales. |
| REC-02 | Consulta la agenda (REC-07), busca y registra pacientes y gestiona sus reservas a pedido: alta, reprogramación y cancelación. | No borra pacientes ni turnos, no fuerza horarios ocupados y no inicia, completa ni corrige atenciones. |
| REC-03 | Coordina con los pacientes los cambios por ausencias. | Se mantiene la exigencia de aceptación del paciente para una reasignación (ADM-02). Coordinar no habilita por sí solo las excepciones administrativas. |
| REC-04 | Recepción o administración marca «Llegó» en el turno. Se registra la hora de llegada y quién la registró. El odontólogo ve desde cuándo espera el paciente. | La llegada es informativa: no cambia el estado del turno, no inicia una atención ni es requisito para iniciarla. |
| REC-05 | Dentro de la última hora, solo administración cambia o cancela el turno. También confirma las reasignaciones aceptadas por el paciente. | Si un paciente llama a las 09:20 por su turno de las 10:00, recepción lo deriva. Aprobado el 2026-12-30. |
| REC-06 | Recepción o administración puede deshacer una llegada mientras el turno siga programado. | Se conserva quién la marcó y quién la quitó. La llegada se marca solo en turnos programados del día y el paciente no la ve. Aprobado el 2026-12-30. |

**Ejemplo:** para un turno de las 10:00, recepción marca la llegada a las 09:50. El odontólogo ve «En espera desde las 09:50». El turno sigue programado y no se interrumpe la atención anterior. Para iniciar el nuevo turno debe respetarse TUR-04 y DEC-03a. Si no hay personal en recepción, la falta de una marca de llegada no impide iniciar.

### Etapa 2 — 2A, agenda y alta de reservas implementadas localmente; reprogramar y cancelar, pendientes

Referencia: definición de producto del 2026-12-30. Amplía REC-02; no concede permisos nuevos hasta implementarse.

| Reglas | Estado |
| --- | --- |
| REC-08 a REC-13 | Implementadas localmente (2A), sin despliegue confirmado. |
| REC-07 | Implementada localmente en solo lectura (2D), sin despliegue confirmado. La agenda muestra el día completo, incluidos los turnos de hoy ya atendidos: paciente, prestación, profesional, horario y estado, sin turnos cancelados, motivo de consulta ni datos de contacto. De un paciente identificado se ven solo los turnos programados que todavía no empezaron. |
| REC-09 · Vigencia | La identidad confirmada dura 30 minutos y vale solo para ese paciente y la cuenta que lo identificó, también en administración. Volver a confirmarla inicia otros 30 minutos. Un intento fallido no habilita nada. Implementada localmente (2D). |
| REC-14 | Implementada localmente el alta (2D): solo prestaciones de reserva directa con una única duración, para un paciente con identidad vigente. Si faltan menos de 60 minutos, el servidor no reserva hasta que se confirma el aviso al paciente. No se pide motivo de consulta. Pendiente reprogramar. |
| REC-15 | Implementada en parte: se elige cualquier prestación habilitada, con un profesional o con cualquiera que la realice. La demo todavía no tiene la especialidad General ni su evaluación. |
| REC-16 | Implementada localmente (2D): tres primeros inicios desde la fecha elegida, hasta 30 días, con todos los profesionales libres en cada uno. Mañana: empieza antes de las 13:00. Tarde: desde las 13:00. |
| REC-17 | Pendiente. |

| ID | Regla | Ejemplo o límite |
| --- | --- | --- |
| REC-07 · Agenda | Recepción ve la agenda de hoy y de días futuros, y los próximos turnos de un paciente identificado. | No accede al historial de atenciones. |
| REC-08 · Búsqueda | Busca por DNI exacto o por nombre y apellido. Las coincidencias por nombre muestran el DNI parcialmente oculto, sin correo ni turnos. | Dos «Juan Pérez» se distinguen por los últimos dígitos. No se leen datos en voz alta para que elija quien llama. |
| REC-09 · Identidad | Antes de revelar turnos u operar sobre un paciente registrado, quien llama aporta nombre, DNI y correo registrado. | Si algo no coincide no se dan pistas. Es un control básico, no una prueba fuerte de identidad. |
| REC-10 · Alta | Si no hay ficha ni conflicto de correo, recepción puede registrar al paciente. Correo y teléfono son obligatorios. | Un DNI con otro correo, o un correo de otra ficha, se deriva a administración. Nunca se crea una segunda ficha para resolverlo. |
| REC-11 · Teléfono | Los pacientes existentes pueden quedar sin teléfono hasta que lo carguen ellos o administración. | Recepción ve a quiénes les falta. El teléfono se exige en toda alta nueva. |
| REC-12 · Correcciones | Recepción no modifica pacientes existentes. | Las correcciones se derivan a administración. |
| REC-13 · Terceros | Solo opera a pedido del titular. | A un familiar se le informa disponibilidad general, sin confirmar si existe una reserva, y se lo deriva a administración. |
| REC-14 · Reservas | Puede reservar o mover un turno a un horario libre a menos de 60 minutos. Antes de confirmar le advierte al paciente que después solo administración podrá cambiarlo o cancelarlo. Al reprogramar se mantiene el odontólogo. | A las 09:30 puede mover un turno de las 12:00 a las 10:00. No es una anticipación mínima: el límite se aplica al turno de origen (REC-05). |
| REC-15 · Sin preferencia | Si el paciente no sabe con quién atenderse, se ofrece una evaluación general con los profesionales que administración habilitó. Si pide una especialidad, se busca entre quienes la tienen. | Recepción no deduce una especialidad a partir de un síntoma. |
| REC-16 · Horarios ofrecidos | Se muestran los tres primeros horarios con su profesional, dentro de la franja pedida. | Si dos profesionales coinciden, elige el paciente. Nada queda retenido hasta confirmar. |
| REC-17 · Urgencias | Recepción aclara que la clínica no tiene guardia y orienta a un servicio de urgencias. | No evalúa la gravedad ni promete atención inmediata. |

### Demoras e inasistencias — aprobadas, pendientes de implementación

Referencia: definición de producto del 2026-12-30. Los avisos se calculan desde la hora prevista del turno. **Ningún aviso cambia el estado, libera el horario ni mueve otras reservas.**

| ID | Regla | Ejemplo para un turno de las 10:00 |
| --- | --- | --- |
| ASI-01 · Verificar llegada | Si sigue programado y sin llegada, a los 15 minutos se avisa a recepción. | A las 10:15 aparece «Verificar llegada». |
| ASI-02 · No asistió | Después del aviso y de comprobar la ausencia, recepción o administración marca `NO_SHOW`. Se registran autor y hora. | No es una cancelación. Si figura «Llegó», primero se aclara la contradicción. |
| ASI-03 · Llegada tarde | Si llega antes de esa marca, se registra la llegada y se consulta al titular. | Si no puede atenderlo sin desplazar reservas, administración coordina otro turno. No se acorta la prestación. |
| ASI-04 · Llegada posterior | Si llega después de la marca, se registra igual y se consulta al titular. | Llega a las 10:25: si el odontólogo puede atenderlo, administración habilita la atención. Si no, coordina otro turno. |
| ASI-05 · Rectificación | Solo administración corrige una inasistencia mal registrada, con motivo, autor y hora. | La marca errónea queda en el historial y no cuenta como falta. |
| ASI-06 · Demora de la clínica | Si el paciente llegó y la atención no empezó a los 15 minutos de la hora prevista, se avisa a recepción. | Llegó a las 09:50: el aviso es a las 10:15, no a las 10:05. |
| ASI-07 · Reiteración | Se conserva el historial sin sanciones ni bloqueos automáticos. | Administración evalúa cada caso. |

`NO_SHOW` será un estado final. Solo administración puede revertirlo, y en ambos casos el turno vuelve a programado: por ASI-05 no cuenta como falta; por ASI-04 queda como llegada tarde, no como falta. Es una excepción acotada a ADM-03. «Llegó», «en espera» y «demora» son indicadores, no estados.

## Imágenes de perfil

**Aprobado el 2026-12-28, pendiente de implementación.** Referencia: revisión de producto sobre identificación visual. La primera versión usa imágenes incluidas en el proyecto, sin carga de archivos personales. La imagen no acredita identidad ni concede permisos.

| ID | Perfil | Comportamiento esperado |
| --- | --- | --- |
| IMG-01 | Paciente | Puede elegir una ilustración de la galería al registrarse o editar el perfil. Sin selección se muestran iniciales. La creación automática de una cuenta de demo no requiere elegir imagen. |
| IMG-02 | Odontólogo | Cada profesional tiene un retrato individual visible en el directorio y al reservar. En demo se identifican los retratos como ficticios; fuera de demo se usan fotos autorizadas. |
| IMG-03 | Recepción y administración | Cada función tiene una ilustración distinta, acompañada del nombre de la persona y su rol. Dos recepcionistas pueden compartir ilustración, no cuenta ni autoría de operaciones. |

## Prestaciones y duraciones — implementado localmente (etapa 2B)

Referencia: definición de producto del 2026-12-30. Implementado localmente, sin despliegue confirmado. El [catálogo de ejemplo](clinic-model.md#catálogo-de-ejemplo) muestra cómo se aplican.

**El motivo es lo que cuenta el paciente; la prestación es lo que se reserva.** «Me duele una muela» es un motivo. La prestación reservada es una evaluación general de 30 minutos.

| ID | Regla | Ejemplo o límite | Estado y evidencia |
| --- | --- | --- | --- |
| DEC-09 · Duración | Inicios cada 15 minutos y duraciones de 30, 45, 60 o 90. Administración configura las prestaciones y qué profesionales las realizan, según su especialidad. | Si la jornada termina a las 12:00, una prestación de 45 minutos empieza a más tardar a las 11:15. Cambiar el catálogo no altera reservas confirmadas. | Implementada localmente, con la jornada fija de lunes a viernes de 08:00 a 18:00. Las prestaciones se desactivan, no se borran, y no se puede quitar una especialidad con prestaciones habilitadas. `AppointmentGridTest`, `AppointmentOverlapTest`, `TreatmentControllerTest` y `treatment-booking.spec.js`. |
| DEC-09a · Opciones | Si una prestación admite varias duraciones, el odontólogo indica cuál corresponde. | Recepción y el paciente no estiman ni acortan tiempos. | Implementada localmente: hasta las indicaciones (2E), solo el odontólogo las reserva, en su agenda. `treatment-booking.spec.js`. |
| DEC-09b · Motivo | Es opcional y breve. En demo se mantiene DEM-04. | No se exige contar síntomas para reservar. | Implementada localmente: hasta 500 caracteres. `DemoAppointmentReasonTest`. |
| DEC-09c · Transición | La agenda común se adapta para todos los roles antes de habilitar las reservas de recepción. | Las listas muestran prestación y rango, «10:00–10:45». | Implementada localmente para paciente, odontólogo y administración. Recepción reserva desde su propia pantalla (REC-14). |

## Indicaciones — decisiones aprobadas, pendientes de implementación

Referencia: definición de producto del 2026-12-30.

| ID | Regla | Ejemplo o límite |
| --- | --- | --- |
| IND-01 · Próximo turno indicado | El odontólogo indica paciente, prestación, duración y profesional. No contiene diagnósticos ni recetas. | Una indicación no ocupa ningún horario hasta que se reserva. |
| IND-02 · Reserva | Reservan el paciente titular, recepción o administración, sin cambiar lo indicado. | Cada indicación corresponde a una sesión y admite una sola reserva activa. |
| IND-03 · Cancelación o falta | La indicación vuelve a estar pendiente si sigue vigente. | El turno original conserva la cancelación o la inasistencia. Si después se revierte la falta y ya hay otra reserva para esa sesión, primero se resuelve la nueva: nunca quedan dos activas (IND-02). |
| IND-04 · Fecha límite | Es opcional y limita el día de la atención. | Con límite el 31 de marzo no se puede reservar para abril, aunque se pida en marzo. |
| IND-05 · Retiro | Solo el odontólogo retira una indicación. Si ya tiene un turno, ese turno sigue vigente. | Queda señalado para que recepción o administración hable con el paciente. No se cancela solo. |

## Historial de operaciones

**Implementación local parcial (2D).** Cada alta, edición, cambio de estado, cancelación o borrado de un turno guarda un evento en la misma transacción. Si falla el registro, se revierte la operación. Los rechazos y las operaciones sin cambios no generan eventos. No se reconstruye el pasado de los turnos existentes.

Se registran la cuenta y el rol de quien actuó, la hora de Buenos Aires, la acción y los valores anteriores y nuevos de estado, profesional, paciente, fecha, hora, duración y prestación. Del motivo de consulta solo se registra si cambió, no el texto. En autoservicio el solicitante es el paciente y el canal es web. En las reservas de recepción el solicitante es el paciente y el canal, obligatorio, es teléfono o mostrador. En las demás operaciones del personal ambos datos quedan vacíos porque aún no se preguntan.

Los eventos sobreviven al borrado del turno o de la cuenta. Solo el reinicio de la demo limpia su historial. Quedan pendientes las demás operaciones, las categorías y explicaciones de AUD-03 y la consulta por rol de AUD-04. No hay un endpoint de lectura.

Referencia: definición de producto del 2026-12-30.

| ID | Regla | Ejemplo o límite |
| --- | --- | --- |
| AUD-01 · Alcance | Registra turnos, llegadas, atenciones, inasistencias e indicaciones. | Los cambios de jornadas y consultorios no tienen historial propio en la primera versión. |
| AUD-02 · Autoría | Guarda por separado quién hizo el cambio y quién lo pidió, con rol, canal, fecha, acción y valores anterior y nuevo. | «Recepción reprogramó de 10:00 a 11:30 a pedido del paciente, por teléfono». No se guarda la conversación. |
| AUD-03 · Motivo | Los cambios habituales llevan una categoría. Las correcciones y excepciones de administración exigen una explicación. | «A pedido del paciente» no necesita nota. |
| AUD-04 · Acceso | Administración ve todo; recepción, los cambios de agenda y llegadas; el odontólogo, los eventos de sus turnos. | El paciente no ve notas internas. |
| AUD-05 · Integridad | Nadie edita ni borra eventos desde la aplicación. Una corrección agrega otro evento. | El reset de demo sigue siendo una operación separada (DEC-07a). |

## Avisos al paciente — aprobados, pendientes de implementación

Referencia: definición de producto del 2026-12-30.

**DEC-10 · Canal.** Los avisos aparecen en la cuenta del paciente. El correo se simula: administración puede ver cómo quedaría, pero no se envía a ninguna casilla.

| Situación | Aviso |
| --- | --- |
| Reserva, cambio de horario o profesional, cancelación o indicación nueva | Uno por operación. Un cambio muestra el horario anterior y el nuevo. |
| Cambio de consultorio | Ninguno. |
| Recordatorio | 24 horas antes. Quien reserva con menos margen recibe solo la confirmación. |
| Ausencia del odontólogo | Se informa que la clínica se va a comunicar, sin explicar el motivo. Recepción llama y ve a quién le falta contactar. |

Una falla del aviso no invalida el turno. No se repiten avisos ni se recuerda un horario anterior. El contenido se limita a fecha, hora, profesional y contacto de la clínica, sin prestación ni motivo. Una indicación nueva todavía no tiene horario: el aviso dice «Tu odontólogo indicó un próximo turno», con el nombre del profesional, y el detalle se consulta en la cuenta.

## Clínica de referencia — decisiones aprobadas, pendientes de implementación

Referencia: revisión del [modelo de clínica](clinic-model.md) del 2026-12-28; CLI-04 a CLI-07, del 2026-12-30. Las cantidades del escenario no son límites del sistema.

| ID | Regla | Ejemplo verificable |
| --- | --- | --- |
| CLI-01 | Una sede con cuatro consultorios y ocho odontólogos de ejemplo. Para nuevas agendas, apertura de lunes a viernes de 08:00 a 20:00 y sábados de 08:00 a 13:00, hora de Buenos Aires. | El sábado a las 12:30 caben 30 minutos, no 45. La apertura no amplía automáticamente jornadas existentes (DEC-04a). |
| CLI-02 | Cada franja tiene un consultorio exclusivo durante todo el intervalo. El turno conserva el consultorio asignado al confirmar. | No pueden coincidir dos profesionales en el mismo espacio aunque no haya reservas. Se permite que una franja empiece cuando termina otra. |
| CLI-03 | Un paciente nuevo solo puede reservar por su cuenta prestaciones habilitadas para reserva directa. | Publicar una prestación no concede permiso para reservarla si requiere autorización o gestión interna. |
| CLI-04 | Cada profesional tiene franjas semanales flexibles, incluso dos en un mismo día. | Puede trabajar lunes de 08:00 a 12:00 y de 15:00 a 19:00, en consultorios distintos. |
| CLI-05 | Al guardar una franja, el sistema propone un consultorio libre durante todo el intervalo. Administración puede cambiarlo. | Si no hay ninguno se informa y se conserva la jornada anterior. |
| CLI-06 | Los consultorios son equivalentes por ahora. | La prestación depende del profesional habilitado, no del espacio. |
| CLI-07 | Un consultorio en mantenimiento no recibe reservas nuevas. Se propone trasladar las existentes sin cambiar profesional ni horario, y administración confirma. | Lo que no se pueda trasladar queda señalado para contactar al paciente. No se cancela automáticamente. |

## Decisiones de producto pendientes

Cada fila expresa una recomendación, no una capacidad actual. Resolverla antes de implementar la entrega correspondiente.

| ID | Pregunta | Propuesta y ejemplo verificable |
| --- | --- | --- |
| DEC-07b · Retención | ¿Cuánto tiempo se conserva el historial fuera de demo? | Definir una política independiente del permiso de cancelar. |
| DEC-08a · Límites | ¿Con qué anticipación se puede consultar sin sesión? | Evaluar un horizonte de 60 días y límites de frecuencia. |
| DEC-11b · Búsqueda | ¿Con qué dato se identifica a un paciente nuevo para el profesional? | Definir el identificador exacto y los campos mínimos de respuesta. |
| REC-13a · Menores y autorizados | ¿Quién reserva por un menor o en nombre de otra persona? | Definir cómo se registra, verifica y revoca ese vínculo. Hasta entonces se aplica REC-13 y la reserva directa de prestaciones infantiles no se habilita. |

## Cómo verificar y mantener estas reglas

| Tema | Evidencia para contrastar |
| --- | --- |
| Roles y propiedad | `AppointmentController`, `PatientController`, `DentistController`, `SpecialtyController` y [permisos del producto](product.md#3-roles-y-matriz-de-permisos). |
| Horarios, estados y concurrencia | `ClinicClock`, `AppointmentScheduleValidator`, `AppointmentScheduleGuard`, `AppointmentServiceImpl`, `AppointmentInterval`, `AppointmentStatus`, `AppointmentGridTest` y `MySqlAppointmentConcurrencyTest`. |
| Prestaciones y reservas por rol | `TreatmentServiceImpl`, `BookableTreatmentController`, `MySqlTreatmentCatalogueConcurrencyTest` y [recorridos full-stack](../frontend/tests/fullstack/treatment-booking.spec.js). |
| Cancelación y respuestas inciertas | `AppointmentPatientCancelControllerTest`, `AppointmentCancelOwnServiceTest`, [pantalla de reserva](../frontend/src/routes/appointments/add/+page.svelte) y [errores API](api-errors.md). |
| Demo y registro | `DemoModePolicy`, `DemoResetService`, `DemoResetScheduler`, `RegisterRequest`, [formulario](../frontend/src/routes/users/register/+page.svelte) y [acción de registro](../frontend/src/routes/users/register/+page.server.js). |

Al cambiar una política, conservá su identificador, registrá qué se decidió y vinculá el ejemplo con una prueba del comportamiento observable. Actualizá el estado a vigente recién después de verificar la implementación. Si el código contradice una decisión aprobada, registrá la diferencia en lugar de redefinir la regla en silencio.
