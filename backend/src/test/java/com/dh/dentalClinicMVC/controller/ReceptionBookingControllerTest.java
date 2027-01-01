package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.mockito.Mockito.doAnswer;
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
import com.dh.dentalClinicMVC.service.impl.AppointmentScheduleGuard;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Slots and bookings reception makes for an identified patient (REC-14, REC-16, AUD-02). */
@SpringBootTest(
    properties = {
      "app.rate-limit.auth.enabled=false",
      "app.rate-limit.reception-patients.enabled=false"
    })
@AutoConfigureMockMvc
@Transactional
class ReceptionBookingControllerTest {

  private static final String REASON = "private reason";
  private static final LocalDate TODAY = LocalDate.of(2031, 3, 4);
  private static final LocalDateTime NOW = TODAY.atTime(10, 0);
  private static final long DESK = 901;

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private IAppointmentRepository appointments;
  @Autowired private IDentistRepository dentists;
  @Autowired private IPatientRepository patients;
  @Autowired private JdbcTemplate jdbcTemplate;
  @MockitoBean private ClinicClock clinicClock;
  @MockitoSpyBean private AppointmentScheduleGuard scheduleGuard;

  private Dentist dentist;
  private Dentist second;
  private long treatment;
  private Patient ana;
  private Patient luis;

  @BeforeEach
  void setUp() {
    at(NOW);
    dentist = dentist("Eva", "Ruiz", 7701);
    second = dentist("Ada", "Zárate", 7702);
    treatment =
        BookingTreatmentFixture.createWithDuration(
            jdbcTemplate, "Desk control", 45, dentist.getId(), second.getId());
    ana = patient("Ana", "Paz", 30111222, "ana@agenda.test");
    luis = patient("Luis", "Sosa", 30111333, "luis@agenda.test");
  }

  // --- the first free times (REC-16) ---

  @Test
  void offersTheThreeFirstStartsWithEveryFreeDentistAndSkipsThePatientsOwnAppointments()
      throws Exception {
    // Now is 10:00. Eva is busy until 10:45 and the patient from 11:30 with somebody else.
    book(luis, TODAY, "10:00", AppointmentStatus.SCHEDULED);
    book(luis, TODAY, "11:00", AppointmentStatus.CANCELLED);
    identify(ana, DESK).andExpect(status().isOk());

    slots(ana)
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(jsonPath("$.durationMinutes").value(45))
        .andExpect(jsonPath("$.searchedUntil").value("2031-04-03"))
        .andExpect(jsonPath("$.options[*].time", contains("10:00", "10:15", "10:30")))
        .andExpect(jsonPath("$.options[0].date").value("2031-03-04"))
        .andExpect(jsonPath("$.options[0].dentists[*].lastName", contains("Zárate")));
    slots(ana, "after", "10:30")
        .andExpect(jsonPath("$.options[*].time", contains("10:45", "11:00", "11:15")))
        .andExpect(jsonPath("$.options[0].dentists[*].lastName", contains("Ruiz", "Zárate")));
    slots(ana, "dentistId", String.valueOf(dentist.getId()))
        .andExpect(jsonPath("$.options[*].time", contains("10:45", "11:00", "11:15")));
    identify(luis, DESK).andExpect(status().isOk());
    slots(luis).andExpect(jsonPath("$.options[*].time", contains("10:45", "11:00", "11:15")));
  }

  @Test
  void theMorningEndsAtOneAndTheSearchCrossesDaysAndWeekends() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    LocalDate friday = LocalDate.of(2031, 3, 7);

