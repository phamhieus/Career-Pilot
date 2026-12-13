import { expect, test, type Page } from '@playwright/test';
import { GOOD_ANSWER, signUp } from './helpers';

test.use({
  permissions: ['microphone', 'camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

/** Deterministic speech: recognition is driven from the test, synthesis ends immediately. */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class Recognition {
      lang = ''; continuous = true; interimResults = true;
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() { (window as unknown as { interviewRecognition: Recognition }).interviewRecognition = this; }
      stop() { this.onend?.(); }
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition, configurable: true });
    window.speechSynthesis.speak = (utterance) => { setTimeout(() => utterance.dispatchEvent(new Event('end')), 0); };
  });
}
const say = (page: Page, transcript: string, isFinal: boolean) => page.evaluate(({ transcript, isFinal }) => {
  (window as unknown as { interviewRecognition: { onresult: (e: unknown) => void } }).interviewRecognition.onresult({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] });
}, { transcript, isFinal });
const listening = (page: Page) => expect.poll(() => page.evaluate(() => !!(window as unknown as { interviewRecognition?: unknown }).interviewRecognition)).toBeTruthy();

async function joinVoice(page: Page) {
  await fakeSpeech(page);
  await signUp(page, { sample: true, open: '/interviews/new?role=backend-engineer' });
  await page.getByLabel('Answer mode').selectOption('voice');
  await page.getByRole('button', { name: 'Build blueprint' }).click();
  await page.getByRole('button', { name: 'Turn on microphone', exact: true }).click();
  await page.getByRole('checkbox', { name: /I agree to record/ }).check();
  await page.getByRole('button', { name: 'Join interview', exact: true }).click();
  await listening(page);
}

