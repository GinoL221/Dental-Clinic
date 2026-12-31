package com.dh.dentalClinicMVC.controller;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.dto.AppointmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.Rollback;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockAppUser(role = Role.ADMIN)
@Transactional
@Rollback
public class AppointmentValidationTest {

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private JdbcTemplate jdbcTemplate;

  private final Map<Long, Long> treatments = new HashMap<>();

  private String bookingBody(AppointmentRequestDTO request) {
    long treatment =
        treatments.computeIfAbsent(
            request.getDentistId(),
            id -> BookingTreatmentFixture.create(jdbcTemplate, "Validation booking " + id, id));
    request.setTreatmentId(treatment);
    return objectMapper.writeValueAsString(request);
  }

  @Test
  public void createAppointmentWithPastDateShouldReturnBadRequest() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":5555,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v1dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":5555,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v1patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Fecha anterior
    LocalDateTime clinicNow = LocalDateTime.now(ClinicClock.ZONE);
    String date = clinicNow.toLocalDate().minusDays(1).toString();
    String time = clinicNow.toLocalTime().plusHours(1).withSecond(0).withNano(0).toString();

    AppointmentRequestDTO appointmentRequest =
        new AppointmentRequestDTO(
            (long) dentistId,
            (long) patientId,
            date,
            time.substring(0, 5),
            "Past date appointment");
    String appointmentJson = bookingBody(appointmentRequest);

    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(appointmentJson))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La fecha no puede ser anterior a hoy"));
  }

  @Test
  public void createAppointmentWithPastTimeTodayShouldReturnBadRequest() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":5556,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v2dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":5556,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v2patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Fecha hoy y hora pasada
    LocalDateTime clinicNow = LocalDateTime.now(ClinicClock.ZONE);
    LocalDate today = clinicNow.toLocalDate();
    String date = today.toString();
    LocalTime now = clinicNow.toLocalTime();
    // En punto: fuera de la grilla de media hora el rechazo sería otro.
    LocalTime pastTime = LocalTime.of(Math.max(now.getHour() - 1, 0), 0);
    String time = pastTime.toString();

    AppointmentRequestDTO appointmentRequest =
        new AppointmentRequestDTO(
            (long) dentistId,
            (long) patientId,
            date,
            time.substring(0, 5),
            "Past time today appointment");
    String appointmentJson = bookingBody(appointmentRequest);

    boolean isWeekend =
        today.getDayOfWeek() == java.time.DayOfWeek.SATURDAY
            || today.getDayOfWeek() == java.time.DayOfWeek.SUNDAY;
    boolean isWithinBusinessHours =
        !pastTime.isBefore(LocalTime.of(8, 0)) && !pastTime.isAfter(LocalTime.of(17, 30));
    String expectedMessage;
    if (isWeekend) {
      expectedMessage = "Solo se pueden programar citas de lunes a viernes";
    } else if (!isWithinBusinessHours) {
      expectedMessage = "La hora debe estar entre 08:00 y 17:30";
    } else {
      expectedMessage = "La hora seleccionada ya pasó";
    }

    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(appointmentJson))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(expectedMessage));
  }

  @Test
  public void createAppointmentWithDescriptionBoundary500ShouldSucceed() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":6655,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v3dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":6655,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v3patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Generar descripción de exactamente 500 caracteres
    String description = "A".repeat(500);

    String date = NextWeekday.fromToday().toString();
    String time = "10:00";

    AppointmentRequestDTO appointmentRequest =
        new AppointmentRequestDTO((long) dentistId, (long) patientId, date, time, description);
    String appointmentJson = bookingBody(appointmentRequest);

    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(appointmentJson))
        .andExpect(status().isCreated());
  }

  @Test
  public void createAppointmentWithDescriptionOverLength501ShouldReturnBadRequest()
      throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":6656,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v4dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":6656,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v4patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Generar descripción de 501 caracteres
    String description = "A".repeat(501);

    String date = NextWeekday.fromToday().toString();
    String time = "10:00";

    AppointmentRequestDTO appointmentRequest =
        new AppointmentRequestDTO((long) dentistId, (long) patientId, date, time, description);
    String appointmentJson = bookingBody(appointmentRequest);

    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(appointmentJson))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value(
                    org.hamcrest.Matchers.containsString(
                        "La descripción no puede exceder 500 caracteres")));
  }

  @Test
  public void createAppointmentOutsideWorkingHoursShouldReturnBadRequest() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":7755,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v5dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":7755,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v5patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Buscar un día de semana futuro
    LocalDate weekday = NextWeekday.fromToday();
    while (weekday.getDayOfWeek() == java.time.DayOfWeek.SATURDAY
        || weekday.getDayOfWeek() == java.time.DayOfWeek.SUNDAY) {
      weekday = weekday.plusDays(1);
    }
    String dateStr = weekday.toString();

    // Probar 07:59 -> 400
    AppointmentRequestDTO app0759 =
        new AppointmentRequestDTO(
            (long) dentistId, (long) patientId, dateStr, "07:59", "Outside working hours 07:59");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(app0759)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y 17:30"));

    // Probar 17:31 -> 400
    AppointmentRequestDTO app1731 =
        new AppointmentRequestDTO(
            (long) dentistId, (long) patientId, dateStr, "17:31", "Outside working hours 17:31");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(app1731)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora debe estar entre 08:00 y 17:30"));
  }

  @Test
  public void createAppointmentWithinWorkingHoursShouldSucceed() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":7756,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v6dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":7756,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v6patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Buscar un día de semana futuro
    LocalDate weekday = NextWeekday.fromToday();
    while (weekday.getDayOfWeek() == java.time.DayOfWeek.SATURDAY
        || weekday.getDayOfWeek() == java.time.DayOfWeek.SUNDAY) {
      weekday = weekday.plusDays(1);
    }
    String dateStr = weekday.toString();

    // Probar 08:00 -> 201
    AppointmentRequestDTO app0800 =
        new AppointmentRequestDTO(
            (long) dentistId,
            (long) patientId,
            dateStr,
            "08:00",
            "Lower boundary working hours 08:00");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(app0800)))
        .andExpect(status().isCreated());

    // Probar 17:30 -> 201
    AppointmentRequestDTO app1730 =
        new AppointmentRequestDTO(
            (long) dentistId,
            (long) patientId,
            dateStr,
            "17:30",
            "Upper boundary working hours 17:30");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(app1730)))
        .andExpect(status().isCreated());
  }

  @Test
  public void createAppointmentOnWeekendShouldReturnBadRequest() throws Exception {
    // Crear dentista
    String dentistJson =
        "{\"registrationNumber\":7757,\"firstName\":\"Al\",\"lastName\":\"Bo\",\"email\":\"v7dentist@example.com\"}";
    String dentistResponse =
        mockMvc
            .perform(
                post("/dentists")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(dentistJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int dentistId = objectMapper.readTree(dentistResponse).get("id").asInt();

    // Crear paciente
    String admissionDate = LocalDate.now().toString();
    String patientJson =
        String.format(
            "{\"phone\":\"1112345678\",\"cardIdentity\":7757,\"firstName\":\"Pa\",\"lastName\":\"Qu\",\"email\":\"v7patient@example.com\",\"admissionDate\":\"%s\"}",
            admissionDate);
    String patientResponse =
        mockMvc
            .perform(
                post("/patients")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(patientJson))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    int patientId = objectMapper.readTree(patientResponse).get("id").asInt();

    // Buscar el próximo sábado
    LocalDate nextSaturday = LocalDate.now();
    while (nextSaturday.getDayOfWeek() != java.time.DayOfWeek.SATURDAY) {
      nextSaturday = nextSaturday.plusDays(1);
    }
    LocalDate nextSunday = nextSaturday.plusDays(1);

    // Probar Sábado -> 400
    AppointmentRequestDTO appSaturday =
        new AppointmentRequestDTO(
            (long) dentistId,
            (long) patientId,
            nextSaturday.toString(),
            "10:00",
            "Weekend Saturday");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(appSaturday)))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message").value("Solo se pueden programar citas de lunes a viernes"));

    // Probar Domingo -> 400
    AppointmentRequestDTO appSunday =
        new AppointmentRequestDTO(
            (long) dentistId, (long) patientId, nextSunday.toString(), "10:00", "Weekend Sunday");
    mockMvc
        .perform(
            post("/appointments")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(bookingBody(appSunday)))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message").value("Solo se pueden programar citas de lunes a viernes"));
  }
}
