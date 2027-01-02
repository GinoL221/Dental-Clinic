import { describe, expect, it } from "vitest";
import { contractDifferences } from "./contract.js";

const check = (/** @type {any} */ body, status = 200) =>
  contractDifferences(
    "GET",
    "/api/dentists/2",
    status,
    body === "" ? "" : JSON.stringify(body),
  );
const LABEL = "GET /dentists/{id}";
const ERROR = {
  error: "x",
  message: "x",
  path: "/",
  status: 404,
  timestamp: "x",
};

describe("contractDifferences", () => {
  it("accepts what the API can answer", () => {
    expect(check({ id: 2, registrationNumber: 7, specialties: [] })).toEqual(
      [],
    );
    expect(check(ERROR, 404)).toEqual([]);
    expect(contractDifferences("DELETE", "/api/dentists/2", 204, "")).toEqual(
      [],
    );
  });

  it("names a wrong type, an unknown field and a missing one", () => {
    expect(check({ registrationNumber: "MAT-7", age: 3 })).toEqual([
      `${LABEL} 200 body.registrationNumber: expected integer, got string`,
      `${LABEL} 200 body.age: not in DentistResponseDTO`,
    ]);
    expect(check({ message: "x" }, 404)).toContain(
      `${LABEL} 404 body.status: missing`,
    );
  });

  it("looks inside lists and checks fixed values", () => {
    expect(
      contractDifferences(
        "GET",
        "/api/reception/agenda",
        200,
        JSON.stringify({ appointments: [{ status: "LOST" }] }),
      ).join("\n"),
    ).toContain("body.appointments[].status: LOST is not one of SCHEDULED");
  });

  it("names a route, a status and a body the API does not have", () => {
    expect(contractDifferences("GET", "/api/nothing", 200, "[]")).toEqual([
      "GET /api/nothing: not in the contract",
    ]);
    expect(check({}, 418)).toEqual([
      `${LABEL} 418: status not in the contract`,
    ]);
    expect(check("")).toEqual([`${LABEL} 200: expected a body`]);
    expect(contractDifferences("DELETE", "/api/dentists/2", 204, "{}")).toEqual(
      ["DELETE /dentists/{id} 204: expected an empty body"],
    );
  });
});
