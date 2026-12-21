import { preview } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile, unlink } from "node:fs/promises";
const server = await preview({
  base: "/shaojuhua-pwa/",
  preview: { host: "127.0.0.1" },
});
const url = server.resolvedUrls.local[0];
const pass = "fictional notebook passphrase",
  key = "shaojuhua.v1";
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
  });
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 800 } }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(10000);
    const btn = (name) => p.getByRole("button", { name, exact: true }),
      click = (name) => btn(name).click();
    const fill = (id, text) => p.locator("#" + id).fill(text);
    const input = p.locator("textarea"),
      stored = () => p.evaluate((k) => localStorage.getItem(k), key);
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    const unlock = async (s = pass) => {
      await fill("secret", s);
      await click("解锁");
    };
    await p.goto(url);
    await fits();
    await click("先试用，不保存");
    await click("换个话题");
    assert.equal(await stored(), null);
    await p.reload();
    await fill("secret", pass);
    await fill("repeat", pass);
    await click("创建加密本");
    await btn("妈妈").waitFor();
    await fits();
    const prompt = p.locator("blockquote"),
      first = await prompt.innerText();
    await click("换个话题");
    assert.notEqual(await prompt.innerText(), first);
    assert.ok(await btn("记下来").isDisabled());
    for (const [tab, text] of [
      ["上次聊到哪里", "阳台的花开了"],
      ["重新认识爸妈", "以前想当画家"],
      ["一起去做的事", "周末一起看展"],
    ]) {
      await click(tab);
      await input.fill(text);
      await click("爸爸");
      assert.equal(await input.inputValue(), "");
      await click("妈妈");
      assert.equal(await input.inputValue(), text);
      await click("记下来");
      await p.getByText(text, { exact: true }).waitFor();
      await p.reload();
      assert.ok(!(await stored()).includes(text));
      assert.ok(!(await stored()).includes(pass));
      assert.ok(!(await p.locator("body").innerText()).includes(text));
      await unlock();
      await click(tab);
      await p.getByText(text, { exact: true }).waitFor();
      await fits();
    }
    await click("已一起完成");
    await click("重新计划");
    await click("回忆册");
    await p.getByText("以前想当画家", { exact: true }).waitFor();
    await click("锁定");
    await unlock("incorrect passphrase");
    await p.getByText(/未能解锁/).waitFor();
    await unlock();
    await p.locator("summary").click();
    await fill("person", "外婆");
    await click("添加称呼");
    await input.fill("一段未完成的故事");
    await click("保存草稿");
    await p.getByText("草稿已加密保存").waitFor();
    await click("锁定");
    await unlock();
    await click("外婆");
    assert.equal(await input.inputValue(), "一段未完成的故事");
    await input.fill("");
    await click("妈妈");
    await fits();
    if (width === 390) {
      await p.locator("summary").click();
      await fill("backup", pass);
      const pending = p.waitForEvent("download");
      await click("导出加密备份");
      const file = await (await pending).path();
      assert.ok(!(await readFile(file, "utf8")).includes("阳台"));
      await click("一起去做的事");
      p.once("dialog", (dialog) => dialog.accept());
      await click("删除");
      await p
        .getByText("周末一起看展", { exact: true })
        .waitFor({ state: "hidden" });
      await p.locator("#file").setInputFiles(file);
      await fill("backup", "incorrect passphrase");
      const unchanged = await stored();
      await click("恢复备份");
      await p.getByText(/恢复失败/).waitFor();
      assert.equal(await stored(), unchanged);
      await fill("backup", pass);
      p.once("dialog", (dialog) => dialog.accept());
      await click("恢复备份");
      await p.getByText("备份已恢复").waitFor();
      await click("一起去做的事");
      await p.getByText("周末一起看展", { exact: true }).waitFor();
      await unlink(file);
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await p.context().setOffline(true);
      await p.reload();
      await unlock();
      await btn("妈妈").waitFor();
      await p.context().setOffline(false);
      await p.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      await btn("解锁").waitFor();
    }
    if (width === 320) {
      const before = await stored();
      await p.evaluate(() => {
        Storage.prototype.setItem = function () {
          throw Error("blocked");
        };
      });
      await input.fill("写入失败测试");
      await click("记下来");
      await p.getByText(/未能保存/).waitFor();
      assert.equal(await stored(), before);
      assert.equal(await input.inputValue(), "写入失败测试");
      await p.keyboard.press("Escape");
      await btn("解锁").waitFor();
      await p.reload();
      await unlock();
      await btn("妈妈").waitFor();
      await p.evaluate(() =>
        localStorage.setItem(
          "shaojuhua.v1",
          JSON.stringify([
            {
              person: "妈妈",
              section: 1,
              id: 123,
              text: "模拟旧记录",
              done: false,
            },
          ]),
        ),
      );
      await p.reload();
      await fill("secret", pass);
      await fill("repeat", pass);
      await click("加密原记录");
      await p.getByText("模拟旧记录", { exact: true }).waitFor();
      assert.ok(!(await stored()).includes("模拟旧记录"));
    }
    assert.deepEqual(errors, []);
    console.log(width, "PASS");
    await p.close();
  }
} finally {
  await browser?.close();
  server.httpServer.close();
}
