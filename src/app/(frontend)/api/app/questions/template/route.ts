import { NextResponse } from 'next/server'
import { QUESTION_CSV_TEMPLATE } from '@/lib/question-import'
import { getSessionUser } from '@/lib/auth'

/** GET /api/app/questions/template — downloadable CSV template for the question importer. */
export async function GET(request: Request) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'superAdmin') {
    return NextResponse.json({ error: 'Super admins only.' }, { status: 403 })
  }
  return new NextResponse(QUESTION_CSV_TEMPLATE, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': 'attachment; filename="question-template.csv"',
    },
  })
}
