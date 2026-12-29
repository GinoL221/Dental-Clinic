package com.dh.dentalClinicMVC.authentication;

/**
 * Session and one-time credentials of a server-generated synthetic patient. The raw password is
 * only ever returned here; it is never stored or logged.
 */
public record DemoRegistrationResponse(String token, String role, String email, String password) {

  @Override
  public String toString() {
    return "DemoRegistrationResponse[role=" + role + "]";
  }
}
