const INTEGER_PAGE = /^\d+$/;

/**
 * page 쿼리를 안전하게 읽는다.
 * 없거나 빈 값·정수가 아니거나 1 미만이면 fallback.
 */
export function readPage(params, options = {}) {
  const fallback = options.fallback !== undefined ? options.fallback : 1;
  if (!params || typeof params.get !== 'function') {
    return fallback;
  }
  if (!params.has('page')) {
    return fallback;
  }
  const raw = params.get('page');
  if (raw === null || raw === '') {
    return fallback;
  }
  if (!INTEGER_PAGE.test(raw)) {
    return fallback;
  }
  const value = Number(raw);
  if (value < 1) {
    return fallback;
  }
  return value;
}

/**
 * tag 쿼리를 읽는다.
 * getAll로 중복 키를 모두 받고, 빈 문자열을 제거한 뒤 등장 순서로 중복을 제거한다.
 * get만 쓰면 tag=a&tag=b에서 첫 값만 남으므로 필터 목록이 깨진다.
 */
export function readTags(params) {
  if (!params || typeof params.getAll !== 'function') {
    return [];
  }
  const all = params.getAll('tag');
  const seen = new Set();
  const result = [];
  for (const tag of all) {
    if (tag === '') {
      continue;
    }
    if (seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    result.push(tag);
  }
  return result;
}
