package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.configuration.ClinicClock;
import com.dh.dentalClinicMVC.entity.Appointment;
import com.dh.dentalClinicMVC.entity.AppointmentStatus;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Patient;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import com.dh.dentalClinicMVC.repository.IAppointmentRepository;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IPatientRepository;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Reception agenda and the upcoming appointments of an identified patient (REC-07, REC-09). */
@SpringBootTest(
    properties = {
      "app.rate-limit.auth.enabled=false",
      "app.rate-limit.reception-patients.enabled=false"
    })
@AutoConfigureMockMvc
@Transactional
class ReceptionAgendaControllerTest {

  private static final String AGENDA = "/reception/agenda";
  private static final String REASON = "private reason";
  private static final LocalDate TODAY = LocalDate.of(2031, 3, 4);
  private static final LocalDateTime NOW = TODAY.atTime(10, 0);
  private static final long DESK = 901;
  private static final long OTHER_DESK = 902;

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private IAppointmentRepository appointments;
  @Autowired private IDentistRepository dentists;
  @Autowired private IPatientRepository patients;
  @Autowired private JdbcTemplate jdbcTemplate;
  @MockitoBean private ClinicClock clinicClock;

  private Dentist dentist;
  private Patient ana;
  private Patient luis;

  @BeforeEach
  void setUp() {
    at(NOW);
    dentist = new Dentist();
    dentist.setFirstName("Eva");
    dentist.setLastName("Ruiz");
    dentist.setEmail("eva@agenda.test");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(7701);
    dentist = dentists.saveAndFlush(dentist);
    ana = patient("Ana", "Paz", 30111222, "ana@agenda.test");
    luis = patient("Luis", "Sosa", 30111333, "luis@agenda.test");
  }

  // --- agenda (REC-07) ---

  @Test
  void theAgendaOfTodayIsOrderedAndLeavesOutCancellationsAndPrivateData() throws Exception {
    book(luis, TODAY, "11:00", AppointmentStatus.SCHEDULED);
    book(ana, TODAY, "09:00", AppointmentStatus.COMPLETED);
    book(ana, TODAY, "12:00", AppointmentStatus.CANCELLED);
    book(ana, TODAY.plusDays(1), "09:00", AppointmentStatus.SCHEDULED);

    String body =
        mockMvc
            .perform(get(AGENDA).with(account(DESK, Role.RECEPTIONIST)))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.date").value("2031-03-04"))
            .andExpect(jsonPath("$.appointments[*].time", contains("09:00", "11:00")))
            .andExpect(jsonPath("$.appointments[0].status").value("COMPLETED"))
            .andExpect(jsonPath("$.appointments[1].durationMinutes").value(45))
            .andExpect(jsonPath("$.appointments[1].treatmentName").value("Control"))
            .andExpect(jsonPath("$.appointments[1].dentistFirstName").value("Eva"))
            .andExpect(jsonPath("$.appointments[1].dentistLastName").value("Ruiz"))
            .andExpect(jsonPath("$.appointments[1].patientFirstName").value("Luis"))
            .andExpect(jsonPath("$.appointments[1].patientLastName").value("Sosa"))
            .andExpect(jsonPath("$.appointments[1].length()").value(9))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(body).doesNotContain(REASON, "agenda.test", "30111");
  }

  @Test
  void theAgendaOpensFutureDaysButNeverAPastOne() throws Exception {
    book(ana, TODAY.minusDays(1), "09:00", AppointmentStatus.COMPLETED);
    book(ana, TODAY.plusDays(1), "09:00", AppointmentStatus.SCHEDULED);

    mockMvc
        .perform(get(AGENDA).param("date", "2031-03-05").with(account(DESK, Role.RECEPTIONIST)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.appointments.length()").value(1));
    for (String rejected : new String[] {"2031-03-03", "hoy"}) {
      mockMvc
          .perform(get(AGENDA).param("date", rejected).with(account(DESK, Role.RECEPTIONIST)))
          .andExpect(status().isBadRequest());
    }
  }

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"DENTIST", "PATIENT"})
  void otherRolesGetNeitherTheAgendaNorAPatient(Role role) throws Exception {
    // With a live identification, only the role can refuse the patient.
    identify(ana, DESK).andExpect(status().isOk());
    view(ana, DESK).andExpect(status().isOk());
    mockMvc.perform(get(AGENDA).with(account(DESK, role))).andExpect(status().isForbidden());
    mockMvc.perform(get(upcoming(ana)).with(account(DESK, role))).andExpect(status().isForbidden());
  }

  // --- upcoming appointments of an identified patient (REC-07, REC-09) ---

