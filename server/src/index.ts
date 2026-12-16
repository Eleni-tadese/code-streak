/**
 * Code Streak server. For now it only says that it is running; the database,
 * scheduled checks, sign-in and push reminders are added in later steps.
 */

const VERSION = '0.1.0';

/** A JSON answer with headers that keep browsers from guessing types or framing it. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

    if (pathname === '/' || pathname === '/health') {
      return json({ service: 'code-streak-server', version: VERSION, ok: true });
    }
    return json({ error: 'Not found' }, 404);
  },
} satisfies ExportedHandler;
