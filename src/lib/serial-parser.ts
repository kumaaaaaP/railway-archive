/**
 * 例:
 * "V1,V3,V6～V11" -> ["V1", "V3", "V6", "V7", "V8", "V9", "V10", "V11"]
 * "F01～F04" -> ["F01", "F02", "F03", "F04"]
 * "1000F～1003F" -> ["1000F", "1001F", "1002F", "1003F"]
 * "B4-101～B4-103" -> ["B4-101", "B4-102", "B4-103"]
 */
export function expandSerialInput(input: string): string[] {
  const tokens = input
    .split(/[,、]/)
    .map((t) => t.trim())
    .filter(Boolean);

  const results: string[] = [];

  for (const token of tokens) {
    const rangeParts = token.split(/[～〜~]/);
    if (rangeParts.length !== 2) {
      results.push(token);
      continue;
    }

    const startStr = rangeParts[0].trim();
    const endStr = rangeParts[1].trim();

    const pattern = /^(.*?)(\d+)([^\d]*)$/;
    const startMatch = startStr.match(pattern);
    const endMatch = endStr.match(pattern);

    if (!startMatch || !endMatch) {
      results.push(token);
      continue;
    }

    const [, sPrefix, sNumStr, sSuffix] = startMatch;
    const [, ePrefix, eNumStr, eSuffix] = endMatch;

    if (sPrefix !== ePrefix || sSuffix !== eSuffix) {
      results.push(token);
      continue;
    }

    const startNum = parseInt(sNumStr, 10);
    const endNum = parseInt(eNumStr, 10);
    const padLength = sNumStr.length;

    if (startNum > endNum || endNum - startNum > 500) {
      results.push(token);
      continue;
    }

    for (let i = startNum; i <= endNum; i++) {
      const padded = String(i).padStart(padLength, "0");
      results.push(`${sPrefix}${padded}${sSuffix}`);
    }
  }

  return results;
}
