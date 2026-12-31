import { test, expect } from "@playwright/test";

test.describe("Alineación del encabezado con el contenido principal", () => {
  test("En pantalla ancha (1920px), el navbar alinea sus bordes con main y footer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");

    const metrics = await page.evaluate(() => {
      const navInner = document.querySelector("header nav > div");
      const heroWrap = document.querySelector("main .poster-wrap");
      const footerInner = document.querySelector("footer > div");
      if (!navInner || !heroWrap || !footerInner) return null;

      const navRect = navInner.getBoundingClientRect();
      const mainRect = heroWrap.getBoundingClientRect();
      const footerRect = footerInner.getBoundingClientRect();

      return {
        navLeft: navRect.left,
        navRight: navRect.right,
        navWidth: navRect.width,
        mainLeft: mainRect.left,
        mainRight: mainRect.right,
        mainWidth: mainRect.width,
        footerLeft: footerRect.left,
        footerRight: footerRect.right,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

    expect(metrics).not.toBeNull();
    expect(metrics?.overflow).toBe(false);
    expect(
      Math.abs((metrics?.navLeft ?? 0) - (metrics?.mainLeft ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs((metrics?.navRight ?? 0) - (metrics?.mainRight ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs((metrics?.footerLeft ?? 0) - (metrics?.mainLeft ?? 0)),
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs((metrics?.footerRight ?? 0) - (metrics?.mainRight ?? 0)),
    ).toBeLessThanOrEqual(2);
  });

  test("En desktop (992px, 1280px, 1920px), la barra de ADMIN no desborda ni envuelve enlaces", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill("#email", "admin@dentalclinic.com");
    await page.fill("#password", "Admin123!");
    await page.click('.auth-form button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);

    for (const width of [992, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });

      const check = await page.evaluate(() => {
        const navInner = document.querySelector("header nav > div");
        const adminWrap = document.querySelector("main .admin-wrap");
        const navLinks = Array.from(
          document.querySelectorAll("header .navbar-nav .nav-link"),
        );
        if (!navInner || !adminWrap || navLinks.length === 0) return null;

        const navRect = navInner.getBoundingClientRect();
        const wrapRect = adminWrap.getBoundingClientRect();
        const linkTops = navLinks.map((el) =>
          Math.round(el.getBoundingClientRect().top),
        );
        const maxTopDiff = Math.max(...linkTops) - Math.min(...linkTops);
        const maxLinkHeight = Math.max(
          ...navLinks.map((el) =>
            Math.round(el.getBoundingClientRect().height),
          ),
        );

        return {
          leftDiff: Math.abs(navRect.left - wrapRect.left),
          rightDiff: Math.abs(navRect.right - wrapRect.right),
          maxTopDiff,
          maxLinkHeight,
          linkCount: navLinks.length,
          contentOverflow:
            (navInner?.scrollWidth ?? 0) > (navInner?.clientWidth ?? 0),
          overflow:
            document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });

      expect(check).not.toBeNull();
      expect(check?.overflow).toBe(false);
      // Six links plus the user menu.
      expect(check?.linkCount).toBe(7);
      expect(check?.contentOverflow).toBe(false);
      expect(check?.leftDiff).toBeLessThanOrEqual(2);
      expect(check?.rightDiff).toBeLessThanOrEqual(2);
      expect(check?.maxTopDiff).toBeLessThanOrEqual(4);
      expect(check?.maxLinkHeight).toBeLessThanOrEqual(52);
    }
  });

  test("En móvil (320px y 390px), el navbar mantiene el botón hamburguesa sin desborde", async ({
    page,
  }) => {
    await page.goto("/");

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(page.locator(".navbar-toggler")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
    }
  });

  test("Pulido visual: sin ícono en H1 de registro, .bi sin encogimiento y listas Admin alineadas", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });

    await page.goto("/users/register");
    const regCheck = await page.evaluate(() => ({
      h1Icons: document.querySelectorAll("h1 i, h1 svg").length,
      titleRules: document.querySelectorAll(".auth-title-rule").length,
    }));
    expect(regCheck.h1Icons).toBe(0);
    expect(regCheck.titleRules).toBe(0);

    await page.goto("/login");
    await page.fill("#email", "admin@dentalclinic.com");
    await page.fill("#password", "Admin123!");
    await page.click('.auth-form button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto("/appointments");
    const listCheck = await page.evaluate(() => {
      const nav = document.querySelector("header nav > div");
      const listWrap = document.querySelector("main .list-wrap");
      const addIcon = document.querySelector(".btn-add-primary .bi");
      if (!nav || !listWrap || !addIcon) return null;
      const navRect = nav.getBoundingClientRect();
      const wrapRect = listWrap.getBoundingClientRect();
      return {
        leftDiff: Math.abs(navRect.left - wrapRect.left),
        rightDiff: Math.abs(navRect.right - wrapRect.right),
        iconFontSizeAdjust: getComputedStyle(addIcon).fontSizeAdjust,
        listTitleRules: document.querySelectorAll(".list-title-rule").length,
      };
    });
    expect(listCheck).not.toBeNull();
    expect(listCheck?.leftDiff).toBeLessThanOrEqual(2);
    expect(listCheck?.rightDiff).toBeLessThanOrEqual(2);
    expect(listCheck?.iconFontSizeAdjust).toBe("none");
    expect(listCheck?.listTitleRules).toBe(0);

    await page.goto("/dentists/add");
    const submitHeight = await page
      .locator('.auth-actions button[type="submit"]')
      .evaluate((el) => Math.round(el.getBoundingClientRect().height));
    expect(submitHeight).toBeLessThanOrEqual(56);

    await page.goto("/appointments/add");
    await expect(page.locator("h1")).toHaveText("Programar turno");
  });
});
