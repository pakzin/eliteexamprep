// End-to-end smoke test for a running instance (local or deployed).
// Usage:  BASE_URL=http://localhost:3000 node scripts/smoke-test.mjs
// Uses only the seeded demo data, so run `npm run seed` first. It creates
// one throwaway student via the dev invite flow (which only returns the
// accept link when email is unconfigured, i.e. local development).
const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
let failures = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}
// One cookie store per role, so the student/admin/new-student sessions
// do not overwrite each other (a single shared jar was masking that).
const jars = new Map()
const req = async (path, { method = 'GET', body, jar: jarName = null } = {}) => {
  // Browser-like headers: Payload's CSRF check rejects cookie auth from
  // non-browser clients (no Origin / Sec-Fetch-Site), so send the
  // same-origin fetch metadata a browser would.
  const headers = { 'Content-Type': 'application/json', Origin: BASE, 'Sec-Fetch-Site': 'same-origin' }
  if (jarName) {
    const jar = jars.get(jarName) ?? new Map()
    jars.set(jarName, jar)
    const cookies = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    if (cookies) headers.Cookie = cookies
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' })
  if (jarName && typeof res.headers.getSetCookie === 'function') {
    const jar = jars.get(jarName)
    for (const cookie of res.headers.getSetCookie()) {
      const [kv] = cookie.split(';')
      const [k, v] = kv.trim().split('=')
      if (k && v) jar.set(k, v)
    }
  }
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* HTML page */ }
  return { res, json, text }
}