    slots(ana, "period", "AFTERNOON")
        .andExpect(jsonPath("$.options[*].time", contains("13:00", "13:15", "13:30")));
    slots(ana, "period", "MORNING", "from", friday.toString(), "after", "12:30")
        .andExpect(jsonPath("$.options[*].time", contains("12:45", "08:00", "08:15")))
        .andExpect(
            jsonPath("$.options[*].date", contains("2031-03-07", "2031-03-10", "2031-03-10")));
    slots(ana, "from", friday.toString(), "after", "17:00")
        .andExpect(jsonPath("$.options[*].time", contains("17:15", "08:00", "08:15")));
  }

  @Test
  void continuingOnAnotherDayDoesNotExtendTheSearch() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    slots(ana, "afterDate", "2031-04-03", "after", "17:00")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.searchedUntil").value("2031-04-03"))
        .andExpect(jsonPath("$.options[*].date", contains("2031-04-03")))
        .andExpect(jsonPath("$.options[*].time", contains("17:15")));
    slots(ana, "afterDate", "2031-04-03", "after", "17:15")
        .andExpect(jsonPath("$.options").isEmpty());
    slots(ana, "afterDate", "2031-04-04", "after", "08:00").andExpect(status().isBadRequest());
    slots(ana, "afterDate", "2031-03-03", "after", "08:00").andExpect(status().isBadRequest());
    slots(ana, "afterDate", "2031-03-07").andExpect(status().isBadRequest());
  }

  @Test
  void marksTheStartsThatNeedTheNotice() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    slots(ana, "after", "10:30")
        .andExpect(jsonPath("$.options[*].lateNotice", contains(true, false, false)));
  }

  @Test
  void theSearchRejectsAPastDayAndATreatmentReceptionCannotBook() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    slots(ana, "from", "2031-03-03").andExpect(status().isBadRequest());
    slots(ana, "period", "NIGHT").andExpect(status().isBadRequest());
    jdbcTemplate.update("UPDATE treatments SET direct_booking = false WHERE id = ?", treatment);
    slots(ana).andExpect(status().isConflict());
  }

  @Test
  void treatmentsListOnlyWhatReceptionCanBook() throws Exception {
    long indicated =
        BookingTreatmentFixture.create(jdbcTemplate, "Desk indicated", dentist.getId());
    jdbcTemplate.update("UPDATE treatments SET direct_booking = false WHERE id = ?", indicated);

    mockMvc
        .perform(get("/reception/treatments").with(account(DESK, Role.RECEPTIONIST)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.name == 'Desk control')].durationMinutes").value(45))
        .andExpect(jsonPath("$[?(@.name == 'Desk control')].dentists.length()").value(2))
        .andExpect(jsonPath("$[?(@.name == 'Desk indicated')]").isEmpty());
  }

  // --- booking (REC-09, REC-14, AUD-02) ---

  @ParameterizedTest
  @CsvSource({"RECEPTIONIST,PHONE", "RECEPTIONIST,COUNTER", "ADMIN,PHONE"})
  void booksAndRecordsWhoAskedAndThroughWhichChannel(Role role, String channel) throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    Map<String, Object> body = booking(TODAY.plusDays(1), "09:00");
    body.put("channel", channel);

    String json =
        reserve(ana, role, body)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    long id = objectMapper.readTree(json).get("id").asLong();

    Appointment saved = appointments.findById(id).orElseThrow();
    assertThat(saved.getPatient().getId()).isEqualTo(ana.getId());
    assertThat(saved.getStatus()).isEqualTo(AppointmentStatus.SCHEDULED);
    assertThat(saved.getDurationMinutes()).isEqualTo(45);
    assertThat(saved.getTreatmentName()).isEqualTo("Desk control");
    assertThat(saved.getDescription()).isNull();
    assertThat(
            jdbcTemplate.queryForMap(
                "SELECT * FROM appointment_events WHERE appointment_id = ?", id))
        .containsEntry("action", "CREATED")
        .containsEntry("actor_user_id", DESK)
        .containsEntry("actor_role", role.name())
        .containsEntry("requested_by", "PATIENT")
        .containsEntry("channel", channel);
  }

  @Test
  void withoutALiveIdentificationNothingIsOfferedOrBooked() throws Exception {
    slots(ana).andExpect(status().isForbidden());
    reserve(ana, Role.RECEPTIONIST, booking(TODAY.plusDays(1), "09:00"))
        .andExpect(status().isForbidden());

    identify(ana, DESK).andExpect(status().isOk());
    at(NOW.plusMinutes(30));
    reserve(ana, Role.RECEPTIONIST, booking(TODAY.plusDays(1), "09:00"))
        .andExpect(status().isForbidden());
    assertThat(stored()).isZero();
  }

  @Test
  void underSixtyMinutesTheNoticeIsRequired() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    Map<String, Object> late = booking(TODAY, "10:45");
    reserve(ana, Role.RECEPTIONIST, late)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors.lateNoticeGiven").exists());
    assertThat(stored()).isZero();

    late.put("lateNoticeGiven", true);
    reserve(ana, Role.RECEPTIONIST, late).andExpect(status().isCreated());
    // Exactly 60 minutes ahead needs no notice.
    identify(luis, DESK).andExpect(status().isOk());
    Map<String, Object> exact = booking(TODAY, "11:00");
    exact.put("dentistId", second.getId());
    reserve(luis, Role.RECEPTIONIST, exact).andExpect(status().isCreated());
  }

  @Test
  void deletedPatientWithStaleIdentificationCannotSearchOrBook() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    patients.delete(ana);
    patients.flush();

    slots(ana).andExpect(status().isForbidden());
    reserve(ana, Role.RECEPTIONIST, booking(TODAY.plusDays(1), "09:00"))
        .andExpect(status().isForbidden());
    assertThat(stored()).isZero();
  }

  @Test
  void theStartCannotPassBetweenScheduleValidationAndConfirmation() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    // Initial identification, schedule validation, then final confirmation.
    when(clinicClock.now()).thenReturn(NOW, NOW, NOW.plusSeconds(1));
    var body = booking(TODAY, "10:00");
    body.put("lateNoticeGiven", true);
    reserve(ana, Role.RECEPTIONIST, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("La hora seleccionada ya pasó"));
    assertThat(stored()).isZero();
  }

  @Test
  void noticeUsesTheStoredMinuteRatherThanSubmittedSeconds() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    at(NOW.plusSeconds(1));
    reserve(ana, Role.RECEPTIONIST, booking(TODAY, "11:00:30"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors.lateNoticeGiven").exists());
    assertThat(stored()).isZero();
  }

  @Test
  void identificationExpiryDuringLockWaitRejectsBooking() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    doAnswer(
            invocation -> {
              Object result = invocation.callRealMethod();
              at(NOW.plusMinutes(30));
              return result;
            })
        .when(scheduleGuard)
        .lockTreatment(treatment);
    reserve(ana, Role.RECEPTIONIST, booking(TODAY.plusDays(1), "09:00"))
        .andExpect(status().isForbidden());
    assertThat(stored()).isZero();
  }

  @Test
  void noticeIsRecheckedAfterLockWait() throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    doAnswer(
            invocation -> {
              Object result = invocation.callRealMethod();
              at(NOW.plusSeconds(1));
              return result;
            })
        .when(scheduleGuard)
        .lockTreatment(treatment);
    reserve(ana, Role.RECEPTIONIST, booking(TODAY, "11:00"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors.lateNoticeGiven").exists());
    assertThat(stored()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"RECEPTIONIST", "ADMIN"})
  void neitherRoleCanBookAnIndicatedTreatment(Role role) throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    jdbcTemplate.update("UPDATE treatments SET direct_booking = false WHERE id = ?", treatment);
    reserve(ana, role, booking(TODAY.plusDays(1), "09:00")).andExpect(status().isConflict());
    assertThat(stored()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"RECEPTIONIST", "ADMIN"})
  void multipleDurationsRequireADentistEvenForDirectBooking(Role role) throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    jdbcTemplate.update(
        "INSERT INTO treatment_durations (treatment_id, minutes) VALUES (?, 30)", treatment);

    mockMvc
        .perform(get("/reception/treatments").with(account(DESK, role)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.id == " + treatment + ")]").isEmpty());
    mockMvc
        .perform(
            get("/reception/patients/{id}/slots", ana.getId())
                .param("treatmentId", String.valueOf(treatment))
                .with(account(DESK, role)))
        .andExpect(status().isConflict());
    reserve(ana, role, booking(TODAY.plusDays(1), "09:00"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Elegí una duración para la prestación."));
    assertThat(stored()).isZero();
  }

  @Test
  void aTakenTimeIsRefusedAndNothingIsStored() throws Exception {
    book(luis, TODAY.plusDays(1), "09:00", AppointmentStatus.SCHEDULED);
    identify(ana, DESK).andExpect(status().isOk());
    int before = stored();

    reserve(ana, Role.RECEPTIONIST, booking(TODAY.plusDays(1), "09:30"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors").doesNotExist());
    assertThat(stored()).isEqualTo(before);
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "ONLINE", "EMAIL"})
  void theChannelIsPhoneOrCounter(String channel) throws Exception {
    identify(ana, DESK).andExpect(status().isOk());
    Map<String, Object> body = booking(TODAY.plusDays(1), "09:00");
    if (channel.isEmpty()) {
      body.remove("channel");
    } else {
      body.put("channel", channel);
    }
    reserve(ana, Role.RECEPTIONIST, body).andExpect(status().isBadRequest());
    assertThat(stored()).isZero();
  }

  private void at(LocalDateTime now) {
    when(clinicClock.now()).thenReturn(now);
  }

  private ResultActions slots(Patient patient, String... params) throws Exception {
    var request =
        get("/reception/patients/{id}/slots", patient.getId())
            .param("treatmentId", String.valueOf(treatment))
            .with(account(DESK, Role.RECEPTIONIST));
    for (int i = 0; i < params.length; i += 2) {
      request.param(params[i], params[i + 1]);
    }
    return mockMvc.perform(request);
  }

  private Map<String, Object> booking(LocalDate date, String time) {
    Map<String, Object> body = new HashMap<>();
    body.put("treatmentId", treatment);
    body.put("dentistId", dentist.getId());
    body.put("date", date.toString());
    body.put("time", time);
    body.put("channel", "PHONE");
    return body;
  }

  private ResultActions reserve(Patient patient, Role role, Map<String, Object> body)
      throws Exception {
    return mockMvc.perform(
        post("/reception/patients/{id}/appointments", patient.getId())
            .with(account(DESK, role))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private int stored() {
    return jdbcTemplate.queryForObject(
        "SELECT (SELECT COUNT(*) FROM appointments) + (SELECT COUNT(*) FROM appointment_events)",
        Integer.class);
  }

  private Dentist dentist(String firstName, String lastName, int registration) {
    Dentist created = new Dentist();
    created.setFirstName(firstName);
    created.setLastName(lastName);
    created.setEmail("dentist" + registration + "@agenda.test");
    created.setRole(Role.DENTIST);
    created.setRegistrationNumber(registration);
    return dentists.saveAndFlush(created);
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
