import "@testing-library/jest-dom";
import { expect, vi } from "vitest";
import { toHaveNoViolations } from "jest-axe";
import i18n from "@/i18n";

// Tests assert the English (base) strings.
void i18n.changeLanguage("en");

// Accessibility matcher (jest-axe) available in all tests.
expect.extend(toHaveNoViolations);

// jsdom doesn't implement scrollTo; silence its "Not implemented" noise.
window.scrollTo = () => {};

// jsdom doesn't implement matchMedia; ThemeProvider reads it.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});
