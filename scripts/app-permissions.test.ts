import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// The app picks photos and files, and nothing else. Expo applies an installed module's config plugin
// even when app.json doesn't list it, so without these options a store build asked for the camera,
// the microphone and Face ID with Expo's generic wording, which App Store review rejects.
const app = JSON.parse(readFileSync(new URL('../apps/mobile/app.json', import.meta.url), 'utf8'));
const plugin = (name: string) =>
  (app.expo.plugins as (string | [string, Record<string, unknown>])[]).find((p) => Array.isArray(p) && p[0] === name)?.[1];

test('the photo picker asks for photos only, saying why', () => {
  expect(plugin('expo-image-picker')).toMatchObject({ cameraPermission: false, microphonePermission: false });
  expect(String(plugin('expo-image-picker')?.photosPermission)).toMatch(/^DTour .*photo/);
});

test('secure storage does not ask for Face ID', () => {
  expect(plugin('expo-secure-store')).toMatchObject({ faceIDPermission: false });
});
