import { handleDailySyncRequest } from './cron/daily-sync.js';

export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}
