package com.dh.dentalClinicMVC.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dh.dentalClinicMVC.dto.PatientResponseDTO;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.service.IPatientService;
import com.dh.dentalClinicMVC.support.AppUserAuthentication;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * The phone is shown to ADMIN and to the patient who owns it, and to nobody else. Calls the
 * controller directly: method security is not the subject here.
 */
class PatientPhoneVisibilityTest {

  private static final String OWNER = "owner@visibility.test";

  private final IPatientService service = mock(IPatientService.class);
  private final PatientController controller = new PatientController(service);

  @ParameterizedTest
  @CsvSource({
    "ADMIN,admin@visibility.test,true",
    "PATIENT,owner@visibility.test,true",
    "PATIENT,other@visibility.test,false",
    "DENTIST,dentist@visibility.test,false",
    "RECEPTIONIST,desk@visibility.test,false"
  })
  void theListShowsThePhoneOnlyToAnAllowedReader(Role role, String email, boolean visible) {
    PatientResponseDTO dto =
        new PatientResponseDTO(1L, "Ana", "Paz", OWNER, 30111222, LocalDate.of(2030, 1, 1), null);
    dto.setPhone("11 1234-5678");
    when(service.findAllAsDTO()).thenReturn(List.of(dto));

    String phone = controller.findAll(AppUserAuthentication.of(email, role)).getFirst().getPhone();

    assertThat(phone).isEqualTo(visible ? "11 1234-5678" : null);
  }
}
