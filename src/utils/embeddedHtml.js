/**
 * Replaces an HTML page inside a message by its title. A driver that gets an error page instead of
 * an answer passes the whole page on, and N.I.N.A. puts it into its notification.
 */
export function withoutHtmlPage(message) {
  if (typeof message !== 'string') return message;
  return message
    .replace(/(?:<!doctype html[^>]*>\s*)?<html[\s>][\s\S]*?(?:<\/html>|$)/gi, (page) => {
      const title = /<title[^>]*>([^<]*)<\/title>/i.exec(page);
      return title ? title[1].trim() : '';
    })
    .trim();
}
