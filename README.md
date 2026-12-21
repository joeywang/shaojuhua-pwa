# 捎句话 · 趁现在，重新认识爸妈

[在线试用](https://joeywang.github.io/shaojuhua-pwa/) · [MIT](LICENSE)

有些故事，只有你问了，他们才会说。

选一个称呼，挑一个想聊的问题，挂电话后记下一件小事。爸妈不用安装，不发消息、没有打卡，也不会催你。可以为外婆或其他重要的人添加称呼，按人翻阅回忆册，记下想一起做的事。

**公开演示请用虚构信息，不要导入私人备份。** 同一 GitHub Pages 域名下的其他项目共享浏览器存储空间。需要长期保留的内容请部署到自己的独立 HTTPS 来源并定期备份。

## 先试一试

- 「先试用，不保存」只在内存里记录，退出或刷新后清空。创建加密本需设置至少 12 个字符的独立长口令，遗忘无法重置。原型的同源明文记录需确认后才会加密；旧浏览器备份中可能留有历史副本。
- 可在「家人、本机保护与备份」中添加称呼，启用设备解锁，导出加密备份或明文 Markdown 回忆册。恢复备份会替换全部已保存记录与草稿，不会合并。回忆册不是可恢复的备份。
- 浏览器清除站点数据、收回存储或更换设备可能导致记录丢失。只开一个标签页。切到后台、离开页面或闲置两分钟会锁定加密本。按 Esc 也可锁定。先点「保存草稿」，未保存文字可能丢失。系统文件选择器或验证窗口也可能触发锁定。
- 设备解锁依赖 WebAuthn PRF，系统可能使用指纹、人脸或 PIN，通行密钥可能同步。关闭绑定不会删除系统通行密钥。避免在共用设备开启，保留口令备用。此功能还需手机实测。
- 使用 HTTPS 打开，首次联网缓存完成后可以离线重开。可从支持的浏览器添加到主屏幕。更新后关闭旧窗口再打开。
- 记录框下的「点击说话」可听写普通话。说完点「结束说话」，检查文字后再点「记下来」；识别结果不会自动保存。网页不支持听写、权限受限或识别失败时，也可试试手机键盘上的麦克风。捎句话不保存录音，但浏览器可能联网发送语音给其识别服务；私密内容建议手打。

## Privacy and development

Optional dictation uses the browser's Speech Recognition API. The app does not store audio, but the browser may transmit it to its recognition provider and dictation may require a network connection. Use manual typing for sensitive material.

[Try the demo](https://joeywang.github.io/shaojuhua-pwa/) with fictional data. A local-first Mandarin conversation notebook, not a messaging service. No accounts, analytics or cloud sync. Hosting providers can see asset requests. Saved notebooks and independent backup files use Web Crypto AES-256-GCM with fresh IVs and PBKDF2-SHA256 (600,000 iterations). Optional device verification wraps the notebook key using a passkey PRF. This does not protect against malicious same-origin scripts, a compromised browser or OS screenshots. No independent security audit. Markdown exports are unencrypted.

```sh
npm ci --ignore-scripts
npm run dev
# Production and browser tests (Node.js 24)
npm run build
npx playwright-core install chromium
npm test
```

[GitHub Actions](https://github.com/joeywang/shaojuhua-pwa/actions) builds each push to `main`, runs Chromium tests on the production subpath and publishes only `dist/` to Pages after success. Use fictional data in reports and screenshots.
