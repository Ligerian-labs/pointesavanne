import { describe, expect, test } from "bun:test"
import { Effect, Exit, Redacted } from "effect"
import { makeBrevoMailer } from "../src/brevo.ts"

describe("BrevoMailer", () => {
  test("posts sender, recipient, subject, textContent and htmlContent with api-key header", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const fetchMock = async (input: string, init?: RequestInit) => {
      calls.push({ url: input, init: init ?? {} })
      return new Response(JSON.stringify({ messageId: "<msg-1@brevo>" }), { status: 201 })
    }

    const mailer = makeBrevoMailer({
      apiKey: Redacted.make("xkeysib-test-key"),
      senderEmail: "bonjour@ligerianlabs.fr",
      senderName: "Villa du Cassier Jaune",
      fetchImpl: fetchMock,
    })

    await Effect.runPromise(
      mailer.send({
        to: "guest@example.com",
        subject: "Votre devis",
        body: "Texte brut",
        html: "<p>HTML</p>",
      }),
    )

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe("https://api.brevo.com/v3/smtp/email")
    expect(calls[0]!.init.method).toBe("POST")
    expect((calls[0]!.init.headers as Record<string, string>)["api-key"]).toBe("xkeysib-test-key")
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      sender: { email: "bonjour@ligerianlabs.fr", name: "Villa du Cassier Jaune" },
      to: [{ email: "guest@example.com" }],
      subject: "Votre devis",
      textContent: "Texte brut",
      htmlContent: "<p>HTML</p>",
    })
  })

  test("omits htmlContent when the outgoing mail has no html part", async () => {
    let body: Record<string, unknown> = {}
    const fetchMock = async (_input: string, init?: RequestInit) => {
      body = JSON.parse(String(init?.body))
      return new Response("{}", { status: 201 })
    }

    const mailer = makeBrevoMailer({
      apiKey: Redacted.make("xkeysib-test-key"),
      senderEmail: "bonjour@ligerianlabs.fr",
      senderName: "Villa du Cassier Jaune",
      fetchImpl: fetchMock,
    })

    await Effect.runPromise(
      mailer.send({
        to: "guest@example.com",
        subject: "Plain",
        body: "Only text",
      }),
    )

    expect(body).not.toHaveProperty("htmlContent")
    expect(body.textContent).toBe("Only text")
  })

  test("dies on permanent 4xx error without retrying", async () => {
    let attempts = 0
    const fetchMock = async () => {
      attempts++
      return new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 })
    }

    const mailer = makeBrevoMailer({
      apiKey: Redacted.make("bad-key"),
      senderEmail: "bonjour@ligerianlabs.fr",
      senderName: "Villa du Cassier Jaune",
      fetchImpl: fetchMock,
    })

    const exit = await Effect.runPromiseExit(
      mailer.send({ to: "guest@example.com", subject: "Fail", body: "Body" }),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(attempts).toBe(1)
  })
})
