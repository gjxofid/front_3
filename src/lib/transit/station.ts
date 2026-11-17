import { SourceError } from "./types";

/** "강남역" -> "강남", " 서울 역 " -> "서울": the subway API expects the bare station name. */
export function cleanStationName(input: string): string {
  const s = input.trim().replace(/\s+/g, "");
  if (!s) throw new SourceError("BAD_INPUT", "역 이름을 입력해 주세요.");
  if (s.length > 20) throw new SourceError("BAD_INPUT", "역 이름이 너무 길어요.");
  return s.length > 1 && s.endsWith("역") ? s.slice(0, -1) : s;
}
