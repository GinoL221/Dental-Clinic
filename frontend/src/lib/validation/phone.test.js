import { describe, it, expect } from "vitest";
import { isValidPhone, PHONE_ERROR } from "./phone.js";

describe("isValidPhone", () => {
  it.each([
    "12345678",
    "123456789012345",
    "+54 (11) 1234-5678",
    "  11 1234-5678  ",
  ])("accepts %j", (phone) => {
    expect(isValidPhone(phone)).toBe(true);
  });

  it.each([
    "",
    "   ",
    "1234567",
    "1234567890123456",
    "11.1234.5678",
    "11 1234-ABCD",
    "1 - - - - - - - - - - - - - - - 2345678",
  ])("rejects %j", (phone) => {
    expect(isValidPhone(phone)).toBe(false);
  });

  it("uses the same message as the API", () => {
    expect(PHONE_ERROR).toBe("Ingresá un teléfono válido, con código de área");
  });
});
