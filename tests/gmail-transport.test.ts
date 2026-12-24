import test from "node:test";
import assert from "node:assert/strict";
import { createGmailFetch, getGmailCredentials, type SendGmail } from "@/shared/notifications/gmail-transport";

const credentials = { user: "sender@example.test", appPassword: "secret" };
const body = JSON.stringify({ from: "x", to: ["a@example.test"], subject: "s", html: "<p>h</p>", text: "h" });

test("Gmail credentials require both variables and ignore spaces in the app password", () => {
  assert.equal(getGmailCredentials({ GMAIL_USER: "a@example.test" }), null);
  assert.deepEqual(getGmailCredentials({ GMAIL_USER: " a@example.test ", GMAIL_APP_PASSWORD: "ab cd" }), {
    user: "a@example.test",
    appPassword: "abcd",
  });
});

test("Gmail sender uses the account address and forwards the message", async () => {
  const sent: Parameters<SendGmail>[0][] = [];
  const response = await createGmailFetch(credentials, async (message) => {
    sent.push(message);
    return { messageId: "m1" };
  })("https://api.resend.com/emails", { method: "POST", body });

  assert.equal(response.status, 200);
  assert.equal(sent[0].from.address, "sender@example.test");
  assert.deepEqual(sent[0].to, ["a@example.test"]);
});

test("Gmail failure is reported as not sent", async () => {
  const response = await createGmailFetch(credentials, async () => {
    throw Object.assign(new Error("bad login"), { code: "EAUTH" });
  })("https://api.resend.com/emails", { method: "POST", body });

  assert.equal(response.status, 401);
});