const run = async () => {
  // 1. Dev status: local fallbacks visible, no secrets leaked.
  const status = await req('/api/app/dev-status')
  check('dev-status reachable', status.res.status === 200, `HTTP ${status.res.status}`)
  check('dev-status shows email unconfigured locally', status.json?.email?.configured === false, JSON.stringify(status.json?.email))
  check('dev-status shows cloudinary unconfigured locally', status.json?.cloudinary?.configured === false)

  // 2. Student login + grant-scoped library, answers hidden before submission.
  const studentLogin = await req('/api/users/login', { method: 'POST', body: { email: 'sara@demo-institute.example', password: 'Demo1234!' }, jar: 'student' })
  check('demo student login', studentLogin.res.status === 200, `HTTP ${studentLogin.res.status}`)
  const questions = await req('/api/app/questions?limit=50', { jar: 'student' })
  const docs = questions.json?.docs ?? []
  check('student sees seeded questions', docs.length >= 1, `${docs.length} docs`)
  check('answers hidden from student in list', docs.every((d) => !('correctAnswer' in d) && !('workedSolution' in d)))
  const numeric = docs.find((d) => d.answerType === 'numeric')
  check('a numeric question is available to practise', Boolean(numeric))

  // 3. Practice marking (server-side only): invalid input -> 422, wrong
  //    answer -> marked incorrect, solution revealed only after submission.
  if (numeric) {
    const invalid = await req('/api/app/practice', {
      method: 'POST',
      body: { questionId: numeric.id, response: 'not-a-number', clientAttemptId: crypto.randomUUID() },
      jar: 'student',
    })
    check('invalid practice input rejected (422)', invalid.res.status === 422, `HTTP ${invalid.res.status}`)
    const wrong = await req('/api/app/practice', {
      method: 'POST',
      body: { questionId: numeric.id, response: '999999', clientAttemptId: crypto.randomUUID() },
      jar: 'student',
    })
    check('wrong answer is marked, not rejected', wrong.res.status === 200 && wrong.json?.isCorrect === false, `HTTP ${wrong.res.status} isCorrect=${wrong.json?.isCorrect}`)
    check('worked solution revealed only after submission', typeof wrong.json?.workedSolution === 'string' && wrong.json.workedSolution.length > 0)
  }

  // 4. Org admin: invite flow without email (dev accept link returned).
  const adminLogin = await req('/api/users/login', { method: 'POST', body: { email: 'manager@demo-institute.example', password: 'Demo1234!' }, jar: 'admin' })
  check('demo orgAdmin login', adminLogin.res.status === 200, `HTTP ${adminLogin.res.status}`)
  const inviteEmail = `smoke-${Date.now()}@example.com`
  const invite = await req('/api/app/invites', { method: 'POST', body: { email: inviteEmail, role: 'student' }, jar: 'admin' })
  check('invite created', invite.res.status === 201, `HTTP ${invite.res.status} ${invite.text.slice(0, 120)}`)
  const acceptUrl = invite.json?.acceptUrl
  check('dev accept link returned when Brevo unconfigured', typeof acceptUrl === 'string' && acceptUrl.includes('/accept-invite?token='), acceptUrl ?? '(none)')

  // 5. Accept the invite -> new student account -> can log in.
  if (acceptUrl) {
    const url = new URL(acceptUrl, BASE)
    const accept = await req('/api/app/invites/accept', { method: 'POST', body: { token: url.searchParams.get('token'), email: inviteEmail, name: 'Smoke Tester', password: 'Demo1234!' } })
    check('invite accepted', accept.res.status === 200, `HTTP ${accept.res.status} ${accept.text.slice(0, 120)}`)
    const newLogin = await req('/api/users/login', { method: 'POST', body: { email: inviteEmail, password: 'Demo1234!' }, jar: 'newstudent' })
    check('invited student can log in', newLogin.res.status === 200, `HTTP ${newLogin.res.status}`)
  }

  // 6. Pages render for the right roles.
  const portal = await req('/portal', { jar: 'admin' })
  check('portal renders for orgAdmin', portal.res.status === 200 && portal.text.includes('Demo Institute'), `HTTP ${portal.res.status}`)
  const appPage = await req('/app', { jar: 'student' })
  check('student app renders', appPage.res.status === 200 && appPage.text.includes('Demo Institute'), `HTTP ${appPage.res.status}`)

  // 7. Study content: published + grant-scoped, answer keys stripped
  //    until after a graded submission; import is superAdmin-only.
  const study = await req('/api/app/study', { jar: 'student' })
  const resources = study.json?.resources ?? []
  check('student sees seeded study content', resources.length >= 4, `${resources.length} resources`)
  const quiz = resources.find((r) => r.kind === 'quiz')
  check('a published quiz is available', Boolean(quiz))
  const quizQuestions = quiz?.content?.questions ?? []
  check('quiz answer keys hidden before submission', quizQuestions.length > 0 && quizQuestions.every((q) => !('answerIndex' in q) && !('explanation' in q)))
  if (quiz) {
    const attemptId = crypto.randomUUID()
    const graded = await req('/api/app/study/attempts', {
      method: 'POST',
      body: { contentId: quiz.id, revision: quiz.revision, answers: quizQuestions.map(() => 0), clientAttemptId: attemptId },
      jar: 'student',
    })
    check('quiz graded on the server', graded.res.status === 200 && typeof graded.json?.score === 'number', `HTTP ${graded.res.status}`)
    check('explanations revealed only after submission', Array.isArray(graded.json?.feedback) && graded.json.feedback.length === quizQuestions.length && graded.json.feedback.every((f) => 'answerIndex' in f))
    const replay = await req('/api/app/study/attempts', {
      method: 'POST',
      body: { contentId: quiz.id, revision: quiz.revision, answers: quizQuestions.map(() => 0), clientAttemptId: attemptId },
      jar: 'student',
    })
    check('quiz replay with same clientAttemptId is deduplicated', replay.res.status === 200 && replay.json?.duplicate === true, `HTTP ${replay.res.status}`)
    const stale = await req('/api/app/study/attempts', {
      method: 'POST',
      body: { contentId: quiz.id, revision: quiz.revision + 99, answers: quizQuestions.map(() => 0), clientAttemptId: crypto.randomUUID() },
      jar: 'student',
    })
    check('stale revision rejected (409)', stale.res.status === 409, `HTTP ${stale.res.status}`)
  }
  const lecture = resources.find((r) => r.kind === 'lecture')
  if (lecture) {
    const done = await req('/api/app/study/complete', { method: 'POST', body: { contentId: lecture.id, revision: lecture.revision }, jar: 'student' })
    check('lecture marked complete', done.res.status === 200 && done.json?.ok === true, `HTTP ${done.res.status}`)
  }
  const staffStudy = await req('/api/app/study', { jar: 'admin' })
  check('staff see published study content', (staffStudy.json?.resources ?? []).length >= 1, `${(staffStudy.json?.resources ?? []).length} resources`)
  const importDoc = {
    schema: 'elite-exam-prep/learning-content', schemaVersion: 1, kind: 'notes',
    title: `Smoke import ${Date.now()}`, exam: 'A-Level', subject: 'A-Level Mathematics',
    topic: 'Algebra', lecture: 'Algebra basics', body: 'Smoke-test notes.',
  }
  const studentImport = await req('/api/app/study/import', { method: 'POST', body: { json: JSON.stringify(importDoc) }, jar: 'student' })
  check('import refused for students', studentImport.res.status === 403, `HTTP ${studentImport.res.status}`)
  const staffImport = await req('/api/app/study/import', { method: 'POST', body: { json: JSON.stringify(importDoc) }, jar: 'admin' })
  check('import refused for orgAdmin', staffImport.res.status === 403, `HTTP ${staffImport.res.status}`)
  const superLogin = await req('/api/users/login', { method: 'POST', body: { email: 'admin@local.test', password: 'Admin1234!' }, jar: 'super' })
  check('local super admin login', superLogin.res.status === 200, `HTTP ${superLogin.res.status}`)
  const imported = await req('/api/app/study/import', { method: 'POST', body: { json: JSON.stringify(importDoc) }, jar: 'super' })
  check('super admin import creates a draft', imported.res.status === 200 && imported.json?.status === 'draft', `HTTP ${imported.res.status} ${imported.text.slice(0, 120)}`)
  const studyPage = await req('/app/study', { jar: 'student' })
  check('study library page renders', studyPage.res.status === 200 && studyPage.text.includes('Study library'), `HTTP ${studyPage.res.status}`)
  const portalContent = await req('/portal/content', { jar: 'admin' })
  check('portal study content page renders', portalContent.res.status === 200 && portalContent.text.includes('Study content'), `HTTP ${portalContent.res.status}`)

  // 8. Admin-panel separation: no link from the landing page, and the
  //    panel refuses every role except superAdmin.
  const landing = await req('/')
  check('landing page has no admin link', landing.res.status === 200 && !landing.text.includes('href="/admin"'), `HTTP ${landing.res.status}`)
  const adminAsStudent = await req('/admin', { jar: 'student' })
  const studentBlocked =
    [301, 302, 303, 307, 308].includes(adminAsStudent.res.status) ||
    (/log in|sign in/i.test(adminAsStudent.text) && !adminAsStudent.text.includes('learningContents'))
  check('admin panel refuses students', studentBlocked, `HTTP ${adminAsStudent.res.status}`)
  const adminAsOrgAdmin = await req('/admin', { jar: 'admin' })
  const orgAdminBlocked =
    [301, 302, 303, 307, 308].includes(adminAsOrgAdmin.res.status) ||
    (/log in|sign in/i.test(adminAsOrgAdmin.text) && !adminAsOrgAdmin.text.includes('learningContents'))
  check('admin panel refuses orgAdmins', orgAdminBlocked, `HTTP ${adminAsOrgAdmin.res.status}`)
  if (superLogin.res.status === 200) {
    const adminAsSuper = await req('/admin', { jar: 'super' })
    check('admin panel loads for superAdmin', adminAsSuper.res.status === 200, `HTTP ${adminAsSuper.res.status}`)
  }

  console.log(failures === 0 ? '\nAll smoke checks passed.' : `\n${failures} smoke check(s) failed.`)
  process.exit(failures === 0 ? 0 : 1)
}

run().catch((e) => { console.error('FAIL  smoke test crashed', e); process.exit(1) })
