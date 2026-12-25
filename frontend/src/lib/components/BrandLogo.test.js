import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/svelte";
import BrandLogo from "./BrandLogo.svelte";

describe("BrandLogo", () => {
  it("renders full vector logo with accessible img role by default", () => {
    const { container } = render(BrandLogo);

    const svg = screen.getByRole("img", { name: "Dental Clinic" });
    expect(svg).toHaveAttribute("viewBox", "0 0 1576 640");
    expect(svg).not.toHaveAttribute("aria-hidden");
    expect(container.querySelector(".brand-word-primary")).not.toBeNull();
  });

  it("renders compact mark variant without wordmark and supports decorative mode", () => {
    const { container } = render(BrandLogo, {
      props: {
        variant: "mark",
        tone: "ink",
        decorative: true,
      },
    });

    const svg = container.querySelector("svg.brand-logo");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("viewBox", "0 0 580 640");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).not.toHaveAttribute("role");
    expect(svg).toHaveClass("brand-logo--mark", "brand-logo--ink");
    expect(container.querySelector(".brand-word-primary")).toBeNull();
  });
});
