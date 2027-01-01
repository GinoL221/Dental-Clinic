package com.dh.dentalClinicMVC.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentUpdateDTO;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.IUserRepository;
import com.dh.dentalClinicMVC.service.ITreatmentService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.util.List;
import java.util.stream.Collectors;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Transactional;

/**
 * The demo treatment catalogue: its exact content and how seeding treats an existing database.
 *
 * <p>Same configuration as {@link DemoModeSeedAndProtectionTest}, so both share one application
 * context. One more cached context would evict others, and their {@code create-drop} drops the H2
 * database that the default test contexts share.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("prod")
@TestPropertySource(
    properties = {
      "spring.datasource.url=jdbc:h2:mem:demo-mode-prod-test;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
      "spring.datasource.username=sa",
      "spring.datasource.password=sa",
      "spring.datasource.driver-class-name=org.h2.Driver",
      "spring.flyway.enabled=false",
      "spring.jpa.hibernate.ddl-auto=create-drop",
      "spring.sql.init.mode=never",
      "app.jwt.secret=dGVzdFNlY3JldEtleUZvclRlc3RpbmdPbmx5MTIzNDU2Nzg=",
      "app.demo.enabled=true"
    })
class DemoTreatmentCatalogueTest {

  @Autowired private DemoSeedService demoSeedService;
  @Autowired private ITreatmentService treatmentService;
  @Autowired private IDentistRepository dentistRepository;
  @Autowired private IUserRepository userRepository;
  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private EntityManagerFactory entityManagerFactory;
  @Autowired private EntityManager entityManager;

  @BeforeEach
  void seededCatalogue() {
    deleteCatalogue();
    demoSeedService.seedIfEmpty();
  }

  @Test
  void demoSeedsExactlyTheApprovedCatalogueForTheFourDentists() {
    assertEquals(DemoCatalogueExpectation.ROWS, DemoCatalogueExpectation.rows(treatmentService));
  }

  @Test
  @Transactional
  void seedingRereadsSpecialtiesAlreadyLoadedInPersistenceContext() {
    deleteCatalogue();
    entityManager.clear();
    var dentist = dentistRepository.findByEmail("maria.gonzalez@dentalclinic.com").orElseThrow();
    dentist.getSpecialties().size();
    long specialty =
        jdbcTemplate.queryForObject(
            "SELECT id FROM specialties WHERE name = 'Ortodoncia'", Long.class);
    jdbcTemplate.update(
        "DELETE FROM dentist_specialty WHERE dentist_id = ? AND specialty_id = ?",
        dentist.getId(),
        specialty);
    demoSeedService.seedIfEmpty();
    entityManager.flush();
    assertEquals(
        0,
        jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM dentist_treatment dt JOIN treatments t ON t.id = dt.treatment_id WHERE dt.dentist_id = ? AND t.specialty_id = ?",
            Integer.class,
            dentist.getId(),
            specialty));
  }

  @Test
  void seedingAgainAddsNothing() {
    demoSeedService.seedIfEmpty();

    assertEquals(DemoCatalogueExpectation.ROWS, DemoCatalogueExpectation.rows(treatmentService));
    assertEquals(20, count("treatments"));
  }

  @Test
  void anExistingDemoDatabaseWithoutTreatmentsIsFilledWithoutAddingPeople() {
    deleteCatalogue();
    long users = userRepository.count();
    long dentists = dentistRepository.count();

    demoSeedService.seedIfEmpty();

    assertEquals(DemoCatalogueExpectation.ROWS, DemoCatalogueExpectation.rows(treatmentService));
    assertEquals(users, userRepository.count());
    assertEquals(dentists, dentistRepository.count());
  }

  @Test
  void whatAnAdministratorChangedSurvivesARestart() throws Exception {
    TreatmentResponseDTO consultation = find("Ortodoncia", "Consulta inicial");
    treatmentService.update(
        consultation.id(),
        new TreatmentUpdateDTO("Primera consulta", List.of(45), false, false, null));
    treatmentService.disableDentist(consultation.id(), consultation.dentists().getFirst().id());
    List<String> changed = DemoCatalogueExpectation.rows(treatmentService);

    demoSeedService.seedIfEmpty();

    assertEquals(changed, DemoCatalogueExpectation.rows(treatmentService));
  }

  @Test
  void listingTheWholeCatalogueTakesThreeQueries() {
    Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    statistics.setStatisticsEnabled(true);
    statistics.clear();

    assertEquals(20, treatmentService.findAll().size());

    // Treatments with their specialty, then all durations, then all enabled dentists.
    assertEquals(3, statistics.getPrepareStatementCount());
  }

  private TreatmentResponseDTO find(String specialty, String name) {
    return treatmentService.findAll().stream()
        .filter(t -> t.specialty().name().equals(specialty) && t.name().equals(name))
        .collect(Collectors.toList())
        .getFirst();
  }

  private void deleteCatalogue() {
    // Seeded appointments point at their treatment.
    jdbcTemplate.update("UPDATE appointments SET treatment_id = NULL");
    for (String table : List.of("dentist_treatment", "treatment_durations", "treatments")) {
      jdbcTemplate.update("DELETE FROM " + table);
    }
  }

  private int count(String table) {
    return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
  }
}
