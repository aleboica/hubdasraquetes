import { handleDailySyncRequest } from './cron/daily-sync.js';

export async function GET(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}
