package com.dh.dentalClinicMVC.controller;

import com.dh.dentalClinicMVC.dto.TreatmentResponseDTO;
import com.dh.dentalClinicMVC.dto.TreatmentResponseMapper;
import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.exception.StalePrincipalException;
import com.dh.dentalClinicMVC.repository.IDentistRepository;
import com.dh.dentalClinicMVC.repository.ITreatmentRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Prestaciones")
public class BookableTreatmentController {
  private final BookableTreatmentQuery query;

  public BookableTreatmentController(BookableTreatmentQuery query) {
    this.query = query;
  }

  @Operation(
      summary = "Prestaciones que se pueden reservar",
      description = "ADMIN y PATIENT ven las de reserva directa; DENTIST, las propias.")
  @GetMapping("/treatments/bookable")
  @PreAuthorize("hasAnyRole('ADMIN','DENTIST','PATIENT')")
  public List<BookableTreatment> bookable(Authentication auth) {
    return query.find(auth);
  }

  public record BookableTreatment(
      Long id,
      String name,
      TreatmentResponseDTO.SpecialtyRef specialty,
      List<Integer> durations,
      List<TreatmentResponseDTO.DentistRef> dentists) {}
}

@Service
class BookableTreatmentQuery {
  private final ITreatmentRepository treatments;
  private final IDentistRepository dentists;

  BookableTreatmentQuery(ITreatmentRepository treatments, IDentistRepository dentists) {
    this.treatments = treatments;
    this.dentists = dentists;
  }

  @Transactional(readOnly = true)
  public List<BookableTreatmentController.BookableTreatment> find(Authentication auth) {
    var roles = auth.getAuthorities().stream().map(a -> a.getAuthority()).distinct().toList();
    if (roles.size() != 1
        || !List.of("ROLE_ADMIN", "ROLE_DENTIST", "ROLE_PATIENT").contains(roles.get(0)))
      throw new com.dh.dentalClinicMVC.exception.InvalidPrincipalRoleException();
    Role role = Role.valueOf(roles.get(0).substring(5));
    Long own =
        role == Role.DENTIST
            ? dentists.findByEmail(auth.getName()).orElseThrow(StalePrincipalException::new).getId()
            : null;
    return treatments.findCatalogue().stream()
        .filter(t -> t.isActive() && (role == Role.DENTIST || t.isDirectBooking()))
        .map(TreatmentResponseMapper::toDTO)
        .map(
            t ->
                new BookableTreatmentController.BookableTreatment(
                    t.id(),
                    t.name(),
                    t.specialty(),
                    t.durations(),
                    t.dentists().stream().filter(d -> own == null || own.equals(d.id())).toList()))
        .filter(t -> !t.dentists().isEmpty())
        .toList();
  }
}
