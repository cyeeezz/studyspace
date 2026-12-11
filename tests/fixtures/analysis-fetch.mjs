import assert from 'node:assert/strict';

const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== 'api.fireworks.ai') return original(input, init);
  if (process.env.HTTPS_PROXY) assert.equal(process.env.NODE_USE_ENV_PROXY, '1');
  assert.equal(url.href, 'https://api.fireworks.ai/inference/v1/chat/completions');
  assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fixture-topic-analysis-key');
  const request = JSON.parse(init.body);
  assert.equal(request.max_tokens, 2800);
  assert.equal(request.reasoning_effort, 'low');
  assert.equal(request.response_format.type, 'json_schema');
  const envelope = JSON.parse(request.messages.find(message => message.role === 'user').content);
  assert.equal(envelope.sources.length, 2);
  const evaporation = envelope.sources.find(source => source.text.includes('Evaporation'));
  const rain = envelope.sources.find(source => source.text.includes('Rainfall'));
  assert.ok(evaporation && rain);
  const topics = [
    { key: 'evaporation', title: 'Evaporation basics', summary: 'Liquid changes into vapour at its surface.', concepts: ['Vapour'], objectives: ['Explain evaporation.'], difficulty: 2, sources: [evaporation.id], existing: null },
    { key: 'rainfall', title: 'Rainfall formation', summary: 'Drops fall from clouds as precipitation.', concepts: ['Precipitation'], objectives: ['Explain how rain forms.'], difficulty: 2, sources: [rain.id], existing: null },
  ];
  return Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      topics, edges: [{ source: 'evaporation', target: 'rainfall', kind: 'related', reason: 'Both describe the water cycle.' }],
    }) } }],
    usage: { prompt_tokens: 321, completion_tokens: 280, total_tokens: 601 },
  });
};
