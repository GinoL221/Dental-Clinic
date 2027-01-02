# Responsabilidades y límites del backend

[Arquitectura](overview.md) · [Reglas de negocio](../business-rules.md)

El criterio para ubicar una regla es quién debe garantizarla cuando cambia el canal de entrada. El navegador puede anticipar una validación, pero no debe ser el único lugar que la aplica.

## Mapa actual y evolución propuesta

La columna central identifica código de `76785b4`. La última columna propone responsabilidades, no paquetes ya creados ni contratos publicados.

| Área | Punto de referencia actual | Límite propuesto |
| --- | --- | --- |
| Identidad | [AuthenticationService](../../backend/src/main/java/com/dh/dentalClinicMVC/authentication/AuthenticationService.java) | Crear cuentas y gestionar credenciales. No aceptar privilegios elegidos por el visitante. |
| Demo | [DemoModePolicy](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoModePolicy.java), [DemoResetService](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoResetService.java) | Decidir capacidades efectivas y aportar datos ficticios. No duplicar persistencia ni convertir el reset en un borrado administrativo. |
| Pacientes y profesionales | [PatientController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/PatientController.java), [DentistController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/DentistController.java) | Mantener perfiles y exponer solo los campos que necesita cada recorrido. Una búsqueda no otorga acceso completo. |
| Turnos | [AppointmentServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentServiceImpl.java) | Coordinar reserva, cambio, cancelación y atención. Conservar la identidad del turno al reprogramar. |
| Disponibilidad | [AppointmentScheduleValidator](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentScheduleValidator.java), [AppointmentScheduleGuard](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/AppointmentScheduleGuard.java) y cálculo en el servicio de turnos | Compartir reglas de intervalos entre consulta y escritura. La consulta no adquiere una reserva. |
| Recepción (etapa 1) | [ReceptionistController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/ReceptionistController.java) y [ReceptionistServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/ReceptionistServiceImpl.java) | Solo administración lista y crea cuentas y regenera contraseñas temporales; recepción no opera turnos ni datos clínicos. |
| Recepción: agenda (2D) | [ReceptionAgendaController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/ReceptionAgendaController.java) y [ReceptionAgendaServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/ReceptionAgendaServiceImpl.java) | Solo lectura, con DTOs propios: agenda del día y próximos turnos de un paciente identificado. |
| Recepción: reservas (2D) | [ReceptionBookingController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/ReceptionBookingController.java) y [ReceptionBookingServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/ReceptionBookingServiceImpl.java) | Prestaciones reservables, búsqueda de horarios y alta a pedido de un paciente identificado. El alta se delega en AppointmentServiceImpl. |
| Recepción: pacientes (etapa 2A) | [ReceptionPatientController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/ReceptionPatientController.java) y [ReceptionPatientServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/ReceptionPatientServiceImpl.java) | Buscar, identificar y registrar con DTOs propios y datos mínimos. No modifica ni borra pacientes; `/patients` sigue cerrado para recepción. Las pantallas están en [reception/patients](../../frontend/src/routes/reception/patients); el límite de intentos, en [ReceptionPatientRateLimitInterceptor](../../backend/src/main/java/com/dh/dentalClinicMVC/security/ReceptionPatientRateLimitInterceptor.java). |
| Catálogo de prestaciones (etapa 2B, implementado localmente, sin desplegar) | [TreatmentController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/TreatmentController.java) y [TreatmentServiceImpl](../../backend/src/main/java/com/dh/dentalClinicMVC/service/impl/TreatmentServiceImpl.java) | Solo administración gestiona prestaciones, duraciones y odontólogos habilitados, desde `/treatments`. La semilla demo vive en [DemoTreatmentCatalogue](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoTreatmentCatalogue.java). Las reservas lo usan: [BookableTreatmentController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/BookableTreatmentController.java) ofrece a cada rol lo que puede reservar y `AppointmentScheduleGuard` lo vuelve a comprobar al confirmar. |
| Administración | [DashboardController](../../backend/src/main/java/com/dh/dentalClinicMVC/controller/DashboardController.java) y operaciones autorizadas por rol | Presentar resultados y coordinar excepciones sin escribir por fuera de los casos de uso. |

## Cómo aplicar estos límites

- **Entrada:** el controlador adapta HTTP, valida el DTO y exige el rol. El servicio comprueba las condiciones que dependen de datos mutables dentro de la operación. El repositorio no decide permisos de producto por sí solo.
- **Colaboración:** compartir una regla mediante una operación explícita. No copiarla en una acción BFF, en otro controlador o en un paquete genérico. No introducir interfaces sin una alternativa real o un contrato que proteger.
- **Escritura:** identificar todos los caminos que cambian el mismo dato. Incluir tareas programadas, carga inicial y fixtures cuando escriban directamente en repositorios.
- **Salida:** construir DTOs según el destinatario. No usar una entidad como proyección pública ni devolver detalles de terceros para explicar un conflicto.

### Ejemplo para E1: motivo del turno

Hoy [AppointmentRequestDTO](../../backend/src/main/java/com/dh/dentalClinicMVC/dto/AppointmentRequestDTO.java) limita la longitud a 500 caracteres. En E1, `AppointmentServiceImpl` aplica DEM-04 en alta y edición con `DemoModePolicy`: motivo vacío o del catálogo ficticio. Al editar también permite conservar el valor histórico exacto de la fila bloqueada.

Aplicar la misma política en alta y edición, aunque la solicitud no pase por la interfaz. Alinear los ejemplos de [DemoSeedService](../../backend/src/main/java/com/dh/dentalClinicMVC/configuration/DemoSeedService.java). Probar también el modo normal. Al editar otro campo, admitir el motivo histórico guardado sin cambios. Compararlo con el registro actual, sin confiar en un indicador enviado por el navegador.

## Límites para próximas entregas

| Área futura | Responsabilidad y restricción |
| --- | --- |
| Recepción | Registrar la llegada, no iniciar la atención. Las excepciones de última hora quedan en administración (REC-05); la llegada todavía no está implementada. |
| Jornadas y bloqueos | Informar impacto y coordinar cambios con reservas concurrentes. No cancelar automáticamente. |
| Tratamientos | DEC-09 implementada localmente para catálogo, reserva y agenda: distinguir la oferta actual de la duración ya confirmada. Las indicaciones (IND-01 a IND-05) siguen sin implementar. |
| Avisos | DEC-10 aprobada, sin implementar: separar el aviso de la confirmación de la reserva. Correo simulado, sin entrega externa. |
| Trazabilidad | Distinguir autor y motivo de una operación de los logs técnicos; no almacenar secretos ni replicar información sensible. |

Para evaluar un cambio, identificar primero el actor, la regla, el dueño de la transacción y el dato que debe permanecer intacto ante rechazo. Ver [consistencia](data-consistency.md) y [seguridad](../security/security-model.md).
