package com.dh.dentalClinicMVC.repository;

import com.dh.dentalClinicMVC.entity.Role;
import com.dh.dentalClinicMVC.entity.User;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface IUserRepository extends JpaRepository<User, Long> {
  Optional<User> findByEmail(String email);

  boolean existsByEmailIgnoreCase(String email);

  List<User> findByRoleOrderByLastNameAscFirstNameAscIdAsc(Role role);

  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      value =
          "UPDATE users SET token_version = token_version + 1"
              + " WHERE id = :id AND token_version = :tokenVersion",
      nativeQuery = true)
  int revokeSession(@Param("id") Long id, @Param("tokenVersion") int tokenVersion);

  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      value =
          "UPDATE users SET password = :password, must_change_password = FALSE,"
              + " token_version = token_version + 1"
              + " WHERE id = :id AND token_version = :tokenVersion",
      nativeQuery = true)
  int changePasswordIfCurrent(
      @Param("id") Long id,
      @Param("tokenVersion") int tokenVersion,
      @Param("password") String encodedPassword);

  /**
   * Stores a new temporary password only if no other write bumped the token version since the
   * caller read the account. Returns the number of rows changed: 0 means it was overtaken.
   *
   * <p>Native on purpose: a JPQL bulk update of this JOINED hierarchy first reads the ids with a
   * shared lock, and two concurrent resets deadlock.
   */
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      value =
          "UPDATE users SET password = :password, must_change_password = TRUE,"
              + " token_version = token_version + 1"
              + " WHERE id = :id AND role = 'RECEPTIONIST' AND token_version = :tokenVersion",
      nativeQuery = true)
  int replaceWithTemporaryPassword(
      @Param("id") Long id,
      @Param("tokenVersion") int tokenVersion,
      @Param("password") String encodedPassword);
}
