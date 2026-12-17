import assert from "node:assert/strict"
import test from "node:test"
import { parseRoute } from "../src/routes.ts"
import { externalBrowserHref, formatTrialWhen, isInAppBrowser, trialShareUrl, trialSmsHref } from "../src/lib/trial.ts"

test("routes parse public trial link and teacher trial creation form", () => {
  const pub = parseRoute("/t/abc123_XYZ-99")
  assert.equal(pub.page, "trial")
  assert.equal(pub.trialToken, "abc123_XYZ-99")

  const form = parseRoute("/lessons/new/trial")
  assert.equal(form.page, "screen")
  assert.equal(form.screen, "form")
  assert.equal(form.trial, true)
})

test("trial share URL, schedule formatting and SMS URI adapt to platform", () => {
  const url = trialShareUrl("/t/sampleToken", "https://thinkmeet.wjthinkbig.com/")
  assert.equal(url, "https://thinkmeet.wjthinkbig.com/t/sampleToken")
  assert.equal(formatTrialWhen("2026-11-28T06:00:00.000Z"), "11월 28일 (토) 15:00")

  const iosSms = trialSmsHref("이하은", "2026-11-28T06:00:00.000Z", url, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")
  assert.ok(iosSms.startsWith("sms:&body="))
  assert.ok(decodeURIComponent(iosSms).includes(url))

  const androidSms = trialSmsHref("이하은", "2026-11-28T06:00:00.000Z", url, "Mozilla/5.0 (Linux; Android 15)")
  assert.ok(androidSms.startsWith("sms:?body="))
})

test("in-app browser detection and Android Chrome intent breakout work as expected", () => {
  const kakaoAndroid = "Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 KAKAOTALK 11.0.0"
  const kakaoIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 11.0.0"
  const desktopChrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

  assert.equal(isInAppBrowser(kakaoAndroid), true)
  assert.equal(isInAppBrowser(kakaoIos), true)
  assert.equal(isInAppBrowser(desktopChrome), false)

  const intent = externalBrowserHref("https://thinkmeet.wjthinkbig.com/t/tok123", kakaoAndroid)
  assert.equal(intent, "intent://thinkmeet.wjthinkbig.com/t/tok123#Intent;scheme=https;package=com.android.chrome;end")
  assert.equal(externalBrowserHref("https://thinkmeet.wjthinkbig.com/t/tok123", kakaoIos), null)
})
