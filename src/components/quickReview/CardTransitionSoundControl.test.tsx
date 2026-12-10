import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CardTransitionSoundControl } from "./CardTransitionSoundControl";
import { fa } from "../../locales/fa";

describe("CardTransitionSoundControl", () => {
  it("hides the dropdown and preview button when disabled and shows only the صدای تغییر کارت toggle", () => {
    const html = renderToString(
      <CardTransitionSoundControl
        label={fa.quickReview.cardTransitionSound}
        previewAriaLabel={fa.quickReview.cardTransitionSoundPreview}
        enabled={false}
        selectedSound="soft_tick"
        isRTL={true}
        onToggleEnabled={vi.fn()}
        onSelectSound={vi.fn()}
        onPreview={vi.fn()}
      />
    );

    expect(html).toContain("صدای تغییر کارت");
    expect(html).toContain('data-testid="card-transition-sound-toggle"');
    expect(html).toContain('aria-checked="false"');

    // Hidden when disabled
    expect(html).not.toContain('data-testid="card-transition-sound-select"');
    expect(html).not.toContain('data-testid="card-transition-sound-preview"');
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Soft Tick");
    expect(html).not.toContain('type="radio"');
  });

  it("renders a single compact dropdown with the 4 exact sound names and 1 preview icon button when enabled", () => {
    const html = renderToString(
      <CardTransitionSoundControl
        label={fa.quickReview.cardTransitionSound}
        previewAriaLabel={fa.quickReview.cardTransitionSoundPreview}
        enabled={true}
        selectedSound="warm_chime"
        isRTL={true}
        onToggleEnabled={vi.fn()}
        onSelectSound={vi.fn()}
        onPreview={vi.fn()}
      />
    );

    expect(html).toContain("صدای تغییر کارت");
    expect(html).toContain('aria-checked="true"');

    // Exactly one <select> and one preview button
    expect(html.match(/<select\b/g)).toHaveLength(1);
    expect(
      html.match(/data-testid="card-transition-sound-preview"/g)
    ).toHaveLength(1);

    // Exact 4 sound options
    expect(html.match(/<option\b/g)).toHaveLength(4);
    expect(html).toContain("Soft Tick");
    expect(html).toContain("Warm Chime");
    expect(html).toContain("Soft Wood");
    expect(html).toContain("Air Drop");

    // Selected option preserved
    expect(html).toContain('value="warm_chime" selected');

    // Zero radio buttons or extra descriptions
    expect(html).not.toContain('type="radio"');
  });
});
