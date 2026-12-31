package com.dh.dentalClinicMVC.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

public class PhoneValidator implements ConstraintValidator<Phone, String> {

  // Matches the column: patients.phone VARCHAR(30).
  private static final int MAX_LENGTH = 30;
  private static final Pattern ALLOWED = Pattern.compile("[0-9 +()-]+");

  /** How a phone is stored: as typed, without surrounding spaces; blank means "not provided". */
  public static @Nullable String toStored(@Nullable String phone) {
    return phone == null || phone.isBlank() ? null : phone.strip();
  }

  @Override
  public boolean isValid(String value, ConstraintValidatorContext context) {
    if (value == null || value.isBlank()) {
      return true;
    }
    String phone = value.strip();
    if (phone.length() > MAX_LENGTH || !ALLOWED.matcher(phone).matches()) {
      return false;
    }
    long digits = phone.chars().filter(c -> c >= '0' && c <= '9').count();
    return digits >= 8 && digits <= 15;
  }
}
