import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiTimeoutError,
  STT_FALLBACK_MODEL,
  STT_PRIMARY_MODEL,
  STT_REQUEST_TIMEOUT_MS,
  VERTEX_EXPRESS_STT_MODELS,
  VERTEX_EXPRESS_TEXT_MODELS,
  buildSttTargetsForCredential,
  buildTextTargetsForCredential,
  formatGeminiError,
  isApiKeyError,
  isNoSpeechTranscript,
  normalizeAudioMimeType,
  resolveGeminiCredentials,
  withTimeout,
} from './gemini';
import {
  formatDailyObservationDraft,
  getVoiceRecorderSupportIssue,
  IN_APP_BROWSER_ERROR_MESSAGE,
  MIN_RECORDED_AUDIO_BYTES,
  pickSupportedRecorderMimeType,
  PREFERRED_RECORDER_MIME_TYPES,
  stripAudioMimeCodecs,
} from './voice-browser';
import { toTraditionalChinese } from './zh-tw';

function withEnvOverrides(
  overrides: Record<string, string | undefined>,
  fn: () => void
) {
  const keys = ['GEMINI_API_KEY'];
  const saved: Record<string, string | undefined> = {};
  for (const k of keys) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

describe('Gemini STT fast-path configuration & guards', () => {
  it('uses gemini-3.5-flash-lite as primary model with 15s single-request timeout', () => {
    assert.equal(STT_PRIMARY_MODEL, 'gemini-3.5-flash-lite');
    assert.equal(STT_FALLBACK_MODEL, 'gemini-3.5-transcribe');
    assert.equal(STT_REQUEST_TIMEOUT_MS, 15_000);
  });

  it('resolves fast tasks before timeout without invoking onTimeout', async () => {
    let aborted = false;
    const result = await withTimeout(
      Promise.resolve('早上血壓 132/80'),
      200,
      () => {
        aborted = true;
      }
    );
    assert.equal(result, '早上血壓 132/80');
    assert.equal(aborted, false);
  });

  it('rejects slow tasks with GeminiTimeoutError and triggers abort callback', async () => {
    let aborted = false;
    const slowTask = new Promise<string>(() => {
      // Never resolves
    });

    await assert.rejects(
      () =>
        withTimeout(slowTask, 30, () => {
          aborted = true;
        }),
      (err: unknown) => {
        assert.ok(err instanceof GeminiTimeoutError);
        assert.equal(err.timeoutMs, 30);
        return true;
      }
    );
    assert.equal(aborted, true);
  });

  it('formats GeminiTimeoutError into clear Traditional Chinese guidance', () => {
    const msg = formatGeminiError(new GeminiTimeoutError(15_000), '預設錯誤');
    assert.match(msg, /逾時/);
    assert.match(msg, /15 秒/);
  });

  it('detects [NO_SPEECH] and silent markers to prevent hallucinations', () => {
    assert.equal(isNoSpeechTranscript(''), true);
    assert.equal(isNoSpeechTranscript('   '), true);
    assert.equal(isNoSpeechTranscript('[NO_SPEECH]'), true);
    assert.equal(isNoSpeechTranscript('「[NO_SPEECH]」'), true);
    assert.equal(isNoSpeechTranscript('NO_SPEECH'), true);
    assert.equal(isNoSpeechTranscript('靜音'), true);
    assert.equal(isNoSpeechTranscript('無語音'), true);
    assert.equal(
      isNoSpeechTranscript('阿嬤今天早上頭眩眩量血壓 146'),
      false
    );
  });

  it('normalizes Android and iOS MediaRecorder MIME types by stripping codec suffixes', () => {
    assert.equal(
      normalizeAudioMimeType('audio/webm;codecs=opus'),
      'audio/webm'
    );
    assert.equal(
      normalizeAudioMimeType('audio/mp4;codecs=mp4a.40.2'),
      'audio/mp4'
    );
    assert.equal(
      normalizeAudioMimeType('audio/ogg;codecs=opus'),
      'audio/ogg'
    );
    assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeAudioMimeType('audio/x-wav'), 'audio/wav');
    assert.equal(normalizeAudioMimeType(undefined), 'audio/webm');
    assert.equal(
      stripAudioMimeCodecs('audio/mp4;codecs=mp4a.40.2'),
      'audio/mp4'
    );
  });

  it('converts Simplified Chinese output to Traditional Chinese (zh-TW)', () => {
    const converted = toTraditionalChinese(
      '爷爷早上血压偏高，两周后回医院复诊领药'
    );
    assert.equal(converted, '爺爺早上血壓偏高，兩週後回醫院複診領藥');
  });
});

