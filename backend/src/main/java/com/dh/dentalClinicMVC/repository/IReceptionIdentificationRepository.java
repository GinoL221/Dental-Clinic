package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.entity.ReceptionIdentification;
import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

public interface IReceptionIdentificationRepository
    extends Repository<ReceptionIdentification, Long> {

  ReceptionIdentification save(ReceptionIdentification identification);

  /** When the live identification ends; empty when there is none. */
  @Query(
      "SELECT MAX(r.expiresAt) FROM ReceptionIdentification r "
          + "WHERE r.accountId = :accountId AND r.patientId = :patientId AND r.expiresAt > :now")
  Optional<LocalDateTime> findLiveExpiry(
      @Param("accountId") Long accountId,
      @Param("patientId") Long patientId,
      @Param("now") LocalDateTime now);

  @Modifying
  @Query(
      "DELETE FROM ReceptionIdentification r "
          + "WHERE r.accountId = :accountId AND r.expiresAt <= :now")
  void deleteExpired(@Param("accountId") Long accountId, @Param("now") LocalDateTime now);
}
