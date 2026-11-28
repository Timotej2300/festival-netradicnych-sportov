// E-maily cez Resend (voliteľné). Bez RESEND_API_KEY sa správa iba zaloguje (vývoj).
export async function sendMail(to: string, subject: string, html: string) {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) {
    console.log(`[mail:dev] ${to} | ${subject}`)
    return false
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('MAIL_FROM') ?? 'Festival <noreply@example.com>',
      to, subject, html,
    }),
  })
  return res.ok
}
