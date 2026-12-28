import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutHtmlPage } from '../embeddedHtml.js';

test('an error page inside a driver message shrinks to its title', () => {
  const page =
    '<html><head><meta charset="utf-8"><title>404 - Not Found</title></head>' +
    '<body><h1>404 - Not Found</h1><p>If this error is unexpected</p></body></html>';
  assert.equal(
    withoutHtmlPage(`Unable to connect. Error Message: ${page}`),
    'Unable to connect. Error Message: 404 - Not Found'
  );
  assert.equal(withoutHtmlPage(`<!DOCTYPE html>\n${page} (retry)`), '404 - Not Found (retry)');
});

test('a page that was cut off or has no title goes too', () => {
  assert.equal(withoutHtmlPage('Failed: <html><body><h1>Oops'), 'Failed:');
});

test('other messages stay as they are', () => {
  for (const message of ['Exposure < 5 s and > 1 s', 'No <html5> here', '', undefined, null]) {
    assert.equal(withoutHtmlPage(message), message);
  }
});
