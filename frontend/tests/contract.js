import { readFileSync } from "node:fs";

// Every script that uses it runs from frontend/.
/** @type {any} */
const contract = JSON.parse(readFileSync("../docs/openapi.json", "utf8"));

// These leave out a field without a value instead of sending null.
const OMITS_EMPTY = new Set([
  "DentistResponseDTO",
  "PatientResponseDTO",
  "ReceptionistResponseDTO",
  "SpecialtyResponseDTO",
]);

const routes = Object.entries(contract.paths)
  .map(([path, operations]) => ({
    path,
    operations,
    pattern: new RegExp(`^/api${path.replace(/\{[^}]+\}/g, "[^/]+")}$`),
  }))
  // A fixed path wins over one with a parameter, as in the backend.
  .sort((a, b) => a.path.split("{").length - b.path.split("{").length);

/**
 * @param {any} schema
 * @param {any} value
 * @param {string} at
 * @returns {string[]}
 */
function differences(schema, value, at) {
  // The document does not say which fields admit null.
  if (!schema || value === null) return [];
  if (schema.$ref) {
    const name = schema.$ref.split("/").at(-1);
    return fields(contract.components.schemas[name], value, at, name);
  }
  if (schema.type === "array") {
    return Array.isArray(value)
      ? value.flatMap((item) => differences(schema.items, item, `${at}[]`))
      : [`${at}: expected a list`];
  }
  if (schema.type === "object" || schema.properties) {
    return fields(schema, value, at, "");
  }
  const type = schema.type === "integer" ? "number" : schema.type;
  if (type && typeof value !== type) {
    return [`${at}: expected ${schema.type}, got ${typeof value}`];
  }
  if (schema.type === "integer" && !Number.isInteger(value)) {
    return [`${at}: expected integer`];
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return [`${at}: ${value} is not one of ${schema.enum.join(", ")}`];
  }
  return [];
}

/**
 * @param {any} schema
 * @param {any} value
 * @param {string} at
 * @param {string} name
 * @returns {string[]}
 */
function fields(schema, value, at, name) {
  if (schema.type !== "object" && !schema.properties) {
    return differences(schema, value, at);
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return [`${at}: expected an object`];
  }
  const known = schema.properties ?? {};
  const found = [];
  for (const [key, item] of Object.entries(value)) {
    if (known[key]) {
      found.push(...differences(known[key], item, `${at}.${key}`));
    } else if (schema.additionalProperties) {
      found.push(
        ...differences(schema.additionalProperties, item, `${at}.${key}`),
      );
    } else found.push(`${at}.${key}: not in ${name || "the contract"}`);
  }
  for (const key of Object.keys(known)) {
    const optional =
      OMITS_EMPTY.has(name) ||
      (name === "ErrorResponse" && key === "fieldErrors");
    if (!(key in value) && !optional) found.push(`${at}.${key}: missing`);
  }
  return found;
}

/**
 * What an answer of the mock has that the API contract does not allow.
 *
 * @param {string} method
 * @param {string} pathname
 * @param {number} status
 * @param {string} body
 * @returns {string[]}
 */
export function contractDifferences(method, pathname, status, body) {
  const verb = method.toLowerCase();
  const route = routes.find(
    (r) => r.pattern.test(pathname) && /** @type {any} */ (r.operations)[verb],
  );
  if (!route) return [`${method} ${pathname}: not in the contract`];
  const label = `${method} ${route.path} ${status}`;
  const answer = /** @type {any} */ (route.operations)[verb].responses[status];
  if (!answer) return [`${label}: status not in the contract`];
  const schema = answer.content?.["application/json"]?.schema;
  if (!schema) return body ? [`${label}: expected an empty body`] : [];
  if (!body) return [`${label}: expected a body`];
  return [...new Set(differences(schema, JSON.parse(body), "body"))].map(
    (difference) => `${label} ${difference}`,
  );
}