describe('Simplified GEMINI_API_KEY credential resolution & model routing', () => {
  it('reads standard GEMINI_API_KEY directly and rejects placeholder values', () => {
    withEnvOverrides({ GEMINI_API_KEY: 'MY_GEMINI_API_KEY' }, () => {
      assert.equal(resolveGeminiCredentials().length, 0);
    });

    withEnvOverrides(
      { GEMINI_API_KEY: 'AIzaSy_synthetic_standard_key_0001' },
      () => {
        const creds = resolveGeminiCredentials();
        assert.equal(creds.length, 1);
        assert.equal(creds[0].source, 'GEMINI_API_KEY');
        assert.equal(creds[0].vertexai, false);
      }
    );
  });

  it('auto-detects AQ. keys in GEMINI_API_KEY as standard primary with vertexai:true fallback', () => {
    withEnvOverrides(
      { GEMINI_API_KEY: 'AQ.synthetic_vertex_express_test_key_0001' },
      () => {
        const creds = resolveGeminiCredentials();
        assert.equal(creds.length, 2);
        assert.equal(creds[0].source, 'GEMINI_API_KEY');
        assert.equal(creds[0].vertexai, false);
        assert.equal(creds[1].source, 'GEMINI_API_KEY');
        assert.equal(creds[1].vertexai, true);
      }
    );
  });

  it('routes Vertex AI Express text requests to GA 2.5 models without v1beta or gemini-4 thinkingConfig', () => {
    const targets = buildTextTargetsForCredential(
      { vertexai: true },
      'gemini-4-hydrogen',
      ['gemini-3.5-flash-lite'],
      'v1beta'
    );
    assert.equal(targets[0].model, VERTEX_EXPRESS_TEXT_MODELS[0]);
    assert.equal(targets[0].ver, undefined);
    assert.equal(targets[0].lowThinking, false);
    assert.equal(targets[1].model, VERTEX_EXPRESS_TEXT_MODELS[1]);
    assert.equal(targets[1].ver, undefined);
    assert.equal(targets[1].lowThinking, false);
  });

  it('routes standard AI Studio text requests to gemini-4-hydrogen first with lowThinking', () => {
    const targets = buildTextTargetsForCredential(
      { vertexai: false },
      'gemini-4-hydrogen',
      ['gemini-3.5-flash-lite']
    );
    assert.equal(targets[0].model, 'gemini-4-hydrogen');
    assert.equal(targets[0].lowThinking, true);
    assert.ok(targets.some((t) => t.model === 'gemini-3.5-flash-lite'));
    assert.ok(targets.some((t) => t.model === 'gemini-2.5-flash'));
  });

  it('routes Vertex AI Express STT to GA 2.5 lite/flash first and AI Studio STT to 3.5 fast path', () => {
    const vertexTargets = buildSttTargetsForCredential({ vertexai: true });
    assert.equal(vertexTargets[0].model, VERTEX_EXPRESS_STT_MODELS[0]);
    assert.equal(vertexTargets[1].model, VERTEX_EXPRESS_STT_MODELS[1]);

    const stdTargets = buildSttTargetsForCredential({ vertexai: false });
    assert.equal(stdTargets[0].model, STT_PRIMARY_MODEL);
    assert.equal(stdTargets[1].model, STT_FALLBACK_MODEL);
  });

  it('classifies auth/permission errors separately from model 404 errors', () => {
    assert.equal(
      isApiKeyError(
        new Error('{"error":{"code":403,"status":"PERMISSION_DENIED"}}')
      ),
      true
    );
    assert.equal(isApiKeyError(new Error('API_KEY_INVALID')), true);
    assert.equal(
      isApiKeyError(new Error('{"error":{"code":404,"status":"NOT_FOUND"}}')),
      false
    );
  });
});

describe('Android / iOS voice recorder compatibility & daily observation formatting', () => {
  it('checks preferred recorder MIME types in exact cross-platform order and falls back to undefined', () => {
    assert.deepEqual(PREFERRED_RECORDER_MIME_TYPES, [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ]);
    assert.equal(MIN_RECORDED_AUDIO_BYTES, 500);

    // Android Chrome
    assert.equal(
      pickSupportedRecorderMimeType((m) => m === 'audio/webm;codecs=opus'),
      'audio/webm;codecs=opus'
    );
    // iOS Safari
    assert.equal(
      pickSupportedRecorderMimeType((m) => m === 'audio/mp4'),
      'audio/mp4'
    );
    // Fallback when none supported -> undefined (let browser decide)
    assert.equal(pickSupportedRecorderMimeType(() => false), undefined);
  });

  it('detects LINE and FB in-app browsers and missing MediaRecorder APIs cleanly', () => {
    assert.equal(
      getVoiceRecorderSupportIssue({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Line/14.6.0',
        hasMediaDevices: true,
        hasMediaRecorder: true,
      }),
      IN_APP_BROWSER_ERROR_MESSAGE
    );
    assert.equal(
      getVoiceRecorderSupportIssue({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 [FBAN/FBIOS;FBAV/450.0.0]',
        hasMediaDevices: true,
        hasMediaRecorder: true,
      }),
      IN_APP_BROWSER_ERROR_MESSAGE
    );
    assert.equal(
      getVoiceRecorderSupportIssue({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0.0.0 Mobile Safari/537.36',
        hasMediaDevices: true,
        hasMediaRecorder: true,
      }),
      null
    );
    assert.equal(
      getVoiceRecorderSupportIssue({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; SM-S918B) SamsungBrowser/25.0',
        hasMediaDevices: true,
        hasMediaRecorder: false,
      }),
      IN_APP_BROWSER_ERROR_MESSAGE
    );
  });

  it('formats daily voice transcripts with terminal punctuation and accurate care category tags', () => {
    const bp = formatDailyObservationDraft(
      '  早起起床頭眩眩 ， 血壓 146/85 mmHg  '
    );
    assert.equal(bp.cleanedText, '早起起床頭眩眩，血壓 146/85 mmHg。');
    assert.equal(bp.categoryTag, '血壓與量測');

    const med = formatDailyObservationDraft('晚餐後有按時吃降血壓藥');
    assert.equal(med.cleanedText, '晚餐後有按時吃降血壓藥。');
    assert.equal(med.categoryTag, '用藥紀錄');

    const walk = formatDailyObservationDraft('下午出門散步二十分鐘精神不錯');
    assert.equal(walk.categoryTag, '生活作息');
  });
});
