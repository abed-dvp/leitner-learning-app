import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";
import { CheckpointMusicControl } from "./CheckpointMusicControl";
import type { CheckpointMusicTrackMeta } from "../../services/CheckpointMusicStorage";

const baseProps = {
  label: "موسیقی هنگام توقف",
  shuffleOptionLabel: "🔀 Shuffle — پخش تصادفی",
  builtInGroupLabel: "موسیقی پیش‌فرض",
  personalGroupLabel: "موزیک‌های من",
  managePersonalMusicLabel: "مدیریت موزیک‌های من",
  uploadButtonLabel: "+ آپلود موزیک",
  previewAriaLabel: "پخش پیش‌نمایش موسیقی",
  stopPreviewAriaLabel: "توقف پیش‌نمایش موسیقی",
  deleteAriaLabel: "حذف موزیک",
  localOnlyNote:
    "فایل‌های شخصی فقط روی همین دستگاه ذخیره می‌شوند و همگام‌سازی خودکار ندارند.",
  missingTrackNotice:
    "موزیک انتخاب‌شده روی این دستگاه موجود نیست؛ موسیقی پیش‌فرض استفاده می‌شود.",
  enabled: true,
  selectedTrackId: "soft_piano",
  uploadedTracks: [] as CheckpointMusicTrackMeta[],
  previewingTrackId: null as string | null,
  isRTL: true,
  onToggleEnabled: vi.fn(),
  onSelectTrack: vi.fn(),
  onTogglePreview: vi.fn(),
  onUploadFiles: vi.fn(),
  onDeleteTrack: vi.fn(),
};

