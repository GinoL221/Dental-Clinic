package com.dh.dentalClinicMVC.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import lombok.*;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

@Entity
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter
@Inheritance(strategy = InheritanceType.JOINED)
@DiscriminatorColumn(name = "user_type")
@Table(
    name = "users",
    uniqueConstraints = {@UniqueConstraint(name = "uk_user_email", columnNames = "email")},
    indexes = {@Index(name = "idx_user_email", columnList = "email")})
public class User implements UserDetails {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  private String firstName;
  private String lastName;

  @Column(unique = true, nullable = false)
  private String email;

  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private String password;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false)
  private Role role;

  @Column(name = "must_change_password", nullable = false)
  @Builder.Default
  private boolean mustChangePassword = false;

  @Column(name = "token_version", nullable = false)
  @Builder.Default
  private int tokenVersion = 0;

  @Transient private String temporaryPassword;

  /**
   * user_type (JOINED discriminator) and role are two encodings of the user kind; the database
   * CHECK (V4) only runs in prod, so the entity itself rejects an inconsistent combination in every
   * profile.
   */
  @PrePersist
  @PreUpdate
  private void validateRoleMatchesUserType() {
    String userType =
        this instanceof Dentist ? "Dentist" : this instanceof Patient ? "Patient" : "User";
    Set<Role> allowedRoles =
        this instanceof Dentist
            ? EnumSet.of(Role.DENTIST)
            : this instanceof Patient
                ? EnumSet.of(Role.PATIENT)
                : EnumSet.of(Role.ADMIN, Role.RECEPTIONIST);
    if (role == null || !allowedRoles.contains(role)) {
      throw new IllegalStateException(
          String.format(
              "Inconsistent user kind: entity %s requires user_type '%s' with role in %s but role was %s;"
                  + " role and user_type must agree",
              this.getClass().getSimpleName(),
              userType,
              allowedRoles,
              role == null ? "null" : role.name()));
    }
  }

  // Entities are identified by DB identity; lazy collections must never affect equality.
  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    return o instanceof User other && getId() != null && getId().equals(other.getId());
  }

  @Override
  public int hashCode() {
    return Objects.hashCode(getId());
  }

  @JsonIgnore
  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return List.of(new SimpleGrantedAuthority("ROLE_" + role.name()));
  }

  @Override
  public String getPassword() {
    return password;
  }

  @JsonIgnore
  @Override
  public String getUsername() {
    return email;
  }

  @JsonIgnore
  @Override
  public boolean isAccountNonExpired() {
    return true;
  }

  @JsonIgnore
  @Override
  public boolean isAccountNonLocked() {
    return true;
  }

  @JsonIgnore
  @Override
  public boolean isCredentialsNonExpired() {
    return true;
  }

  @JsonIgnore
  @Override
  public boolean isEnabled() {
    return true;
  }
}
