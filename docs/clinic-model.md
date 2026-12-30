# Qué clínica representa Dental Clinic

Dental Clinic representa una **clínica odontológica privada argentina, multidisciplinaria, de una sola sede y con atención programada**. Los profesionales comparten consultorios; recepción coordina la jornada. No es una réplica de una institución real.

Este es el modelo objetivo, no una descripción de la demo desplegada. Para distinguir el comportamiento actual de los cambios aprobados, consultá [producto](product.md) y [reglas de negocio](business-rules.md).

## Escenario de referencia aprobado

| Dimensión | Escenario de demostración | Qué significa para el producto |
| --- | --- | --- |
| Capacidad | 4 consultorios y 8 odontólogos | Un consultorio admite una atención por vez. El recurso se asigna por franja, no al azar al confirmar. |
| Personal | 2 recepcionistas y 1 persona en administración | Cuentas individuales. Administración puede cubrir recepción sin compartir credenciales. |
| Pacientes | 150 identidades ficticias de ejemplo | No es un cupo, un requisito para iniciar el sistema ni una afirmación sobre los datos sembrados hoy. |
| Apertura | Lunes a viernes 08:00–20:00; sábados 08:00–13:00; domingos cerrado | Hora de Buenos Aires. Es el límite de las nuevas jornadas, no la disponibilidad automática de cada profesional. |
| Primera visita | Solo prestaciones habilitadas para reserva directa | No se impone una consulta inicial universal. Una prestación publicada no necesariamente está habilitada para autoservicio. |

Las cantidades sirven para construir ejemplos y probar capacidad. No deben convertirse en constantes de negocio. La hora de cierre indica cuándo debe haber terminado el turno, no el último inicio disponible.

## Un día en la clínica

1. **Antes de la visita.** Un paciente nuevo elige una prestación de reserva directa. Elige un profesional y un horario. Si todavía no inició sesión, su selección no ocupa el recurso. Al confirmar se vuelve a comprobar la disponibilidad.
2. **En recepción.** Para el turno de las 10:00, recepción registra la llegada a las 09:48. El paciente figura en espera; el turno sigue programado. Si no hay recepcionista, el odontólogo puede iniciar sin esa marca previa (REC-04).
3. **En el consultorio.** El odontólogo termina la atención anterior antes de iniciar otra. Si empieza a las 10:12, el paciente esperó 24 minutos y el inicio se demoró 12 minutos respecto de la reserva. Son medidas distintas, no indicadores ya implementados.
4. **Ante una incidencia.** Si un profesional se ausenta, se cierra su disponibilidad y se identifican las reservas afectadas. Una reasignación a otro profesional requiere aceptación del paciente (ADM-02). El paciente no necesita conocer el motivo privado de la ausencia.

## Cómo se comparte un consultorio

Ejemplo de distribución de un lunes. Las letras identifican profesionales ficticios, no cuentas existentes.

| Consultorio | 08:00–12:00 | 14:00–18:00 |
| --- | --- | --- |
| 1 | A · General | E · General |
| 2 | B · Ortodoncia | F · Endodoncia |
| 3 | C · Odontopediatría | G · Periodoncia |
| 4 | D · Prótesis | H · Rehabilitación |

- **Al configurar la jornada:** asignar el consultorio 1 a E de 11:30 a 15:00 se rechaza porque A ya tiene la primera media hora, aunque todavía no haya pacientes. Empezar a las 12:00 no se superpone con A.
- **Al buscar un horario:** el lunes a las 13:00 la clínica está abierta, pero la tabla no ofrece ninguna franja. Un espacio vacío no basta para ofrecer una cita.
- **Al reservar:** el intervalo completo debe caber en la franja asignada. Un turno de 30 minutos el sábado a las 12:30 puede terminar a las 13:00; uno de 45 minutos no cabe. Las duraciones son ejemplos, no indicaciones clínicas.
- **Al cambiar la jornada:** la reserva conserva su consultorio. No trasladar turnos anteriores en silencio ni resolver un conflicto convirtiendo un turno confirmado en una cancelación.

