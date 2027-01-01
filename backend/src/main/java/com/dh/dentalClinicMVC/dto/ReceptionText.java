package com.dh.dentalClinicMVC.dto;

import org.jspecify.annotations.Nullable;

/** Normalises typed text, so that extra or unusual spaces never change a match or a record. */
public final class ReceptionText {

  private ReceptionText() {}

  /** Letters, not characters: spaces, signs and loose accents do not make a name. */
  static final String TWO_LETTERS = "(?s).*\\p{L}.*\\p{L}.*";

  private static final int VISIBLE_DNI_DIGITS = 4;

  /** Shows the last four digits; a DNI of four or fewer shows none, never the whole number. */
  public static String maskDni(Integer cardIdentity) {
    String digits = String.valueOf(cardIdentity);
    int visible = digits.length() > VISIBLE_DNI_DIGITS ? VISIBLE_DNI_DIGITS : 0;
    return "*".repeat(digits.length() - visible) + digits.substring(digits.length() - visible);
  }

  /** Strips the ends and leaves single spaces between words; a null stays null. */
  public static @Nullable String clean(@Nullable String value) {
    return value == null ? null : value.replaceAll("(?U)\\s+", " ").strip();
  }
}
