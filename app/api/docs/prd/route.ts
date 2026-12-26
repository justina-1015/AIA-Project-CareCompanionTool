import { NextResponse } from 'next/server';
import prdContent from '../../../../PRD.md?raw';

export const dynamic = 'force-dynamic';

/**
 * 單一來源文件下載端點：直接透過 Vite ?raw 打包專案根目錄 PRD.md（相容 Cloudflare Workers）
 */
export async function GET() {
  return new NextResponse(prdContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="CareCompanion-PRD.md"',
      'Cache-Control': 'no-store',
    },
  });
}
