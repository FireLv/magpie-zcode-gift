// 失败原因中文化：runner 写新记录、页面展示旧记录共用同一套规则（页面侧是 page/records.js 的副本）。
const reasonText = (raw) => {
  const s = String(raw == null ? "" : raw).trim()
  if (!s) return ""
  let m = /^captcha failed:\s*(\{[\s\S]*\})$/.exec(s)
  if (m) {
    let info = {}
    try { info = JSON.parse(m[1]) } catch {}
    if (info && info.verifyCode === "F001") return "疑似攻击请求，风险策略不通过（F001）"
    if (info && info.verifyCode) return "人机验证未通过（" + info.verifyCode + "）"
    return "人机验证未通过"
  }
  m = /^captcha error:\s*([\s\S]*)$/i.exec(s)
  if (m) return "人机验证异常：" + m[1].replace(/\s+/g, " ").slice(0, 160)
  m = /^captcha timed out after (\d+)ms$/i.exec(s)
  if (m) return "人机验证超时（" + Math.round(Number(m[1]) / 1000) + " 秒）"
  if (/^Chrome did not announce a DevTools port/i.test(s)) return "Chrome 启动失败：未检测到调试端口"
  if (/^no Chrome\/Edge found/i.test(s)) return "未找到 Chrome/Edge，请配置 ZCODE_CHROME_PATH"
  m = /^preview HTTP (\d+) code (\d+)\s*(.*)$/i.exec(s)
  if (m) return "读取可领礼包失败：HTTP " + m[1] + "（code " + m[2] + "）" + (m[3] ? "：" + m[3] : "")
  m = /^code (\d+)\s*(.*)$/i.exec(s)
  if (m) {
    const names = { "1001": "服务端不认这个计划", "1003": "已领过", "3007": "人机验证被拒" }
    return (names[m[1]] || "领取接口返回错误") + "（" + m[1] + "）" + (m[2] ? "：" + m[2] : "")
  }
  if (/^captcha verify failed$/i.test(s)) return "人机验证未通过（3007）"
  return s
}

export { reasonText }
