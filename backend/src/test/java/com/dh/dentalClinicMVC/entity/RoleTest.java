package com.dh.dentalClinicMVC.entity;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class RoleTest {

  @Test
  void staffRolesAreAdministrationAndReception() {
    assertEquals(
        List.of(Role.ADMIN, Role.RECEPTIONIST),
        Arrays.stream(Role.values()).filter(Role::isStaff).toList());
  }
}
