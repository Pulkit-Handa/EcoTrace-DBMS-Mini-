import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { join } from 'path';

import { query } from '@/lib/mysql';

const SQL_DIR = join(process.cwd(), 'db', 'queries');

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const { file, params = [] } = await req.json();

    if (!file || typeof file !== 'string') {
      return NextResponse.json(
        { error: 'Missing "file" parameter' },
        { status: 400 },
      );
    }

    // Allow only safe filenames to prevent path traversal.
    const safeName = String(file).replace(/[^a-zA-Z0-9_-]/g, '');
    const sqlPath = join(SQL_DIR, `${safeName}.sql`);

    const sql = await readFile(sqlPath, 'utf8');

    const rows = await query(sql, params);

    const columns = rows.length ? Object.keys(rows[0] as Record<string, unknown>) : [];

    return NextResponse.json({ columns, rows, sql });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Query execution failed' },
      { status: 500 },
    );
  }
}
