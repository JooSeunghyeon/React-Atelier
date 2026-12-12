/**
 * JSON.stringify로 바로 저장했을 때 직렬화 손실을 실측한다.
 */

export function writeJsonValue(storage, key, value) {
  storage.setItem(key, JSON.stringify(value));
  return storage.getItem(key);
}

export function readJsonValue(storage, key) {
  const raw = storage.getItem(key);
  return JSON.parse(raw);
}

export function measureUndefinedRoundTrip(storage, key = 'ser-undefined') {
  const stringifyResult = JSON.stringify(undefined);
  storage.setItem(key, stringifyResult);
  const stored = storage.getItem(key);
  let parseError = null;
  let parsed = null;
  try {
    parsed = JSON.parse(stored);
  } catch (err) {
    parseError = err.name;
  }
  return {
    stringifyResultType: typeof stringifyResult,
    stringifyResult,
    stored,
    parseError,
    parsed,
  };
}

export function measureDateRoundTrip(storage, key = 'ser-date') {
  const input = new Date('2020-01-01T00:00:00.000Z');
  const stored = writeJsonValue(storage, key, input);
  const parsed = readJsonValue(storage, key);
  return {
    stored,
    parsed,
    parsedType: typeof parsed,
  };
}

export function measureSetRoundTrip(storage, key = 'ser-set') {
  const input = new Set([1, 2]);
  const stored = writeJsonValue(storage, key, input);
  const parsed = readJsonValue(storage, key);
  return {
    stored,
    parsed,
  };
}

export function measureMapRoundTrip(storage, key = 'ser-map') {
  const input = new Map([['a', 1]]);
  const stored = writeJsonValue(storage, key, input);
  const parsed = readJsonValue(storage, key);
  return {
    stored,
    parsed,
  };
}

export function measureNaNRoundTrip(storage, key = 'ser-nan') {
  const stored = writeJsonValue(storage, key, NaN);
  const parsed = readJsonValue(storage, key);
  return {
    stored,
    parsed,
  };
}