  @Test
  void anIdentifiedPatientShowsOnlyScheduledAppointmentsThatHaveNotStarted() throws Exception {
    book(ana, TODAY.plusDays(2), "09:00", AppointmentStatus.SCHEDULED);
    book(ana, TODAY, "10:15", AppointmentStatus.SCHEDULED);
    book(ana, TODAY, "10:00", AppointmentStatus.SCHEDULED);
    book(ana, TODAY.minusDays(1), "09:00", AppointmentStatus.COMPLETED);
    book(ana, TODAY.plusDays(1), "09:00", AppointmentStatus.CANCELLED);
    book(luis, TODAY.plusDays(1), "11:00", AppointmentStatus.SCHEDULED);
    identify(ana, DESK).andExpect(status().isOk());

    String body =
        view(ana, DESK)
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.firstName").value("Ana"))
            .andExpect(jsonPath("$.lastName").value("Paz"))
            .andExpect(jsonPath("$.maskedCardIdentity").value("****1222"))
            .andExpect(jsonPath("$.identifiedUntil").value("10:30"))
            .andExpect(jsonPath("$.secondsLeft").value(1800))
            .andExpect(jsonPath("$.appointments[*].date", contains("2031-03-04", "2031-03-06")))
            .andExpect(jsonPath("$.appointments[*].time", contains("10:15", "09:00")))
            .andExpect(jsonPath("$.appointments[0].durationMinutes").value(45))
            .andExpect(jsonPath("$.appointments[0].treatmentName").value("Control"))
            .andExpect(jsonPath("$.appointments[0].dentistLastName").value("Ruiz"))
            .andExpect(jsonPath("$.appointments[0].length()").value(7))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(body).doesNotContain(REASON, "agenda.test", "30111222");
  }

  @Test
  void theIdentificationLastsThirtyMinutesAndStartsOverWhenRepeated() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());

    at(NOW.plusMinutes(30).minusNanos(1_000_000));
    view(ana, DESK).andExpect(status().isOk()).andExpect(jsonPath("$.secondsLeft").value(1));
    at(NOW.plusMinutes(30));
    view(ana, DESK)
        .andExpect(status().isForbidden())
        .andExpect(
            jsonPath("$.message").value("Confirmá la identidad del paciente para ver sus turnos"));

    identify(ana, DESK).andExpect(status().isOk());
    view(ana, DESK).andExpect(status().isOk()).andExpect(jsonPath("$.secondsLeft").value(1800));
    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM reception_identifications WHERE account_id = ?",
                Integer.class,
                DESK))
        .isEqualTo(1);
  }

  @Test
  void theIdentificationServesOnlyThatPatientAndThatAccount() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());

    String other =
        view(luis, DESK)
            .andExpect(status().isForbidden())
            .andReturn()
            .getResponse()
            .getContentAsString()
            .replaceAll("(?s).*\"message\":\"([^\"]*).*", "$1");
    view(ana, OTHER_DESK).andExpect(status().isForbidden());
    // An unknown patient gets the same answer, so the id gives nothing away.
    assertThat(
            mockMvc
                .perform(
                    get("/reception/patients/99999999/appointments")
                        .with(account(DESK, Role.RECEPTIONIST)))
                .andExpect(status().isForbidden())
                .andReturn()
                .getResponse()
                .getContentAsString()
                .replaceAll("(?s).*\"message\":\"([^\"]*).*", "$1"))
        .isEqualTo(other);
  }

  @ParameterizedTest
  @ValueSource(strings = {"otra@agenda.test", "luis@agenda.test"})
  void aFailedIdentificationGrantsNothing(String email) throws Exception {
    send("Ana", "Paz", 30111222, email, DESK).andExpect(status().isNotFound());

    view(ana, DESK).andExpect(status().isForbidden());
  }

  @Test
  void administrationAlsoNeedsTheIdentification() throws Exception {
    mockMvc
        .perform(get(upcoming(ana)).with(account(DESK, Role.ADMIN)))
        .andExpect(status().isForbidden());
    mockMvc.perform(get(AGENDA).with(account(DESK, Role.ADMIN))).andExpect(status().isOk());
  }

  private void at(LocalDateTime now) {
    when(clinicClock.now()).thenReturn(now);
  }

  private static String upcoming(Patient patient) {
    return "/reception/patients/" + patient.getId() + "/appointments";
  }

  private ResultActions view(Patient patient, long account) throws Exception {
    return mockMvc.perform(get(upcoming(patient)).with(account(account, Role.RECEPTIONIST)));
  }

  private ResultActions identify(Patient patient, long account) throws Exception {
    return send(
        patient.getFirstName(),
        patient.getLastName(),
        patient.getCardIdentity(),
        patient.getEmail(),
        account);
  }

  private ResultActions send(String firstName, String lastName, int dni, String email, long account)
      throws Exception {
    return mockMvc.perform(
        post("/reception/patients/identify")
            .with(account(account, Role.RECEPTIONIST))
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                objectMapper.writeValueAsString(
                    Map.of(
                        "firstName", firstName,
                        "lastName", lastName,
                        "cardIdentity", dni,
                        "email", email))));
  }

  private static RequestPostProcessor account(long id, Role role) {
    var authentication = AppUserAuthentication.of("desk" + id + "@agenda.test", role);
    ((User) authentication.getPrincipal()).setId(id);
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    return SecurityMockMvcRequestPostProcessors.securityContext(context);
  }

  private void book(Patient patient, LocalDate date, String time, AppointmentStatus status) {
    Appointment appointment = new Appointment();
    appointment.setPatient(patient);
    appointment.setDentist(dentist);
    appointment.setDate(date);
    appointment.setTime(LocalTime.parse(time));
    appointment.setDurationMinutes(45);
    appointment.setTreatmentName("Control");
    appointment.setDescription(REASON);
    appointment.setStatus(status);
    appointments.saveAndFlush(appointment);
  }

  private Patient patient(String firstName, String lastName, int dni, String email) {
    Patient patient = new Patient();
    patient.setFirstName(firstName);
    patient.setLastName(lastName);
    patient.setCardIdentity(dni);
    patient.setEmail(email);
    patient.setRole(Role.PATIENT);
    patient.setPassword("unused");
    patient.setAdmissionDate(TODAY);
    return patients.saveAndFlush(patient);
  }
}