describe("CheckpointMusicControl", () => {
  it("hides dropdown, preview, and upload controls when disabled", () => {
    const html = renderToString(
      <CheckpointMusicControl {...baseProps} enabled={false} />
    );

    expect(html).toContain("موسیقی هنگام توقف");
    expect(html).toContain('data-testid="checkpoint-music-toggle"');
    expect(html).toContain('aria-checked="false"');
    expect(html).not.toContain('data-testid="checkpoint-music-select"');
    expect(html).not.toContain('data-testid="checkpoint-music-preview"');
    expect(html).not.toContain('data-testid="checkpoint-music-upload-button"');
  });

  it("keeps uploaded personal music collapsed by default while keeping dropdown, Shuffle, and Upload accessible", () => {
    const uploadedTracks: CheckpointMusicTrackMeta[] = [
      {
        id: "custom:track1",
        name: "My Piano.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 2048,
        createdAt: 1000,
      },
      {
        id: "custom:track2",
        name: "Rain Ambience.wav",
        mimeType: "audio/wav",
        sizeBytes: 4096,
        createdAt: 2000,
      },
    ];

    const html = renderToString(
      <CheckpointMusicControl
        {...baseProps}
        uploadedTracks={uploadedTracks}
        selectedTrackId="custom:track1"
        previewingTrackId="custom:track1"
      />
    );

    // Exactly one <select> dropdown and one preview button beside it
    expect(html.match(/<select\b/g)).toHaveLength(1);
    expect(
      html.match(/data-testid="checkpoint-music-preview"/g)
    ).toHaveLength(1);

    // Shuffle appears as the very first option before built-in and personal optgroups
    const shuffleIdx = html.indexOf(
      '<option value="shuffle">🔀 Shuffle — پخش تصادفی</option>'
    );
    const builtInGroupIdx = html.indexOf('<optgroup label="موسیقی پیش‌فرض">');
    const personalGroupIdx = html.indexOf('<optgroup label="موزیک‌های من">');
    expect(shuffleIdx).toBeGreaterThan(-1);
    expect(builtInGroupIdx).toBeGreaterThan(shuffleIdx);
    expect(personalGroupIdx).toBeGreaterThan(builtInGroupIdx);

    // All 3 built-in tracks + 2 personal tracks remain available in dropdown even when list is collapsed
    expect(html).toContain("Soft Piano");
    expect(html).toContain("Calm Ambient");
    expect(html).toContain("Warm Melody");
    expect(html).toContain("My Piano.mp3");
    expect(html).toContain("Rain Ambience.wav");
    expect(html).toContain('value="custom:track1" selected');

    // Preview button reflects active preview state (stop icon)
    expect(html).toContain("stop");

    // Multi-file upload input & compact upload button accessible without expanding
    expect(html).toContain('data-testid="checkpoint-music-file-input"');
    expect(html).toContain("multiple");
    expect(html).toContain("+ آپلود موزیک");

    // Collapsible personal music header is rendered collapsed by default with count & chevron
    expect(html).toContain('data-testid="checkpoint-music-manage-toggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("مدیریت موزیک‌های من");
    expect(html).toContain("(2)");
    expect(html).toContain("expand_more");

    // Track management list is hidden while collapsed
    expect(html).not.toContain('data-testid="checkpoint-music-uploaded-list"');
    expect(html).not.toContain(
      'data-testid="checkpoint-music-track-delete-custom:track2"'
    );

    // Local-device-only note rendered clearly
    expect(html).toContain('data-testid="checkpoint-music-local-note"');
    expect(html).toContain(baseProps.localOnlyNote);
  });

  it("renders uploaded tracks with preview and delete controls and no nested scrollbar when expanded", () => {
    const uploadedTracks: CheckpointMusicTrackMeta[] = [
      {
        id: "custom:track1",
        name: "My Piano.mp3",
        mimeType: "audio/mpeg",
        sizeBytes: 2048,
        createdAt: 1000,
      },
      {
        id: "custom:track2",
        name: "Rain Ambience.wav",
        mimeType: "audio/wav",
        sizeBytes: 4096,
        createdAt: 2000,
      },
    ];

    const html = renderToString(
      <CheckpointMusicControl
        {...baseProps}
        uploadedTracks={uploadedTracks}
        selectedTrackId="custom:track1"
        previewingTrackId="custom:track1"
        defaultUploadedListExpanded={true}
      />
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("rotate-180");
    expect(html).toContain('data-testid="checkpoint-music-uploaded-list"');
    expect(html).toContain(
      'data-testid="checkpoint-music-track-preview-custom:track1"'
    );
    expect(html).toContain(
      'data-testid="checkpoint-music-track-delete-custom:track2"'
    );
    expect(html).not.toContain("overflow-y-auto");
  });

  it("renders Shuffle selected cleanly without triggering missing-track notice and hides manage section when no uploads exist", () => {
    const html = renderToString(
      <CheckpointMusicControl
        {...baseProps}
        selectedTrackId="shuffle"
        uploadedTracks={[]}
      />
    );

    expect(html).toContain('value="shuffle" selected');
    expect(html).toContain("🔀 Shuffle — پخش تصادفی");
    expect(html).not.toContain('data-testid="checkpoint-music-missing-notice"');
    expect(html).not.toContain('data-testid="checkpoint-music-manage-section"');
    expect(html).toContain('data-testid="checkpoint-music-upload-button"');
  });

  it("shows missing-track notice and falls back safely when selected custom track is unavailable on device", () => {
    const html = renderToString(
      <CheckpointMusicControl
        {...baseProps}
        selectedTrackId="custom:missing_from_other_device"
        uploadedTracks={[]}
      />
    );

    expect(html).toContain('value="soft_piano" selected');
    expect(html).toContain('data-testid="checkpoint-music-missing-notice"');
    expect(html).toContain(baseProps.missingTrackNotice);
  });

  it("displays upload/storage error messages clearly", () => {
    const html = renderToString(
      <CheckpointMusicControl
        {...baseProps}
        errorMessages={["فرمت فایل پشتیبانی نمی‌شود."]}
      />
    );

    expect(html).toContain('data-testid="checkpoint-music-errors"');
    expect(html).toContain("فرمت فایل پشتیبانی نمی‌شود.");
  });
});
