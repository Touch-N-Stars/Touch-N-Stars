import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraFrameDeg, previewFovDeg, previewFrameStyle } from '@/utils/targetPreview';

const PROFILE = {
  CameraSettings: { PixelSize: 3.76 },
  TelescopeSettings: { FocalLength: 500 },
  FramingAssistantSettings: { CameraWidth: 6248, CameraHeight: 4176 },
};

test('cameraFrameDeg: field of an APS-C camera at 500 mm', () => {
  const frame = cameraFrameDeg(PROFILE);
  assert.ok(Math.abs(frame.widthDeg - 2.69) < 0.01);
  assert.ok(Math.abs(frame.heightDeg - 1.8) < 0.01);
});

test('cameraFrameDeg: null while a value is missing', () => {
  assert.equal(cameraFrameDeg(null), null);
  assert.equal(cameraFrameDeg({ ...PROFILE, TelescopeSettings: { FocalLength: 0 } }), null);
  // How N.I.N.A. sends a focal length that was never set
  assert.equal(cameraFrameDeg({ ...PROFILE, TelescopeSettings: { FocalLength: 'NaN' } }), null);
});

test('previewFovDeg: the frame fits at any rotation; a default without a frame', () => {
  const frame = { widthDeg: 3, heightDeg: 4 };
  assert.ok(previewFovDeg(frame) > 5);
  assert.equal(previewFovDeg(null), 2);
});

test('a full-frame camera with a 24 mm lens keeps its whole frame in view', () => {
  const frame = { widthDeg: 73.7, heightDeg: 53.1 };
  const style = previewFrameStyle(frame, previewFovDeg(frame), 0);
  assert.ok(parseFloat(style.width) < 100);
  assert.ok(parseFloat(style.height) < 100);
});

test('a frame larger than the largest image is not drawn', () => {
  const frame = { widthDeg: 130, heightDeg: 100 };
  assert.equal(previewFovDeg(frame), 120);
  assert.equal(previewFrameStyle(frame, 120, 0), null);
});

test('previewFrameStyle: share of the image, turned counterclockwise', () => {
  const style = previewFrameStyle({ widthDeg: 3, heightDeg: 1 }, 6, 30);
  assert.equal(style.width, '50%');
  assert.match(style.transform, /rotate\(-30deg\)/);
  assert.equal(previewFrameStyle(null, 6, 30), null);
});
