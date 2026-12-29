/**
 * 공공 API(e뮤지엄, KCISA MMCA, data.go.kr) XML/JSON 응답 경량 파서
 * - 외부 npm 의존성 없이 <item> 목록 및 <data key="..."> 구조까지 안전하게 파싱한다.
 */

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .trim();
}

/**
 * XML 텍스트에서 <item>...</item> 블록들을 평탄화된 key-value 레코드 배열로 추출한다.
 * e뮤지엄의 `<item><data key="nameKr" value="..."/></item>` 패턴과
 * 표준 `<item><title>...</title></item>` 패턴을 모두 지원한다.
 */
export function parseXmlItems(xmlText: string): Array<Record<string, string>> {
  const items: Array<Record<string, string>> = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;

  while ((itemMatch = itemRegex.exec(xmlText)) !== null) {
    const inner = itemMatch[1];
    const record: Record<string, string> = {};

    // 패턴 1: e뮤지엄 <data key="..." value="..."/> 또는 <data key="...">값</data>
    const dataAttrRegex = /<data\b[^>]*\bkey=["']([^"']+)["'][^>]*\bvalue=["']([^"']*)["'][^>]*\/?>/gi;
    let dataMatch: RegExpExecArray | null;
    while ((dataMatch = dataAttrRegex.exec(inner)) !== null) {
      const k = dataMatch[1].trim();
      const v = decodeXmlEntities(dataMatch[2]);
      if (k && !(k in record)) {
        record[k] = v;
      }
    }

    const dataBodyRegex = /<data\b[^>]*\bkey=["']([^"']+)["'][^>]*>([\s\S]*?)<\/data>/gi;
    while ((dataMatch = dataBodyRegex.exec(inner)) !== null) {
      const k = dataMatch[1].trim();
      const v = decodeXmlEntities(dataMatch[2]);
      if (k && !(k in record)) {
        record[k] = v;
      }
    }

    // 패턴 2: 일반 XML 자식 태그 <tagName>값</tagName>
    const tagRegex = /<([A-Za-z0-9_:-]+)>([\s\S]*?)<\/\1>/g;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagRegex.exec(inner)) !== null) {
      const tagName = tagMatch[1];
      if (tagName.toLowerCase() === "data") {
        continue;
      }
      const rawValue = tagMatch[2];
      // 중첩 태그가 없는 리프 노드만 추출
      if (!/<[A-Za-z0-9_:-]+[\s>]/.test(rawValue.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, ""))) {
        record[tagName] = decodeXmlEntities(rawValue);
      }
    }

    if (Object.keys(record).length > 0) {
      items.push(record);
    }
  }

  return items;
}

/**
 * JSON 또는 XML 응답 문자열에서 아이템 배열을 유연하게 추출한다.
 */
export function parsePublicApiItems(rawText: string): Array<Record<string, unknown>> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return [];
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (row): row is Record<string, unknown> => typeof row === "object" && row !== null
        );
      }
      if (typeof parsed === "object" && parsed !== null) {
        const obj = parsed as Record<string, unknown>;
        const responseBody =
          (obj.response as Record<string, unknown> | undefined)?.body ??
          obj.body ??
          obj;
        if (typeof responseBody === "object" && responseBody !== null) {
          const bodyRec = responseBody as Record<string, unknown>;
          const rawItems =
            (bodyRec.items as Record<string, unknown> | undefined)?.item ??
            bodyRec.items ??
            bodyRec.list ??
            bodyRec.data;

          if (Array.isArray(rawItems)) {
            return rawItems.filter(
              (row): row is Record<string, unknown> => typeof row === "object" && row !== null
            );
          }
          if (typeof rawItems === "object" && rawItems !== null) {
            return [rawItems as Record<string, unknown>];
          }
        }
      }
    } catch {
      // JSON 파싱 실패 시 XML 파싱으로 폴백
    }
  }

  return parseXmlItems(trimmed);
}

/**
 * 여러 후보 필드명 중 첫 번째 비어 있지 않은 문자열 값을 반환한다.
 */
export function pickField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === "number") {
      return String(val);
    }
  }
  return "";
}
