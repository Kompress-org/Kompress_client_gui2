import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SETTINGS,
  settingsDraftFromResponse,
  themeFromSettings,
} from "./config.ts";

test("hydrates the typed nested settings response", () => {
  const settings = settingsDraftFromResponse({
    colors: { theme: "ayu_light" },
    gui: { font_family: "serif", font_size: 18, record_size: 150, gpu_renderer: false, magnifier_zoom: 300, magnifier_follow_cursor: false },
    i18n: { language: "sk" },
    connection: { grpc_endpoint: "https://example.test:50051" },
    source: "config",
  }, "");

  assert.deepEqual(settings, {
    theme: "ayu_light",
    language: "sk",
    fontFamily: "serif",
    fontSize: 18,
    recordSize: 150,
    gpu: false,
    magnifierZoom: 300,
    magnifierFollowCursor: false,
    endpoint: "https://example.test:50051",
  });
});

test("uses the runtime endpoint and ignores alternate renderer response keys", () => {
  const settings = settingsDraftFromResponse({
    gui: { use_gpu_renderer: false },
    connection: { grpc_endpoint: "https://config.example.test:50051" },
  }, "http://runtime.example.test:50051");

  assert.equal(settings.endpoint, "http://runtime.example.test:50051");
  assert.equal(settings.gpu, DEFAULT_SETTINGS.gpu);
});

test("preserves Hungarian when loading saved settings", () => {
  const settings = settingsDraftFromResponse({ i18n: { language: "hu" } }, "");
  assert.equal(settings.language, "hu");
});

test("ignores malformed response values instead of parsing raw TOML", () => {
  const settings = settingsDraftFromResponse({
    raw: 'theme = "wrong"\nfont_size = 99',
    colors: { theme: "" },
    gui: { font_family: 12, font_size: "18", record_size: "150", gpu_renderer: "false", magnifier_zoom: "300", magnifier_follow_cursor: "false" },
    i18n: { language: "de" },
    connection: { grpc_endpoint: "" },
  }, "");

  assert.deepEqual(settings, DEFAULT_SETTINGS);
  assert.equal(themeFromSettings({ raw: 'theme = "wrong"' }), DEFAULT_SETTINGS.theme);
});

test("ignores flat settings response fields", () => {
  const settings = settingsDraftFromResponse({
    theme: "ayu_light",
    language: "sk",
    font_family: "serif",
    font_size: 18,
    gpu_renderer: false,
    grpc_endpoint: "https://ignored.example.test:50051",
  }, "");

  assert.deepEqual(settings, DEFAULT_SETTINGS);
});

test("rejects magnifier zoom outside 125 to 400 percent", () => {
  for (const magnifier_zoom of [100, 124, 401, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(settingsDraftFromResponse({ gui: { magnifier_zoom } }, "").magnifierZoom, DEFAULT_SETTINGS.magnifierZoom);
  }
  assert.equal(settingsDraftFromResponse({ gui: { magnifier_zoom: 125 } }, "").magnifierZoom, 125);
  assert.equal(settingsDraftFromResponse({ gui: { magnifier_zoom: 400 } }, "").magnifierZoom, 400);
});

test("rejects record size outside 100 to 200 percent", () => {
  for (const record_size of [0, 99, 201, 125.5, Number.NaN]) {
    assert.equal(settingsDraftFromResponse({ gui: { record_size } }, "").recordSize, DEFAULT_SETTINGS.recordSize);
  }
  assert.equal(settingsDraftFromResponse({ gui: { record_size: 100 } }, "").recordSize, 100);
  assert.equal(settingsDraftFromResponse({ gui: { record_size: 200 } }, "").recordSize, 200);
});
