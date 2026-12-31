package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.entity.Treatment;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ITreatmentRepository extends JpaRepository<Treatment, Long> {

  // Row lock for catalogue writers. Native so that only the treatment row is locked.
  @Query(value = "SELECT id FROM treatments WHERE id = :id FOR UPDATE", nativeQuery = true)
  Optional<Long> lockById(@Param("id") Long id);

  // Serializes name writes within a specialty. Two renames to one name that lock only their own
  // rows deadlock on the unique index instead of one of them seeing the name taken.
  @Query(value = "SELECT id FROM specialties WHERE id = :id FOR UPDATE", nativeQuery = true)
  Optional<Long> lockSpecialtyById(@Param("id") Long id);

  // The specialty never changes, so it can be read before any lock.
  @Query("SELECT t.specialty.id FROM Treatment t WHERE t.id = :id")
  Optional<Long> findSpecialtyId(@Param("id") Long id);

  @Query(
      "SELECT COUNT(t) > 0 FROM Treatment t "
          + "WHERE t.specialty.id = :specialtyId AND LOWER(t.name) = LOWER(:name) "
          + "AND (:excludedId IS NULL OR t.id <> :excludedId)")
  boolean existsByName(
      @Param("specialtyId") Long specialtyId,
      @Param("name") String name,
      @Param("excludedId") @Nullable Long excludedId);

  boolean existsBySpecialtyId(Long specialtyId);

  @Query("SELECT t FROM Treatment t JOIN FETCH t.specialty s ORDER BY s.name, t.name, t.id")
  List<Treatment> findCatalogue();
}
