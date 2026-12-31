package com.dh.dentalClinicMVC.configuration;

import static com.dh.dentalClinicMVC.entity.AppointmentStatus.CANCELLED;
import static com.dh.dentalClinicMVC.entity.AppointmentStatus.COMPLETED;
import static com.dh.dentalClinicMVC.entity.AppointmentStatus.IN_PROGRESS;
import static com.dh.dentalClinicMVC.entity.AppointmentStatus.SCHEDULED;

import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.service.impl.AppointmentScheduleValidator;
import java.time.LocalDate;
import java.util.List;
import org.jspecify.annotations.Nullable;

public final class DevAppointmentFixtures {
  public record AppointmentFixture(
      String patientKey,
      String dentistKey,
      int dayOffset,
      String time,
      String description,
      AppointmentStatus status,
      @Nullable Choice treatment) {

    /** An appointment from before treatments lasts half an hour. */
    public int durationMinutes() {
      return treatment == null
          ? AppointmentScheduleValidator.DEFAULT_DURATION_MINUTES
          : treatment.minutes();
    }
  }

  /** A treatment of the demo catalogue, with the duration of this appointment. */
  public record Choice(String specialty, String name, int minutes) {}

  private static final String ORTHO = "Ortodoncia";
  private static final String ENDO = "Endodoncia";
  private static final String SURGERY = "Cirugía Oral";
  private static final String AESTHETICS = "Odontología Estética";
  private static final String PERIO = "Periodoncia";
  private static final String PEDIATRICS = "Odontología Pediátrica";

  /**
   * The demo date of an offset from today. A weekend moves to the closest working day on the same
   * side of today, and today itself moves back.
   */
  static LocalDate dateFor(LocalDate today, int dayOffset) {
    LocalDate date = today.plusDays(dayOffset);
    while (AppointmentScheduleValidator.isWeekend(date)) {
      date = date.plusDays(dayOffset > 0 ? 1 : -1);
    }
    return date;
  }

