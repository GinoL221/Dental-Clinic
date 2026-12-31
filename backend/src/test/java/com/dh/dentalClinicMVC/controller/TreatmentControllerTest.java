package com.dh.dentalClinicMVC.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.anonymous;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.dh.dentalClinicMVC.dto.TreatmentRequestDTO;
import com.dh.dentalClinicMVC.entity.Dentist;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.Specialty;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.ISpecialtyRepository;
import com.dh.dentalClinicMVC.service.ITreatmentService;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import com.dh.dentalClinicMVC.support.WithMockAppUser;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * The administration's treatment catalogue and the dentists enabled for each treatment. Without a
 * test transaction, so every assertion reads what the request actually committed.
 */
@SpringBootTest(
    properties = {
      "app.rate-limit.auth.enabled=false",
      "spring.datasource.url=jdbc:h2:mem:treatments;DB_CLOSE_DELAY=-1"
    })
@AutoConfigureMockMvc
@WithMockAppUser(role = Role.ADMIN)
class TreatmentControllerTest {

  private static final String DUPLICATE_NAME =
      "Ya existe una prestación con ese nombre en la especialidad. Usá otro nombre o editá la"
          + " existente, aunque esté desactivada";

  @Autowired private MockMvc mockMvc;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private ISpecialtyRepository specialtyRepository;
  @Autowired private ITreatmentService treatmentService;

  private long orthodontics;
  private long surgery;

  @BeforeEach
  void setUp() {
    cleanDatabase();
    orthodontics = specialty("Ortodoncia");
    surgery = specialty("Cirugía");
  }

  @AfterEach
  void cleanDatabase() {
    for (String table :
        List.of(
            "dentist_treatment",
            "treatment_durations",
            "treatments",
            "dentist_specialty",
            "dentists",
            "users",
            "specialties")) {
      jdbcTemplate.update("DELETE FROM " + table);
    }
  }

