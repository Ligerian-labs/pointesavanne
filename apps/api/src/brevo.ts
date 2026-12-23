import { Effect, Layer, Redacted } from "effect"
import { Mailer, type OutgoingMail } from "@pointesavanne/domain"

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email"
const BREVO_TIMEOUT_MS = 15_000
const MAX_ATTEMPTS = 2

export type BrevoFetch = (input: string, init?: RequestInit) => Promise<Response>

export interface BrevoMailerOptions {
  readonly apiKey: Redacted.Redacted<string>
  readonly senderEmail: string
  readonly senderName: string
  readonly endpoint?: string
  readonly fetchImpl?: BrevoFetch
}

/**
 * Transactional e-mail adapter backed by Brevo's SMTP API (POST /v3/smtp/email).
 * Sends both plain-text and HTML parts when present, retries transient 5xx or
 * transport failures once, and dies on permanent failure so undelivered auth
 * or booking e-mails are never silently swallowed.
 */
export const makeBrevoMailer = (options: BrevoMailerOptions) => {
  const endpoint = options.endpoint ?? BREVO_ENDPOINT
  const fetchImpl = options.fetchImpl ?? fetch

  const sendOnce = (mail: OutgoingMail): Effect.Effect<void, Error> =>
    Effect.tryPromise({
      try: async () => {
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            "api-key": Redacted.value(options.apiKey),
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            sender: { email: options.senderEmail, name: options.senderName },
            to: [{ email: mail.to }],
            subject: mail.subject,
            textContent: mail.body,
            ...(mail.html !== undefined ? { htmlContent: mail.html } : {}),
          }),
          signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
        })
        if (!response.ok) {
          const text = await response.text().catch(() => "")
          const error = new Error(`Brevo API error (${response.status}): ${text.slice(0, 200)}`)
          ;(error as Error & { status?: number }).status = response.status
          throw error
        }
      },
      catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
    })

  return Mailer.of({
    send: (mail) =>
      Effect.gen(function* () {
        let lastError: Error | undefined
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          const result = yield* Effect.either(sendOnce(mail))
          if (result._tag === "Right") {
            yield* Effect.logInfo(`brevo mail sent to ${mail.to}: ${mail.subject}`)
            return
          }
          lastError = result.left
          const status = (lastError as Error & { status?: number }).status
          const retryable = status === undefined || status >= 500 || status === 429
          if (!retryable || attempt === MAX_ATTEMPTS) break
          yield* Effect.sleep("500 millis")
        }
        yield* Effect.logError("brevo mail delivery failed").pipe(
          Effect.annotateLogs({ to: mail.to, subject: mail.subject, reason: lastError?.message ?? "unknown" }),
        )
        return yield* Effect.die(lastError ?? new Error("Brevo mail delivery failed"))
      }),
  })
}

export const BrevoMailer = (options: BrevoMailerOptions): Layer.Layer<Mailer> =>
  Layer.succeed(Mailer, makeBrevoMailer(options))