test.describe('Voice and video interviews', () => {
  for (const mode of ['voice', 'video'] as const) {
    test(`${mode}: device check, transcript, report and local replay`, async ({ page }) => {
      await page.addInitScript(() => {
        // Keep speech deterministic; media capture and recording use real browser APIs.
        class Recognition {
          lang = ''; continuous = true; interimResults = true;
          onresult: ((event: unknown) => void) | null = null;
          onend: (() => void) | null = null;
          start() { (window as unknown as { interviewRecognition: Recognition }).interviewRecognition = this; }
          stop() { this.onend?.(); }
        }
        Object.defineProperty(window, 'SpeechRecognition', { value: Recognition, configurable: true });
        window.speechSynthesis.speak = (utterance) => { setTimeout(() => utterance.dispatchEvent(new Event('end')), 0); };
        const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await capture(constraints);
          (window as unknown as { interviewStream: MediaStream }).interviewStream = stream;
          return stream;
        };
      });
      await signUp(page, { sample: true, open: '/interviews/new?role=backend-engineer' });
      await page.getByLabel('Answer mode').selectOption(mode);
      await page.getByRole('button', { name: 'Build blueprint' }).click();
      await page.getByRole('button', { name: mode === 'video' ? 'Turn on camera & mic' : 'Turn on microphone', exact: true }).click();
      await expect.poll(() => page.evaluate(() => {
        const stream = (window as unknown as { interviewStream?: MediaStream }).interviewStream;
        return stream ? { audio: stream.getAudioTracks().length, video: stream.getVideoTracks().length } : null;
      })).toEqual({ audio: 1, video: mode === 'video' ? 1 : 0 });
      await page.getByRole('checkbox', { name: /I agree to record/ }).check();
      await page.getByRole('button', { name: 'Join interview', exact: true }).click();
      const answer = page.getByRole('textbox', { name: 'Your answer (live transcript, editable)', exact: true });
      await expect(answer).toBeVisible();
      await expect.poll(() => page.evaluate(() => !!(window as unknown as { interviewRecognition?: unknown }).interviewRecognition)).toBeTruthy();
      await page.evaluate((text) => {
        (window as unknown as { interviewRecognition: { onresult: (e: unknown) => void } }).interviewRecognition.onresult({
          resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }],
        });
      }, GOOD_ANSWER);
      await expect(answer).toHaveValue(GOOD_ANSWER);
      await page.getByRole('button', { name: 'Done answering', exact: true }).click();
      await expect(answer).toHaveValue('');
      await page.getByRole('button', { name: 'End & review', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Recording player' })).toBeVisible();
      await expect.poll(() => page.evaluate(() => {
        return (window as unknown as { interviewStream: MediaStream }).interviewStream.getTracks().every((t) => t.readyState === 'ended');
      })).toBeTruthy();
      await page.reload();
      await expect(page.getByRole('region', { name: 'Recording player' })).toBeVisible();
    });
  }

  test('blocked media access shows recovery guidance and prevents joining', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Blocked', 'NotAllowedError'); };
    });
    await signUp(page, { sample: true, open: '/interviews/new?role=backend-engineer' });
    await page.getByLabel('Answer mode').selectOption('video');
    await page.getByRole('button', { name: 'Build blueprint' }).click();
    await page.getByRole('button', { name: 'Turn on camera & mic', exact: true }).click();
    await expect(page.getByText(/Camera or microphone access is blocked/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn on your camera & microphone to join', exact: true })).toBeDisabled();
  });

  test('video can keep the camera preview without recording', async ({ page }) => {
    await signUp(page, { sample: true, open: '/interviews/new?role=backend-engineer' });
    await page.getByLabel('Answer mode').selectOption('video');
    await page.getByRole('button', { name: 'Build blueprint' }).click();
    await page.getByRole('radio', { name: /Don’t record/ }).check();
    await page.getByRole('button', { name: 'Turn on camera & mic', exact: true }).click();
    await expect(page.locator('video')).toBeVisible();
    await page.getByRole('button', { name: 'Mute microphone', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unmute your microphone to join', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Unmute microphone', exact: true }).click();
    await page.getByRole('button', { name: 'Turn camera off', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Turn your camera on to join', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Turn camera on', exact: true }).click();
    await page.getByRole('button', { name: 'Mute microphone', exact: true }).click();
    await page.getByRole('button', { name: 'Unmute microphone', exact: true }).click();
    await page.getByRole('button', { name: 'Join interview', exact: true }).click();
    await expect(page.getByText('Not recording', { exact: true })).toBeVisible();
    await expect(page.locator('video')).toBeVisible();
  });

  test('words still being recognised are sent with the answer', async ({ page }) => {
    await joinVoice(page);
    const answer = page.getByRole('textbox', { name: 'Your answer (live transcript, editable)', exact: true });
    const tail = 'and I would add alerts next time';
    await say(page, GOOD_ANSWER, true);
    await say(page, tail, false);
    await expect(answer).toHaveValue(`${GOOD_ANSWER} ${tail}`);
    const sent = page.waitForRequest((r) => r.url().endsWith('/answer') && r.method() === 'POST');
    await page.getByRole('button', { name: 'Done answering', exact: true }).click();
    expect((await sent).postDataJSON().content).toBe(`${GOOD_ANSWER} ${tail}`);
  });

  test('a reload mid-call keeps the first part and replay maps parts to the right questions', async ({ page }) => {
    await joinVoice(page);
    const answer = page.getByRole('textbox', { name: 'Your answer (live transcript, editable)', exact: true });
    await say(page, GOOD_ANSWER, true);
    await page.waitForTimeout(2500); // a couple of one-second chunks reach storage
    await page.getByRole('button', { name: 'Done answering', exact: true }).click();
    await expect(answer).toHaveValue('');
    await page.reload();
    // The stream is gone after a reload; turning the mic back on starts part 2 at the current question.
    await page.getByRole('button', { name: 'Turn on', exact: true }).click();
    await listening(page);
    await say(page, GOOD_ANSWER, true);
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'End & review', exact: true }).click();
    const player = page.getByRole('region', { name: 'Recording player' });
    await expect(player.getByText('Recorded in 2 parts')).toBeVisible();
    const timeline = player.getByRole('group', { name: 'Timeline by question' });
    await expect(timeline.getByRole('button', { name: /^Jump to Q1/ })).toBeVisible();
    // Picking question 2 in the list switches the player to part 2, where that question was recorded.
    await page.getByRole('complementary', { name: 'Questions' }).getByRole('button').nth(1).click();
    await expect(player.getByRole('button', { name: 'Part 2', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(timeline.getByRole('button', { name: /^Jump to Q2/ })).toBeVisible();
  });

  test('a video interview can continue with the microphone when the camera is unavailable', async ({ page }) => {
    await fakeSpeech(page);
    await page.addInitScript(() => {
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => { if (c?.video) throw new DOMException('Busy', 'NotReadableError'); return capture(c); };
    });
    await signUp(page, { sample: true, open: '/interviews/new?role=backend-engineer' });
    await page.getByLabel('Answer mode').selectOption('video');
    await page.getByRole('button', { name: 'Build blueprint' }).click();
    await page.getByRole('button', { name: 'Turn on camera & mic', exact: true }).click();
    await page.getByRole('button', { name: 'Continue with microphone only', exact: true }).click();
    await expect(page.getByText('Video interview · microphone only')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Video \+ audio/ })).toHaveCount(0);
    await page.getByRole('checkbox', { name: /I agree to record/ }).check();
    await page.getByRole('button', { name: 'Join interview', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Voice interview/ })).toBeVisible();
  });
});
