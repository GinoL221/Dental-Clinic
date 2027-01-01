import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/svelte";
import PatientCancelDialog from "./PatientCancelDialog.svelte";

const { invalidateAll, submission } = vi.hoisted(() => ({
  invalidateAll: vi.fn(async () => {}),
  submission: /** @type {{ submit: any }} */ ({ submit: null }),
}));
vi.mock("$app/navigation", () => ({ invalidateAll }));
vi.mock("$app/forms", () => ({
  enhance: (/** @type {any} */ _form, /** @type {any} */ submit) => {
    submission.submit = submit;
  },
}));

/** @param {any} result */
async function finishWith(result) {
  const update = vi.fn(async () => {});
  const onClose = vi.fn();
  render(PatientCancelDialog, { props: { onClose } });
  await submission.submit()({ result, update });
  expect(update).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
}

describe("PatientCancelDialog after the server answers", () => {
  beforeEach(() => {
    invalidateAll.mockClear();
  });

  it("reloads the appointments on a conflict, because the page was out of date", async () => {
    await finishWith({ type: "failure", status: 409 });
    expect(invalidateAll).toHaveBeenCalledTimes(1);
  });

  it("adds no reload of its own on success or on other failures", async () => {
    await finishWith({ type: "success", status: 200 });
    await finishWith({ type: "failure", status: 503 });
    expect(invalidateAll).not.toHaveBeenCalled();
  });
});
