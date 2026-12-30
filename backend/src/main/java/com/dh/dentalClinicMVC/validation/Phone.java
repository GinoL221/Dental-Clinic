package com.dh.dentalClinicMVC.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * A phone as a person types it: digits, spaces, {@code + - ( )}, with 8 to 15 digits. A null or
 * blank value is accepted; whether the phone is required is a separate constraint.
 */
@Documented
@Constraint(validatedBy = PhoneValidator.class)
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Phone {

  String MESSAGE = "Ingresá un teléfono válido, con código de área";

  String message() default MESSAGE;

  Class<?>[] groups() default {};

  Class<? extends Payload>[] payload() default {};
}
