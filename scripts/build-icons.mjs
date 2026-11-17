// Renders scripts/icon.svg into the PNG sizes phones need (run once; outputs are committed).
// Uses the Playwright Chromium already installed for screenshots: no extra image library.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const svg = readFileSync(new URL("./icon.svg", import.meta.url), "utf8");
const targets = [
  ["public/icons/icon-192.png", 192, 0.18],
  ["public/icons/icon-512.png", 512, 0.18],
  ["public/icons/maskable-512.png", 512, 0],  // full bleed: the OS crops it to its own shape
  ["src/app/apple-icon.png", 180, 0],          // iOS rounds the corners itself
];

const browser = await chromium.launch();
for (const [out, size, radius] of targets) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}div{width:${size}px;height:${size}px;border-radius:${radius * size}px;overflow:hidden}svg{display:block;width:100%;height:100%}</style><div>${svg}</div>`,
  );
  await page.screenshot({ path: out, omitBackground: true });
  await page.close();
  console.log("wrote", out);
}
await browser.close();
