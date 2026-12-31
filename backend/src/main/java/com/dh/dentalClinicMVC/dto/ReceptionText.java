package com.dh.dentalClinicMVC.dto;

import org.jspecify.annotations.Nullable;

/** Normalises the text reception types, so that extra spaces never change a match or a record. */
public final class ReceptionText {

  private ReceptionText() {}

  /** Letters, not characters: spaces, signs and loose accents do not make a name. */
  static final String TWO_LETTERS = "(?s).*\\p{L}.*\\p{L}.*";

  /** Strips the ends and leaves single spaces between words; a null stays null. */
  public static @Nullable String clean(@Nullable String value) {
    return value == null ? null : value.replaceAll("(?U)\\s+", " ").strip();
  }
}