  @Test
  void createsAnActiveTreatmentWithSortedDurations() throws Exception {
    String body =
        create("  Control de ortodoncia  ", orthodontics, "[60,30]", false)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();

    long id = JsonPath.<Number>read(body, "$.id").longValue();
    mockMvc
        .perform(get("/treatments"))
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    "[{\"id\":%d,\"name\":\"Control de ortodoncia\",\"specialty\":{\"id\":%d,\"name\":\"Ortodoncia\"},\"durations\":[30,60],\"directBooking\":false,\"active\":true,\"dentists\":[]}]"
                        .formatted(id, orthodontics),
                    JsonCompareMode.STRICT));
    assertEquals(
        "{\"id\":%d,\"name\":\"Control de ortodoncia\",\"specialty\":{\"id\":%d,\"name\":\"Ortodoncia\"},\"durations\":[30,60],\"directBooking\":false,\"active\":true,\"dentists\":[]}"
            .formatted(id, orthodontics),
        body);
  }

  @Test
  void listsInactiveTreatmentsAndEnabledDentistsWithOnlyIdAndName() throws Exception {
    long braces = treatment("Brackets", orthodontics, "[90]", true);
    long extraction = treatment("Extracción", surgery, "[45]", false);
    long zoe = dentist(1, "Zoe", "Paz", orthodontics);
    long ana = dentist(2, "Ana", "Acosta", orthodontics);
    enable(braces, zoe).andExpect(status().isNoContent());
    enable(braces, ana).andExpect(status().isNoContent());
    edit(braces, "Brackets", "[90]", true, false).andExpect(status().isOk());

    mockMvc
        .perform(get("/treatments"))
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    ("[{\"id\":%d,\"name\":\"Extracción\",\"specialty\":{\"id\":%d,\"name\":\"Cirugía\"},\"durations\":[45],\"directBooking\":false,\"active\":true,\"dentists\":[]},"
                            + "{\"id\":%d,\"name\":\"Brackets\",\"specialty\":{\"id\":%d,\"name\":\"Ortodoncia\"},\"durations\":[90],\"directBooking\":true,\"active\":false,\"dentists\":["
                            + "{\"id\":%d,\"firstName\":\"Ana\",\"lastName\":\"Acosta\"},{\"id\":%d,\"firstName\":\"Zoe\",\"lastName\":\"Paz\"}]}]")
                        .formatted(extraction, surgery, braces, orthodontics, ana, zoe),
                    JsonCompareMode.STRICT));
  }

  @Test
  void editsNameDurationsBookingAndStateButNeverTheSpecialty() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", true);
    String expected =
        "{\"id\":%d,\"name\":\"Control anual\",\"specialty\":{\"id\":%d,\"name\":\"Ortodoncia\"},\"durations\":[30,45],\"directBooking\":false,\"active\":false,\"dentists\":[]}"
            .formatted(id, orthodontics);

    send(
            put("/treatments/{id}", id),
            "{\"name\":\" Control anual \",\"durations\":[45,30],\"directBooking\":false,\"active\":false}")
        .andExpect(status().isOk())
        .andExpect(content().json(expected, JsonCompareMode.STRICT));

    mockMvc
        .perform(get("/treatments"))
        .andExpect(content().json("[" + expected + "]", JsonCompareMode.STRICT));

    // Reactivating it, keeping its own name in another case, is not a duplicate.
    edit(id, "CONTROL ANUAL", "[30]", true, true)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("CONTROL ANUAL"))
        .andExpect(jsonPath("$.active").value(true));
  }

  @Test
  void rejectsAnyExplicitSpecialtyOnEditWithoutChangingStoredFields() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", true);
    long dentist = dentist(1, "Ana", "Paz", orthodontics);
    enable(id, dentist).andExpect(status().isNoContent());
    String before =
        mockMvc.perform(get("/treatments")).andReturn().getResponse().getContentAsString();

    for (String specialtyId :
        List.of("null", Long.toString(orthodontics), Long.toString(surgery))) {
      send(
              put("/treatments/{id}", id),
              "{\"name\":\"Otra\",\"specialtyId\":%s,\"durations\":[45,60],\"directBooking\":false,\"active\":false}"
                  .formatted(specialtyId))
          .andExpect(status().isBadRequest())
          .andExpect(
              jsonPath("$.fieldErrors.specialtyId")
                  .value("La especialidad de una prestación no se puede cambiar"));
      mockMvc
          .perform(get("/treatments"))
          .andExpect(status().isOk())
          .andExpect(content().json(before, JsonCompareMode.STRICT));
    }
  }

  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      textBlock =
          """
          "name":"  ","durations":[30],"directBooking":false | name: El nombre de la prestación no puede estar vacío
          "durations":[30],"directBooking":false | name: El nombre de la prestación no puede estar vacío
          "name":"A","durations":[],"directBooking":false | durations: Indicá al menos una duración
          "name":"A","directBooking":false | durations: Indicá al menos una duración
          "name":"A","durations":[30,30],"directBooking":false | No repitas duraciones
          "name":"A","durations":[15],"directBooking":false | Las duraciones permitidas son 30, 45, 60 y 90 minutos
          "name":"A","durations":[null],"directBooking":false | Las duraciones permitidas son 30, 45, 60 y 90 minutos
          "name":"A","durations":[30,60],"directBooking":true | Una prestación con reserva directa admite una sola duración
          "name":"A","durations":[30] | directBooking: Indicá si admite reserva directa
          """)
  void rejectsAnInvalidBody(String fields, String message) throws Exception {
    long id = treatment("Control", orthodontics, "[45]", true);
    List<String> before = storedRows();

    send(post("/treatments"), "{%s,\"specialtyId\":%d}".formatted(fields, orthodontics))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(message));
    send(put("/treatments/{id}", id), "{%s,\"active\":false}".formatted(fields))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(message));

    assertEquals(before, storedRows());
  }

  @Test
  void rejectsANameOverAHundredCharacters() throws Exception {
    create("a".repeat(101), orthodontics, "[30]", false)
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message")
                .value("name: El nombre de la prestación admite hasta 100 caracteres"));
    create("  " + "a".repeat(100) + "  ", orthodontics, "[30]", false)
        .andExpect(status().isCreated());
  }

  @Test
  void requiresTheSpecialtyOnCreationAndTheStateOnEdit() throws Exception {
    long id = treatment("Control", orthodontics, "[45]", true);
    List<String> before = storedRows();

    send(post("/treatments"), "{\"name\":\"A\",\"durations\":[30],\"directBooking\":false}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("specialtyId: La especialidad es obligatoria"));
    send(put("/treatments/{id}", id), "{\"name\":\"A\",\"durations\":[30],\"directBooking\":false}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("active: Indicá si la prestación está activa"));

    assertEquals(before, storedRows());
  }

  @Test
  void answersNotFoundForMissingTreatmentDentistOrSpecialty() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    long dentist = dentist(1, "Ana", "Paz", orthodontics);
    List<String> before = storedRows();

    create("Otra", 9999, "[30]", false)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Especialidad no encontrada con id: 9999"));
    edit(9999, "Otra", "[30]", false, true)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Prestación no encontrada con id: 9999"));
    for (var call : List.of(put(url(9999, dentist)), delete(url(9999, dentist)))) {
      mockMvc
          .perform(call)
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.message").value("Prestación no encontrada con id: 9999"));
    }
    for (var call : List.of(put(url(id, 9999)), delete(url(id, 9999)))) {
      mockMvc
          .perform(call)
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.message").value("Dentista no encontrado con id: 9999"));
    }

    assertEquals(before, storedRows());
  }

  @Test
  void theNameIsUniqueWithinItsSpecialtyWhateverItsCaseAndSpaces() throws Exception {
    treatment("Control", orthodontics, "[30]", false);
    long other = treatment("Retenedor", orthodontics, "[30]", false);
    List<String> before = storedRows();

    create("  cONTROL ", orthodontics, "[45]", false)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DUPLICATE_NAME));
    edit(other, " control", "[45]", false, true)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value(DUPLICATE_NAME));
    assertEquals(before, storedRows());

    create("Control", surgery, "[30]", false).andExpect(status().isCreated());
  }

  @Test
  void unusualSpacesNeitherMakeNorChangeAName() throws Exception {
    create("\u00a0\u202f", orthodontics, "[30]", true)
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.message").value("name: El nombre de la prestación no puede estar vacío"));
    create("\u00a0Control\u00a0 mensual ", orthodontics, "[30]", true)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.name").value("Control mensual"));
    create("control mensual", orthodontics, "[30]", true).andExpect(status().isConflict());
  }

  @Test
  void theServiceItselfRequiresADuration() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            treatmentService.save(
                new TreatmentRequestDTO("Control", orthodontics, List.of(), true)));
    assertEquals(0, jdbcTemplate.queryForObject("SELECT COUNT(*) FROM treatments", Integer.class));
  }

  @Test
  void dentistsWithoutAStoredNameDoNotBreakTheCatalogue() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", true);
    long unnamed = dentist(1, null, null, orthodontics);
    long named = dentist(2, "Ana", "Paz", orthodontics);
    enable(id, unnamed).andExpect(status().isNoContent());
    enable(id, named).andExpect(status().isNoContent());

    mockMvc
        .perform(get("/treatments"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].dentists[0].id").value(named))
        .andExpect(jsonPath("$[0].dentists[1].id").value(unnamed));
  }

  @Test
  void enablingAndDisablingAreIdempotent() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    long dentist = dentist(1, "Ana", "Paz", orthodontics);

    enable(id, dentist).andExpect(status().isNoContent());
    enable(id, dentist).andExpect(status().isNoContent());
    assertEquals(1, enabledRows());

    mockMvc.perform(delete(url(id, dentist))).andExpect(status().isNoContent());
    mockMvc.perform(delete(url(id, dentist))).andExpect(status().isNoContent());
    assertEquals(0, enabledRows());
  }

  @Test
  void anInactiveTreatmentCanBeEnabled() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    edit(id, "Control", "[30]", false, false).andExpect(status().isOk());

    enable(id, dentist(1, "Ana", "Paz", orthodontics)).andExpect(status().isNoContent());

    assertEquals(1, enabledRows());
  }

  @Test
  void enablingRequiresTheSpecialty() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    long dentist = dentist(1, "Ana", "Paz", surgery);

    enable(id, dentist)
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value(
                    "El odontólogo no tiene la especialidad de esta prestación. Asignásela antes de"
                        + " habilitarlo"));

    assertEquals(0, enabledRows());
  }

  @Test
  void aSpecialtyIsUnassignedOnlyAfterDisablingItsTreatments() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    long dentist = dentist(1, "Ana", "Paz", orthodontics, surgery);
    enable(id, dentist).andExpect(status().isNoContent());

    unassign(dentist, orthodontics)
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value(
                    "El odontólogo tiene prestaciones habilitadas de esta especialidad."
                        + " Deshabilitalas antes de quitársela"));
    assertEquals(2, assignedSpecialties(dentist));
    assertEquals(1, enabledRows());

    // A specialty without enabled treatments is not held back by the other one.
    unassign(dentist, surgery).andExpect(status().isNoContent());

    mockMvc.perform(delete(url(id, dentist))).andExpect(status().isNoContent());
    unassign(dentist, orthodontics).andExpect(status().isNoContent());
    assertEquals(0, assignedSpecialties(dentist));
  }

  @Test
  void aSpecialtyWithTreatmentsCannotBeDeleted() throws Exception {
    treatment("Control", orthodontics, "[30]", false);

    mockMvc
        .perform(delete("/specialties/{id}", orthodontics))
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value(
                    "No se puede eliminar la especialidad porque tiene prestaciones. Conservala y"
                        + " desactivá las prestaciones que ya no se ofrezcan"));

    assertEquals(true, specialtyRepository.existsById(orthodontics));
  }

  @Test
  void deletingADentistRemovesTheirEnabledTreatments() throws Exception {
    long id = treatment("Control", orthodontics, "[30]", false);
    long dentist = dentist(1, "Ana", "Paz", orthodontics);
    enable(id, dentist).andExpect(status().isNoContent());

    mockMvc.perform(delete("/dentists/{id}", dentist)).andExpect(status().isNoContent());

    assertEquals(0, enabledRows());
    mockMvc.perform(get("/treatments")).andExpect(jsonPath("$[0].dentists").isEmpty());
  }

  @ParameterizedTest
  @EnumSource(
      value = Role.class,
      names = {"RECEPTIONIST", "DENTIST", "PATIENT"})
  void onlyAdministrationReachesTheCatalogue(Role role) throws Exception {
    for (var call : catalogueCalls()) {
      mockMvc
          .perform(call.with(authentication(AppUserAuthentication.of("role@test.com", role))))
          .andExpect(status().isForbidden());
    }
  }

  @Test
  void anonymousVisitorsDoNotReachTheCatalogue() throws Exception {
    for (var call : catalogueCalls()) {
      mockMvc.perform(call.with(anonymous())).andExpect(status().isUnauthorized());
    }
  }

  private static List<MockHttpServletRequestBuilder> catalogueCalls() {
    String body = "{}";
    return List.of(
        get("/treatments"),
        post("/treatments").contentType(MediaType.APPLICATION_JSON).content(body),
        put("/treatments/1").contentType(MediaType.APPLICATION_JSON).content(body),
        put("/treatments/1/dentists/1"),
        delete("/treatments/1/dentists/1"));
  }

  private ResultActions send(MockHttpServletRequestBuilder call, String json) throws Exception {
    return mockMvc.perform(call.contentType(MediaType.APPLICATION_JSON).content(json));
  }

  private ResultActions create(String name, long specialtyId, String durations, boolean direct)
      throws Exception {
    return send(
        post("/treatments"),
        "{\"name\":\"%s\",\"specialtyId\":%d,\"durations\":%s,\"directBooking\":%s}"
            .formatted(name, specialtyId, durations, direct));
  }

  private ResultActions edit(long id, String name, String durations, boolean direct, boolean active)
      throws Exception {
    return send(
        put("/treatments/{id}", id),
        "{\"name\":\"%s\",\"durations\":%s,\"directBooking\":%s,\"active\":%s}"
            .formatted(name, durations, direct, active));
  }

  private long treatment(String name, long specialtyId, String durations, boolean direct)
      throws Exception {
    String body =
        create(name, specialtyId, durations, direct)
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.<Number>read(body, "$.id").longValue();
  }

  private static String url(long treatmentId, long dentistId) {
    return "/treatments/" + treatmentId + "/dentists/" + dentistId;
  }

  private ResultActions enable(long treatmentId, long dentistId) throws Exception {
    return mockMvc.perform(put(url(treatmentId, dentistId)));
  }

  private ResultActions unassign(long dentistId, long specialtyId) throws Exception {
    return mockMvc.perform(
        delete("/specialties/dentists/{d}/specialties/{s}", dentistId, specialtyId));
  }

  private long specialty(String name) {
    Specialty specialty = new Specialty();
    specialty.setName(name);
    return specialtyRepository.save(specialty).getId();
  }

  private long dentist(int number, String firstName, String lastName, long... specialtyIds) {
    Dentist dentist = new Dentist();
    dentist.setFirstName(firstName);
    dentist.setLastName(lastName);
    dentist.setEmail("dentist" + number + "@treatments.test");
    dentist.setRole(Role.DENTIST);
    dentist.setRegistrationNumber(number);
    for (long specialtyId : specialtyIds) {
      dentist.getSpecialties().add(specialtyRepository.findById(specialtyId).orElseThrow());
    }
    return dentistRepository.save(dentist).getId();
  }

  private int enabledRows() {
    return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM dentist_treatment", Integer.class);
  }

  private int assignedSpecialties(long dentistId) {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM dentist_specialty WHERE dentist_id = ?", Integer.class, dentistId);
  }

  private List<String> storedRows() {
    return List.of(
        jdbcTemplate.queryForList("SELECT * FROM treatments ORDER BY id").toString(),
        jdbcTemplate
            .queryForList("SELECT * FROM treatment_durations ORDER BY treatment_id, minutes")
            .toString(),
        jdbcTemplate.queryForList("SELECT * FROM dentist_treatment").toString());
  }
}
