import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";
import PatientPosterDate from "./PatientPosterDate.svelte";

describe("PatientPosterDate", () => {
  it("renders day number, capitalized weekday, lowercase month, time, and accessible full date", () => {
    const { container } = render(PatientPosterDate, {
      props: {
        date: "2026-12-28",
        time: "10:30",
      },
    });

    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent("lunes 28 de diciembre a las 10:30");

    const srOnly = container.querySelector(".visually-hidden");
    expect(srOnly).toHaveTextContent("lunes 28 de diciembre a las 10:30");

    const num = container.querySelector(".patient-when-num");
    expect(num).toHaveTextContent("28");
    expect(num).toHaveAttribute("aria-hidden", "true");

    const words = container.querySelector(".patient-when-words");
    expect(words).toHaveAttribute("aria-hidden", "true");
    expect(words).toHaveTextContent("Lunes");
    expect(words).toHaveTextContent("de diciembre");

    const sun = container.querySelector(".patient-sun");
    expect(sun).toHaveAttribute("aria-hidden", "true");
    expect(sun).toHaveTextContent("a las");
    expect(sun).toHaveTextContent("10:30");
    expect(sun?.querySelector("svg.patient-sun-tooth")).not.toBeNull();
  });

  it("supports custom heading levels including h3 and div", () => {
    const { unmount } = render(PatientPosterDate, {
      props: {
        date: "2026-12-04",
        time: "09:15",
        headingLevel: "h3",
      },
    });

    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(
      "viernes 4 de diciembre a las 09:15",
    );
    unmount();

    const { container } = render(PatientPosterDate, {
      props: {
        date: "2026-12-04",
        time: "09:15",
        headingLevel: "div",
      },
    });

    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("div.patient-when")).toHaveTextContent(
      "viernes 4 de diciembre a las 09:15",
    );
  });

  it("falls back safely on malformed or empty dates without throwing", () => {
    const { container, unmount } = render(PatientPosterDate, {
      props: {
        date: "2026-02-30",
        time: "14:00",
      },
    });

    expect(container.querySelector(".patient-when-num")).toBeNull();
    expect(container.querySelector(".visually-hidden")).toHaveTextContent(
      "2026-02-30 a las 14:00",
    );
    expect(container.querySelector(".patient-when-words")).toHaveTextContent(
      "2026-02-30",
    );
    unmount();

    const empty = render(PatientPosterDate, {
      props: {
        date: "",
        time: "",
      },
    });
    expect(
      empty.container.querySelector(".patient-when-words"),
    ).toHaveTextContent("Sin fecha");
    expect(empty.container.querySelector(".patient-sun")).toHaveTextContent(
      "--:--",
    );
  });
});
