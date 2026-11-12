// 领取记录纯逻辑：时间范围过滤、成功统计、分页、失败原因中文化。
// 不碰 DOM；浏览器里挂到 globalThis.RecordsView，测试可直接 import 本文件。
(function () {
  const PERIODS = [
    { key: "today", label: "今天" },
    { key: "24h", label: "24 小时" },
    { key: "7d", label: "最近 7 天" },
    { key: "30d", label: "最近 30 天" },
    { key: "all", label: "全部" },
    { key: "custom", label: "自定义" },
  ]
  const PAGE_SIZE = 20

  const asTime = (v) => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null
    const t = v instanceof Date ? v.getTime() : Date.parse(String(v ?? ""))
    return Number.isFinite(t) ? t : null
  }

  const startOfDay = (v) => {
    const d = v instanceof Date ? v : new Date(Number(v))
    if (Number.isNaN(d.getTime())) return null
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }

  const parseDateInput = (value, endOfDay) => {
    if (!value) return null
    const d = new Date(String(value) + "T00:00:00")
    if (Number.isNaN(d.getTime())) return null
    if (endOfDay) d.setDate(d.getDate() + 1)
    return d.getTime()
  }

  // 返回 [from, to) 的本地时间戳；全部用本地日期，和面板显示一致。
  function range(period, now = Date.now(), customStart = "", customEnd = "") {
    const nowMs = asTime(now)
    switch (period) {
      case "today":
        return [startOfDay(nowMs) ?? Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
      case "24h":
        return [nowMs - 24 * 3600_000, Number.POSITIVE_INFINITY]
      case "7d":
        return [nowMs - 7 * 86400_000, Number.POSITIVE_INFINITY]
      case "30d":
        return [nowMs - 30 * 86400_000, Number.POSITIVE_INFINITY]
      case "custom":
        return [
          parseDateInput(customStart, false) ?? Number.NEGATIVE_INFINITY,
          parseDateInput(customEnd, true) ?? Number.POSITIVE_INFINITY,
        ]
      default:
        return [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
    }
  }

  function filterRecords(records, opts = {}) {
    const {
      period = "all",
      onlySuccess = true,
      now = Date.now(),
      customStart = "",
      customEnd = "",
    } = opts
    const [from, to] = range(period, now, customStart, customEnd)
    return (Array.isArray(records) ? records : [])
      .filter((r) => {
        const t = asTime(r && r.time)
        if (t == null || t < from || t >= to) return false
        if (onlySuccess && r.status !== "claimed") return false
        return true
      })
      .sort((a, b) => (asTime(b.time) || 0) - (asTime(a.time) || 0))
  }

  // 统计只算领取成功（claimed）；accounts 用来补齐 0 次的账号。
  function summarize(records, accounts = []) {
    const counts = new Map()
    for (const a of accounts) if (a && a.name) counts.set(a.name, 0)
    let total = 0
    for (const r of records || []) {
      if (!r || r.status !== "claimed") continue
      const name = r.account || "未知"
      counts.set(name, (counts.get(name) || 0) + 1)
      total++
    }
    const rows = [...counts.entries()].map(([name, count]) => ({ name, count }))
    rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    return { total, accounts: rows }
  }

  function paginate(rows, page = 1, pageSize = PAGE_SIZE) {
    const list = Array.isArray(rows) ? rows : []
    const size = Math.max(1, Number(pageSize) || PAGE_SIZE)
    const pages = Math.max(1, Math.ceil(list.length / size))
    const current = Math.min(pages, Math.max(1, Math.trunc(Number(page) || 1)))
    const start = (current - 1) * size
    return { rows: list.slice(start, start + size), page: current, pages, total: list.length, pageSize: size }
  }

  // 把旧记录里的英文异常翻成中文；新记录在 runner 里已经写中文，这里是兜底。
  function reasonText(raw) {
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

  globalThis.RecordsView = {
    PERIODS,
    PAGE_SIZE,
    range,
    filterRecords,
    summarize,
    paginate,
    reasonText,
  }
})()
