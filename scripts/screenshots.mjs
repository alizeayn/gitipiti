import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const env = {};
for (const line of readFileSync(".env", "utf8").split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match) env[match[1]] = match[2];
}
const base = (process.env.SMOKE_BASE_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const password = env.DEMO_OWNER_PASSWORD;
if (!password) throw new Error("DEMO_OWNER_PASSWORD missing");

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
if (!executablePath) throw new Error("PLAYWRIGHT_CHROMIUM_EXECUTABLE is required");
const browser = await chromium.launch({ executablePath, headless: true });
const errors = [];

async function login(page) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.fill("#password", password);
  await Promise.all([
    page.waitForURL(`${base}/`, { timeout: 30000 }),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForTimeout(1500);
}

async function context(viewport, mobile = false) {
  const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return { ctx, page };
}

const desktop = await context({ width: 1440, height: 1000 });
await login(desktop.page);
await desktop.page.screenshot({ path: "/tmp/gitipiti-en.png", fullPage: true });
const firstProject = await desktop.page.locator('a[href^="/project/"]').first().getAttribute("href");
if (firstProject) {
  await desktop.page.goto(`${base}${firstProject}`, { waitUntil: "networkidle" });
  await desktop.page.waitForTimeout(800);
  await desktop.page.screenshot({ path: "/tmp/gitipiti-project.png", fullPage: true });
}
await desktop.ctx.addCookies([{ name: "gitipiti_locale", value: "fa", domain: new URL(base).hostname, path: "/", secure: base.startsWith("https"), sameSite: "Lax" }]);
await desktop.page.goto(`${base}/`, { waitUntil: "networkidle" });
await desktop.page.waitForTimeout(800);
await desktop.page.screenshot({ path: "/tmp/gitipiti-fa.png", fullPage: true });

const mobile = await context({ width: 390, height: 844 }, true);
await login(mobile.page);
await mobile.page.screenshot({ path: "/tmp/gitipiti-mobile.png", fullPage: true });
await mobile.page.goto(`${base}/settings`, { waitUntil: "networkidle" });
await mobile.page.waitForTimeout(500);
await mobile.page.screenshot({ path: "/tmp/gitipiti-settings-mobile.png", fullPage: true });

await browser.close();
console.log(JSON.stringify({ screenshots: ["/tmp/gitipiti-en.png", "/tmp/gitipiti-project.png", "/tmp/gitipiti-fa.png", "/tmp/gitipiti-mobile.png", "/tmp/gitipiti-settings-mobile.png"], errors }, null, 2));
