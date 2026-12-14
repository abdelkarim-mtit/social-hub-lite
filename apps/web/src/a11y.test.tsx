import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "jest-axe";
import { Button, EmptyState, Input, Label } from "./components/ui";
import { ConfirmDialog } from "./components/ConfirmDialog";

// Accessibility smoke tests (axe-core). jsdom can't check color contrast, but it
// catches missing labels, invalid ARIA, roles and name/role/value issues.
describe("accessibility (axe)", () => {
  it("Button has no violations", async () => {
    const { container } = render(<Button>Publicar</Button>);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("EmptyState has no violations", async () => {
    const { container } = render(
      <EmptyState title="Nada aqui" description="Sem itens ainda" />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("a labeled input has no violations", async () => {
    const { container } = render(
      <div>
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" type="email" />
      </div>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("ConfirmDialog (open) has no violations", async () => {
    const { container } = render(
      <ConfirmDialog
        open
        title="Excluir"
        message="Tem certeza?"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
