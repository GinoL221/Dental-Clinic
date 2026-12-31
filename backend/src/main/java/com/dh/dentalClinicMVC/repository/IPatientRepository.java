package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.entity.Patient;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface IPatientRepository extends JpaRepository<Patient, Long> {
  Optional<Patient> findByCardIdentity(Integer cardIdentity);

  Optional<Patient> findByEmail(String email);

  /** Patterns are lower-case LIKE prefixes with their wildcards already escaped with {@code !}. */
  @Query(
      "SELECT p FROM Patient p"
          + " WHERE LOWER(p.firstName) LIKE :firstName ESCAPE '!'"
          + " AND LOWER(p.lastName) LIKE :lastName ESCAPE '!'"
          + " ORDER BY p.lastName, p.firstName, p.id")
  List<Patient> findByNamePrefixes(
      @Param("firstName") String firstName, @Param("lastName") String lastName, Limit limit);
}
