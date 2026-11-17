// Line names and colours.
// Subway ids come from the Seoul real-time arrival API (`subwayId`).
// Colours follow the commonly used official line colours; unknown ids fall back to grey.

const SUBWAY: Record<string, { name: string; color: string }> = {
  "1001": { name: "1호선", color: "#0052A4" },
  "1002": { name: "2호선", color: "#00A84D" },
  "1003": { name: "3호선", color: "#EF7C1C" },
  "1004": { name: "4호선", color: "#00A5DE" },
  "1005": { name: "5호선", color: "#996CAC" },
  "1006": { name: "6호선", color: "#CD7C2F" },
  "1007": { name: "7호선", color: "#747F00" },
  "1008": { name: "8호선", color: "#E6186C" },
  "1009": { name: "9호선", color: "#BDB092" },
  "1032": { name: "GTX-A", color: "#9A6292" },
  "1063": { name: "경의중앙", color: "#77C4A3" },
  "1065": { name: "공항철도", color: "#0090D2" },
  "1067": { name: "경춘", color: "#0C8E72" },
  "1075": { name: "수인분당", color: "#FABE00" },
  "1077": { name: "신분당", color: "#D4003B" },
  "1081": { name: "경강", color: "#0054A6" },
  "1092": { name: "우이신설", color: "#B0CE18" },
  "1093": { name: "서해", color: "#8FC31F" },
  "1094": { name: "신림", color: "#6789CA" },
};

export function subwayLine(id: string) {
  return SUBWAY[id] ?? { name: "지하철", color: "#8A8F98" };
}

// Seoul bus `routeType` codes.
const BUS: Record<string, { kind: string; color: string }> = {
  "1": { kind: "공항", color: "#6E7BBD" },
  "2": { kind: "마을", color: "#53B332" },
  "3": { kind: "간선", color: "#0068B7" },
  "4": { kind: "지선", color: "#53B332" },
  "5": { kind: "순환", color: "#F2B70A" },
  "6": { kind: "광역", color: "#E60012" },
  "7": { kind: "인천", color: "#8A8F98" },
  "8": { kind: "경기", color: "#8A8F98" },
  "0": { kind: "공용", color: "#8A8F98" },
};

export function busRouteType(code: string) {
  return BUS[code] ?? { kind: "버스", color: "#8A8F98" };
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Text colour for a line-coloured badge. White keeps the familiar signage look, but light line
 * colours (수인분당 yellow, 우이신설 lime, 9호선 beige…) can't carry white text, so they get dark text.
 * Threshold 3:1: badges are short bold labels and the full line name is always available as well.
 */
export function textOn(hex: string): "#ffffff" | "#111111" {
  const contrastWithWhite = 1.05 / (luminance(hex) + 0.05);
  return contrastWithWhite >= 3 ? "#ffffff" : "#111111";
}
