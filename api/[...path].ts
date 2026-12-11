import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../server.ts';

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.url && req.url.startsWith('/api/uploads/')) {
    req.url = req.url.replace(/^\/api\/uploads\//, '/uploads/');
  }
  (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
