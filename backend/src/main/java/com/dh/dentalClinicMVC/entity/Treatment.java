package com.dh.dentalClinicMVC.entity;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

/** A service of the catalogue. It is deactivated, never deleted, and keeps its specialty. */
@Getter
@Setter
@Entity
@NoArgsConstructor
@Table(
    name = "treatments",
    uniqueConstraints = {
      @UniqueConstraint(
          name = "uk_treatment_specialty_name",
          columnNames = {"specialty_id", "name"})
    })
public class Treatment {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "name", nullable = false, length = 100)
  private String name;

  @ManyToOne(optional = false, fetch = FetchType.LAZY)
  @JoinColumn(
      name = "specialty_id",
      nullable = false,
      updatable = false,
      foreignKey = @ForeignKey(name = "fk_treatment_specialty"))
  private Specialty specialty;

  @Column(name = "direct_booking", nullable = false)
  private boolean directBooking;

  @Column(name = "active", nullable = false)
  private boolean active = true;

  // Batched so that listing the catalogue does not run two queries per treatment.
  @BatchSize(size = 100)
  @ElementCollection
  @CollectionTable(name = "treatment_durations", joinColumns = @JoinColumn(name = "treatment_id"))
  @Column(name = "minutes", nullable = false)
  private Set<Integer> durations = new HashSet<>();

  /** Enabled dentists. {@link Dentist} owns the link, so deleting a dentist removes it. */
  @BatchSize(size = 100)
  @ManyToMany(mappedBy = "treatments")
  private Set<Dentist> dentists = new HashSet<>();

  // Entities are identified by DB identity; lazy collections must never affect equality.
  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    return o instanceof Treatment other && getId() != null && getId().equals(other.getId());
  }

  @Override
  public int hashCode() {
    return Objects.hashCode(getId());
  }
}