### Compatibilidad con los datos actuales

La implementación de referencia admite lunes a viernes de 08:00 a 18:00, con último inicio a las 17:30 y sin consultorio registrado. La nueva apertura no habilita tardes extendidas ni sábados a los profesionales existentes por sí sola. Las nuevas altas comienzan sin franjas (DEC-04a).

Antes de asignar espacios a datos anteriores, comparar jornadas y reservas simultáneas con la capacidad real. **Ocho jornadas completas coincidentes no caben en cuatro consultorios exclusivos.** Si hay incompatibilidades, presentar el impacto y acordar la transición antes de activar la restricción. No inventar asignaciones históricas, recortar jornadas ni mover reservas por migración. El escenario ficticio no determina cuántos recursos debe tener una instalación existente.

## Qué cambia en las entregas

| Etapa | Dependencia o decisión |
| --- | --- |
| E1 · Demo responsable | Sigue independiente de los consultorios. Los motivos ficticios no son prestaciones ni habilitan tratamientos. |
| P1 · Jornadas y disponibilidad | Diseñar consultorios junto con las franjas. Verificar conflictos de agenda y de reserva con recursos compartidos, también bajo concurrencia. |
| P1 · Recepción y ausencias | Diferenciar llegada de inicio de atención. Evaluar mantenimiento de consultorios e inasistencias por separado. |
| P2 · Catálogo y consulta pública | Filtrar la oferta de autoservicio por modalidad. Verificar la habilitación también al confirmar, no solo en la lista pública. |
| Datos de demostración | Al incorporar cada capacidad, preparar ejemplos reproducibles y comprobar el reset con el reloj de la clínica. No prometer datos todavía inexistentes. |

**Sin decisión todavía:** quién asigna o cambia el espacio físico, cómo resolver un consultorio en mantenimiento y cómo se registra la inasistencia. No se presupone soporte para sobreturnos, derivaciones, guardias, múltiples sedes, historias clínicas ni prescripciones reales.

## Referencias y límites de la investigación

Las fuentes describen instituciones o productos distintos. Las decisiones de Dental Clinic son propias; no se verificaron sistemas internos, dotaciones ni políticas privadas de las instituciones.

| Fuente pública | Observación utilizada | Qué no se extrapola |
| --- | --- | --- |
| [AMIDyJ, CABA](https://amidyjodontologia.com.ar/dentista-caba/) | Publica recepción, cuatro consultorios y un equipo multidisciplinario. | Cantidad de profesionales, horarios y distribución interna. |
| [Hospital Odontológico de la UNC](https://hospital.odontologia.unc.edu.ar/) y [Asociación Odontológica Argentina](https://aoa.org.ar/atencion-al-paciente/) | La UNC diferencia admisión y derivación; la AOA describe admisión espontánea y condicionantes docentes. | No se adopta el circuito hospitalario ni el orden de llegada como modalidad general. |
| [Dentalink: agenda](https://ayuda.softwaredentalink.com/es/articles/16024701-nueva-agenda) y [reserva online](https://ayuda.softwaredentalink.com/es/articles/9493139-configura-tu-agenda-online) | Distingue vistas por recurso y profesional, y cruza disponibilidad con recursos. | No se adopta la asignación automática al reservar. |
| [Open Dental: jornadas](https://www.opendental.com/manual/schedulesetupexamples.html) y [sala de espera](https://www.opendental.com/manual/waitingroom.html) | Los profesionales pueden compartir consultorios por horario. Llegar e ingresar al consultorio son eventos diferentes. | No se exige una marca de llegada para atender. |
| [Doctoralia Argentina](https://www.doctoraliar.com/tratamientos-servicios/primera-consulta-odontologia/capital-federal) | La primera consulta puede buscarse como una prestación. | No se construye un directorio de múltiples instituciones. |
| [Dentrix](https://magazine.dentrix.com/how-to-maximize-provider-time-in-the-schedule/) | Distingue tiempo del profesional, asistente y sillón. | Se mantiene un único turno en curso por odontólogo, sin atención simultánea. |
