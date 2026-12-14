export const dynamic = 'force-dynamic';

/** Liveness check for deployments. Returns no configuration or secrets. */
export function GET() {
  return Response.json({ status: 'ok', service: 'printnex-web' });
}