  public static final List<AppointmentFixture> CATALOG =
      List.of(
          new AppointmentFixture(
              "juan",
              "maria",
              -85,
              "09:00",
              "Control de rutina y limpieza dental",
              COMPLETED,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "mlopez",
              "carlos",
              -80,
              "10:30",
              "Tratamiento de endodoncia — molar superior",
              COMPLETED,
              new Choice(ENDO, "Tratamiento de conducto", 90)),
          new AppointmentFixture(
              "cgarcia",
              "ana",
              -75,
              "14:00",
              "Extracción de muela del juicio",
              COMPLETED,
              new Choice(SURGERY, "Extracción compleja", 60)),
          new AppointmentFixture(
              "ana2",
              "maria",
              -70,
              "11:00",
              "Colocación de brackets ortodóncicos",
              COMPLETED,
              new Choice(ORTHO, "Colocación de aparatología", 90)),
          new AppointmentFixture(
              "pedro", "luis", -65, "15:30", "Empaste de caries en premolar", COMPLETED, null),
          new AppointmentFixture(
              "laura",
              "carlos",
              -58,
              "09:30",
              "Segunda sesión de endodoncia",
              COMPLETED,
              new Choice(ENDO, "Tratamiento de conducto", 60)),
          new AppointmentFixture(
              "diego",
              "ana",
              -52,
              "14:00",
              "Control post extracción — cicatrización normal",
              COMPLETED,
              new Choice(SURGERY, "Control posoperatorio", 30)),
          new AppointmentFixture(
              "sofia",
              "luis",
              -47,
              "16:00",
              "Blanqueamiento dental — primera sesión",
              COMPLETED,
              new Choice(AESTHETICS, "Blanqueamiento", 60)),
          new AppointmentFixture(
              "juan",
              "carlos",
              -42,
              "10:00",
              "Tratamiento de conducto — premolar inferior",
              COMPLETED,
              new Choice(ENDO, "Tratamiento de conducto", 60)),
          new AppointmentFixture(
              "mlopez",
              "maria",
              -38,
              "11:30",
              "Ajuste de ortodoncia mensual",
              COMPLETED,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "lucas",
              "ana",
              -32,
              "09:00",
              "Evaluación para corona dental",
              COMPLETED,
              new Choice(SURGERY, "Consulta de evaluación", 30)),
          new AppointmentFixture(
              "valeria",
              "luis",
              -28,
              "15:00",
              "Limpieza dental semestral y fluorización",
              COMPLETED,
              null),
          new AppointmentFixture(
              "pedro",
              "maria",
              -22,
              "10:30",
              "Revisión de brackets — ajuste de arco",
              COMPLETED,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "cgarcia",
              "carlos",
              -17,
              "14:30",
              "Control de endodoncia — sellado definitivo",
              COMPLETED,
              new Choice(ENDO, "Control posterior", 30)),
          new AppointmentFixture(
              "ana2",
              "ana",
              -10,
              "09:00",
              "Limpieza profunda y tratamiento de encías",
              COMPLETED,
              new Choice(PERIO, "Tratamiento periodontal", 60)),
          new AppointmentFixture(
              "sofia",
              "maria",
              -60,
              "16:00",
              "Consulta ortodoncia — paciente canceló",
              CANCELLED,
              new Choice(ORTHO, "Consulta inicial", 30)),
          new AppointmentFixture(
              "diego",
              "carlos",
              -45,
              "11:00",
              "Endodoncia — reprogramada por el paciente",
              CANCELLED,
              new Choice(ENDO, "Tratamiento de conducto", 60)),
          new AppointmentFixture(
              "lucas",
              "luis",
              -35,
              "13:00",
              "Blanqueamiento — cancelado por el dentista",
              CANCELLED,
              new Choice(AESTHETICS, "Blanqueamiento", 60)),
          new AppointmentFixture(
              "valeria",
              "ana",
              -25,
              "10:00",
              "Control de encías — paciente ausente",
              CANCELLED,
              new Choice(PERIO, "Control", 30)),
          new AppointmentFixture(
              "juan",
              "luis",
              -12,
              "15:30",
              "Revisión estética — cancelada por el paciente",
              CANCELLED,
              new Choice(AESTHETICS, "Consulta estética", 30)),
          new AppointmentFixture(
              "mlopez",
              "maria",
              0,
              "09:00",
              "Sesión de ortodoncia — ajuste trimestral en curso",
              IN_PROGRESS,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "pedro",
              "carlos",
              0,
              "11:00",
              "Tratamiento de conducto — segunda sesión en curso",
              IN_PROGRESS,
              new Choice(ENDO, "Tratamiento de conducto", 90)),
          new AppointmentFixture(
              "laura",
              "ana",
              0,
              "14:30",
              "Cirugía de tejido blando — en progreso",
              IN_PROGRESS,
              new Choice(SURGERY, "Extracción simple", 45)),
          new AppointmentFixture(
              "juan",
              "maria",
              2,
              "09:00",
              "Control de ortodoncia — revisión mensual",
              SCHEDULED,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "cgarcia",
              "carlos",
              3,
              "10:30",
              "Evaluación para implante dental",
              SCHEDULED,
              new Choice(SURGERY, "Consulta de evaluación", 30)),
          new AppointmentFixture(
              "sofia",
              "ana",
              4,
              "14:00",
              "Tratamiento periodontal — seguimiento",
              SCHEDULED,
              new Choice(PERIO, "Tratamiento periodontal", 60)),
          new AppointmentFixture(
              "valeria",
              "luis",
              5,
              "11:00",
              "Segunda sesión de blanqueamiento",
              SCHEDULED,
              new Choice(AESTHETICS, "Blanqueamiento", 60)),
          new AppointmentFixture(
              "diego",
              "maria",
              7,
              "15:30",
              "Colocación de retenedor post ortodoncia",
              SCHEDULED,
              new Choice(ORTHO, "Retiro de aparatología", 60)),
          new AppointmentFixture(
              "lucas",
              "carlos",
              8,
              "09:30",
              "Extracción de tercer molar — turno programado",
              SCHEDULED,
              new Choice(SURGERY, "Extracción compleja", 90)),
          new AppointmentFixture(
              "ana2",
              "luis",
              10,
              "16:00",
              "Consulta pediátrica para hijo del paciente",
              SCHEDULED,
              new Choice(PEDIATRICS, "Consulta inicial", 30)),
          new AppointmentFixture(
              "mlopez",
              "ana",
              11,
              "10:00",
              "Control de encías — revisión trimestral",
              SCHEDULED,
              new Choice(PERIO, "Control", 30)),
          new AppointmentFixture(
              "pedro",
              "maria",
              12,
              "11:30",
              "Ajuste de arco ortodóncico",
              SCHEDULED,
              new Choice(ORTHO, "Control", 30)),
          new AppointmentFixture(
              "laura",
              "carlos",
              14,
              "14:00",
              "Tratamiento de endodoncia — primera sesión",
              SCHEDULED,
              new Choice(ENDO, "Tratamiento de conducto", 90)),
          new AppointmentFixture(
              "juan",
              "luis",
              15,
              "09:00",
              "Carillas de porcelana — consulta inicial",
              SCHEDULED,
              new Choice(AESTHETICS, "Consulta estética", 30)),
          new AppointmentFixture(
              "valeria",
              "maria",
              18,
              "15:00",
              "Revisión general y plan de tratamiento",
              SCHEDULED,
              new Choice(ORTHO, "Consulta inicial", 30)));

  private DevAppointmentFixtures() {}
}
